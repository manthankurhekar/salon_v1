import type { Types } from 'mongoose';
import { oid } from '../../lib/ids';
import { Appointment } from '../appointments/appointment.model';
import { Staff } from '../staff/staff.model';
import type { ClashCandidate } from './clashes';

/** Statuses a schedule change can clash with (the booking still holds its time and hasn't started). */
export const CLASH_STATUSES = ['pending', 'confirmed'] as const;

/**
 * Upcoming pending/confirmed bookings of a salon (optionally one stylist) that start at or after `now`,
 * with customer and stylist names, ready for the pure checks in clashes.ts.
 */
export async function loadClashCandidates(
  salonId: string | Types.ObjectId,
  now: Date,
  stylistId?: string | Types.ObjectId,
): Promise<ClashCandidate[]> {
  const appts = await Appointment.find({
    salonId: oid(salonId),
    ...(stylistId ? { stylistId: oid(stylistId) } : {}),
    status: { $in: CLASH_STATUSES },
    startAt: { $gte: now },
  })
    .select('startAt blockEndAt stylistId customer.name')
    .sort({ startAt: 1 })
    .lean();
  if (!appts.length) return [];
  const stylistIds = [...new Set(appts.map((a) => String(a.stylistId)))];
  const stylists = await Staff.find({ _id: { $in: stylistIds.map((id) => oid(id)) } })
    .select('name')
    .lean();
  const names = new Map(stylists.map((s) => [String(s._id), s.name]));
  return appts.map((a) => ({
    appointmentId: String(a._id),
    startAt: a.startAt,
    blockEndAt: a.blockEndAt,
    customerName: a.customer?.name ?? '',
    stylistName: names.get(String(a.stylistId)) ?? 'Stylist',
  }));
}
