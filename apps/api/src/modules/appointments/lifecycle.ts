import { Appointment } from './appointment.model';
import { clock } from '../../lib/clock';
import { expireIfOverdue } from './appointment.service';

/**
 * Booking state changes the background worker needs.
 * - expirePendingAppointment: if still 'pending' and pendingExpiresAt has passed → 'expired', future blocks freed.
 * - expireOverduePending: the one-minute sweeper's safety net (lost job, Redis restart).
 */
export async function expirePendingAppointment(appointmentId: string): Promise<boolean> {
  return expireIfOverdue(appointmentId);
}

export async function expireOverduePending(): Promise<number> {
  const overdue = await Appointment.find({ status: 'pending', pendingExpiresAt: { $lte: clock.now() } })
    .select('_id')
    .limit(200)
    .lean();
  let n = 0;
  for (const a of overdue) if (await expireIfOverdue(String(a._id))) n++;
  return n;
}
