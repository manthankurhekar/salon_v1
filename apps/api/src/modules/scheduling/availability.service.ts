import { addDaysToDate, todayIn, utcToZoned, type AvailabilityDateDTO, type AvailabilityDTO, type SlotDTO } from '@salonos/shared';
import { clock } from '../../lib/clock';
import { Appointment } from '../appointments/appointment.model';
import { Errors } from '../../lib/errors';
import type { SalonDoc } from '../salons/salon.model';
import { computeDay, type DayResult } from './engine';
import { dayBounds, getActiveSalonBySlug, getActiveStylists, loadOccupied, loadServices, toEngineSalon, toEngineStylist } from './loaders';

const BLOCK_MS = 15 * 60_000;

/** The time grid a customer sees: every start inside working hours, available or struck out. Past times are hidden. */
export function buildSlots(day: DayResult, tz: string): SlotDTO[] {
  const candidates = day.stylists.filter((s) => s.eligible && s.working && s.window);
  if (!candidates.length) return [];
  const rangeStart = Math.min(...candidates.map((s) => s.window!.start.getTime()));
  const rangeEnd = Math.max(...candidates.map((s) => s.window!.end.getTime()));
  const startSets = candidates.map((s) => ({ id: s.stylistId, starts: new Set(s.starts) }));
  const slots: SlotDTO[] = [];
  for (let t = rangeStart; t + day.need * BLOCK_MS <= rangeEnd; t += BLOCK_MS) {
    if (t < day.earliest.getTime()) continue;
    const free = startSets.filter((s) => s.starts.has(t)).map((s) => s.id);
    slots.push({ startAt: new Date(t).toISOString(), time: utcToZoned(new Date(t), tz).time, available: free.length > 0, stylistIds: free });
  }
  return slots;
}

async function stylistsFor(salon: SalonDoc, stylistId: string) {
  const all = await getActiveStylists(String(salon._id));
  if (stylistId === 'any') return all;
  const one = all.filter((s) => String(s._id) === stylistId);
  if (!one.length) throw Errors.notFound('Stylist');
  return one;
}

/** The booking to leave out (only the customer's own, in this salon); anything else is ignored. */
async function ownExclusion(salonId: string, appointmentId: string | undefined, customerUserId: string | null): Promise<string | undefined> {
  if (!appointmentId || !customerUserId) return undefined;
  const mine = await Appointment.exists({ _id: appointmentId, salonId, 'customer.userId': customerUserId });
  return mine ? appointmentId : undefined;
}

export async function getAvailability(
  slug: string,
  q: { date: string; serviceIds: string[]; stylistId: string; excludeAppointmentId?: string },
  customerUserId: string | null = null,
): Promise<AvailabilityDTO> {
  const salon = await getActiveSalonBySlug(slug);
  const excludeAppointmentId = await ownExclusion(String(salon._id), q.excludeAppointmentId, customerUserId);
  const services = await loadServices(String(salon._id), q.serviceIds);
  const stylists = await stylistsFor(salon, q.stylistId);
  const { start, end } = dayBounds(q.date, salon.timezone);
  const occupied = await loadOccupied(stylists.map((s) => String(s._id)), start, end, { excludeAppointmentId });
  const day = computeDay({
    date: q.date,
    now: clock.now(),
    salon: toEngineSalon(salon),
    stylists: stylists.map(toEngineStylist),
    occupied,
    serviceIds: q.serviceIds,
    totalDurationMin: services.totalDurationMin,
    leadTimeMin: salon.settings?.minLeadTimeMin ?? 30,
    enforceAdvanceWindow: true,
  });
  const slots = day.closedReason ? [] : buildSlots(day, salon.timezone);
  const anyWorking = day.stylists.some((s) => s.eligible && s.working);
  return {
    date: q.date,
    timezone: salon.timezone,
    totalDurationMin: services.totalDurationMin,
    blocksNeeded: day.need,
    totalPaise: services.subtotalPaise,
    closedReason: day.closedReason ?? (anyWorking ? null : 'no_stylist'),
    slots,
  };
}

/** Which days in the date strip have any free time (one slot-block query for the whole range). */
export async function getAvailabilityDates(
  slug: string,
  q: { from?: string; days: number; serviceIds: string[]; stylistId: string; excludeAppointmentId?: string },
  customerUserId: string | null = null,
): Promise<AvailabilityDateDTO[]> {
  const salon = await getActiveSalonBySlug(slug);
  const excludeAppointmentId = await ownExclusion(String(salon._id), q.excludeAppointmentId, customerUserId);
  const services = await loadServices(String(salon._id), q.serviceIds);
  const stylists = await stylistsFor(salon, q.stylistId);
  const now = clock.now();
  const from = q.from ?? todayIn(salon.timezone, now);
  const last = addDaysToDate(from, q.days - 1);
  const occupied = await loadOccupied(
    stylists.map((s) => String(s._id)),
    dayBounds(from, salon.timezone).start,
    dayBounds(last, salon.timezone).end,
    { excludeAppointmentId },
  );
  const engineSalon = toEngineSalon(salon);
  const engineStylists = stylists.map(toEngineStylist);
  const out: AvailabilityDateDTO[] = [];
  for (let i = 0; i < q.days; i++) {
    const date = addDaysToDate(from, i);
    const day = computeDay({
      date,
      now,
      salon: engineSalon,
      stylists: engineStylists,
      occupied,
      serviceIds: q.serviceIds,
      totalDurationMin: services.totalDurationMin,
      leadTimeMin: salon.settings?.minLeadTimeMin ?? 30,
      enforceAdvanceWindow: true,
    });
    out.push({
      date,
      closed: day.closedReason === 'holiday' || day.closedReason === 'closed',
      available: !day.closedReason && day.stylists.some((s) => s.starts.length > 0),
    });
  }
  return out;
}
