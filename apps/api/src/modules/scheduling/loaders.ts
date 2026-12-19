import { addDaysToDate, zonedToUtc } from '@salonos/shared';
import { Types, type ClientSession } from 'mongoose';
import { Errors } from '../../lib/errors';
import { SlotBlock } from '../appointments/slotBlock.model';
import { Salon, type SalonDoc } from '../salons/salon.model';
import { Service } from '../services/service.model';
import { Staff, type StaffDoc } from '../staff/staff.model';
import type { EngineSalon, EngineStylist } from './engine';

export function toEngineSalon(s: SalonDoc): EngineSalon {
  return {
    timezone: s.timezone,
    openingHours: (s.openingHours ?? []).map((h) => ({ day: h.day!, open: h.open!, close: h.close!, closed: !!h.closed })),
    holidays: (s.holidays ?? []).map((h) => ({ date: h.date! })),
    settings: { bufferAfterMin: s.settings?.bufferAfterMin ?? 0, maxAdvanceDays: s.settings?.maxAdvanceDays ?? 30 },
  };
}

export function toEngineStylist(s: StaffDoc): EngineStylist {
  return {
    id: String(s._id),
    serviceIds: (s.serviceIds ?? []).map(String),
    workingHours: (s.workingHours ?? []).map((w) => ({ day: w.day!, start: w.start!, end: w.end!, off: !!w.off })),
    breaks: (s.breaks ?? []).map((b) => ({ days: b.days ?? [], start: b.start!, end: b.end!, label: b.label ?? 'Break' })),
    timeOff: (s.timeOff ?? []).map((t) => ({ from: t.from!, to: t.to! })),
  };
}

/** UTC bounds of a salon-local calendar day. */
export function dayBounds(date: string, tz: string): { start: Date; end: Date } {
  return { start: zonedToUtc(date, 0, tz), end: zonedToUtc(addDaysToDate(date, 1), 0, tz) };
}

export async function loadOccupied(
  stylistIds: string[],
  from: Date,
  to: Date,
  opts: { session?: ClientSession; excludeAppointmentId?: string } = {},
): Promise<Map<string, Set<number>>> {
  const filter: Record<string, unknown> = {
    stylistId: { $in: stylistIds.map((id) => new Types.ObjectId(id)) },
    slotStart: { $gte: from, $lt: to },
  };
  if (opts.excludeAppointmentId) filter.appointmentId = { $ne: new Types.ObjectId(opts.excludeAppointmentId) };
  const rows = await SlotBlock.find(filter).select('stylistId slotStart').session(opts.session ?? null).lean();
  const map = new Map<string, Set<number>>();
  for (const id of stylistIds) map.set(id, new Set());
  for (const r of rows) map.get(String(r.stylistId))?.add(r.slotStart.getTime());
  return map;
}

export async function getSalonById(salonId: string, session?: ClientSession): Promise<SalonDoc> {
  const salon = (await Salon.findById(salonId).session(session ?? null).lean()) as SalonDoc | null;
  if (!salon) throw Errors.notFound('Salon');
  return salon;
}

export async function getActiveSalonBySlug(slug: string): Promise<SalonDoc> {
  const salon = (await Salon.findOne({ slug, status: 'active' }).lean()) as SalonDoc | null;
  if (!salon) throw Errors.notFound('Salon');
  return salon;
}

export async function getActiveStylists(salonId: string, session?: ClientSession): Promise<StaffDoc[]> {
  return (await Staff.find({ salonId, active: true }).sort({ displayOrder: 1, name: 1 }).session(session ?? null).lean()) as StaffDoc[];
}

export interface PricedServices {
  items: Array<{ serviceId: Types.ObjectId; name: string; durationMin: number; pricePaise: number }>;
  totalDurationMin: number;
  subtotalPaise: number;
}

/** Active services of this salon, in the order asked. 400 if any is missing/inactive/duplicated. */
export async function loadServices(salonId: string, serviceIds: string[], session?: ClientSession): Promise<PricedServices> {
  if (new Set(serviceIds).size !== serviceIds.length) throw Errors.badRequest('A service was picked twice');
  const docs = await Service.find({ _id: { $in: serviceIds.map((id) => new Types.ObjectId(id)) }, salonId, active: true })
    .session(session ?? null)
    .lean();
  if (docs.length !== serviceIds.length) throw Errors.badRequest('One of the services is not available at this salon');
  const byId = new Map(docs.map((d) => [String(d._id), d]));
  const items = serviceIds.map((id) => {
    const d = byId.get(id)!;
    return { serviceId: d._id, name: d.name, durationMin: d.durationMin, pricePaise: d.pricePaise };
  });
  return {
    items,
    totalDurationMin: items.reduce((a, i) => a + i.durationMin, 0),
    subtotalPaise: items.reduce((a, i) => a + i.pricePaise, 0),
  };
}
