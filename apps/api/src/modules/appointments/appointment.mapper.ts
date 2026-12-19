import type { AppointmentDTO } from '@salonos/shared';
import { Types } from 'mongoose';
import { clock } from '../../lib/clock';
import { Salon } from '../salons/salon.model';
import { Staff } from '../staff/staff.model';
import type { AppointmentDoc } from './appointment.model';

export interface AppointmentLookups {
  salons: Map<string, { name: string; slug: string; timezone: string; cancellationWindowMin: number }>;
  stylists: Map<string, string>;
}

export function toAppointmentDTO(a: AppointmentDoc, l: AppointmentLookups, now: Date = clock.now()): AppointmentDTO {
  const salon = l.salons.get(String(a.salonId));
  const windowMin = salon?.cancellationWindowMin ?? 120;
  const deadline = new Date(a.startAt.getTime() - windowMin * 60_000);
  const c = a.customer ?? { name: '', phone: null, salonCustomerId: null, userId: null };
  const changeable = (a.status === 'pending' || a.status === 'confirmed') && now.getTime() <= deadline.getTime();
  return {
    id: String(a._id),
    salonId: String(a.salonId),
    salonName: salon?.name ?? '',
    salonSlug: salon?.slug ?? '',
    timezone: salon?.timezone ?? 'Asia/Kolkata',
    stylistId: String(a.stylistId),
    stylistName: l.stylists.get(String(a.stylistId)) ?? 'Stylist',
    source: a.source,
    status: a.status,
    anyStylistRequested: !!a.anyStylistRequested,
    overrideRules: !!a.overrideRules,
    customer: {
      name: c.name,
      phone: c.phone ?? null,
      salonCustomerId: c.salonCustomerId ? String(c.salonCustomerId) : null,
      userId: c.userId ? String(c.userId) : null,
    },
    items: (a.items ?? []).map((i) => ({
      serviceId: String(i.serviceId),
      name: i.name ?? '',
      durationMin: i.durationMin ?? 0,
      pricePaise: i.pricePaise ?? 0,
    })),
    startAt: a.startAt.toISOString(),
    endAt: a.endAt.toISOString(),
    blockEndAt: a.blockEndAt.toISOString(),
    totalDurationMin: a.totalDurationMin,
    subtotalPaise: a.subtotalPaise,
    discountPaise: a.discountPaise ?? 0,
    totalPaise: a.totalPaise,
    couponCode: a.couponCode ?? null,
    notes: a.notes ?? null,
    pendingExpiresAt: a.pendingExpiresAt ? a.pendingExpiresAt.toISOString() : null,
    paymentStatus: a.paymentStatus ?? 'unpaid',
    invoiceId: a.invoiceId ? String(a.invoiceId) : null,
    canCustomerChange: changeable,
    changeDeadline: deadline.toISOString(),
    reviewed: !!a.reviewed,
    cancellation:
      a.cancellation?.by && a.cancellation.at
        ? { by: a.cancellation.by, reason: a.cancellation.reason ?? null, at: a.cancellation.at.toISOString() }
        : null,
    history: (a.history ?? []).map((h) => ({ at: (h.at ?? a.createdAt).toISOString(), action: h.action ?? '', note: h.note ?? null })),
    createdAt: a.createdAt.toISOString(),
  };
}

/** Loads the salons and stylists needed to map a list of appointments in two queries. */
export async function loadLookups(appts: Pick<AppointmentDoc, 'salonId' | 'stylistId'>[]): Promise<AppointmentLookups> {
  const salonIds = [...new Set(appts.map((a) => String(a.salonId)))].map((id) => new Types.ObjectId(id));
  const stylistIds = [...new Set(appts.map((a) => String(a.stylistId)))].map((id) => new Types.ObjectId(id));
  const [salons, stylists] = await Promise.all([
    salonIds.length ? Salon.find({ _id: { $in: salonIds } }).select('name slug timezone settings.cancellationWindowMin').lean() : [],
    stylistIds.length ? Staff.find({ _id: { $in: stylistIds } }).select('name').lean() : [],
  ]);
  return {
    salons: new Map(
      salons.map((s) => [
        String(s._id),
        { name: s.name, slug: s.slug, timezone: s.timezone, cancellationWindowMin: s.settings?.cancellationWindowMin ?? 120 },
      ]),
    ),
    stylists: new Map(stylists.map((s) => [String(s._id), s.name])),
  };
}

export async function toAppointmentDTOs(appts: AppointmentDoc[]): Promise<AppointmentDTO[]> {
  const lookups = await loadLookups(appts);
  const now = clock.now();
  return appts.map((a) => toAppointmentDTO(a, lookups, now));
}
