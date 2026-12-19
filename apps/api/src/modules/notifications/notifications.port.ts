import type { ClientSession } from 'mongoose';
import type { AppointmentDoc } from '../appointments/appointment.model';

/**
 * The ONLY way booking code talks to notifications.
 * - recordAppointmentEvent: called INSIDE the booking transaction. Writes outbox rows (Notification docs,
 *   status 'queued') for this event, and for reschedule/cancel/reject/expire marks this appointment's
 *   still-queued reminder rows 'skipped'. Returns the ids of the new rows.
 * - dispatchNotifications: called AFTER commit with those ids. Adds queue jobs. Never throws (logs instead);
 *   the sweeper re-queues anything left behind.
 */
export type AppointmentEvent =
  | 'requested' // online booking waiting for owner approval
  | 'confirmed' // confirmed on create (auto-confirm, walk-in, owner booking) or accepted by owner
  | 'rejected'
  | 'expired'
  | 'cancelled'
  | 'rescheduled'
  | 'completed'; // schedules feedback request + follow-up

export interface NotificationsPort {
  recordAppointmentEvent(session: ClientSession, appointment: AppointmentDoc, event: AppointmentEvent): Promise<string[]>;
  dispatchNotifications(ids: string[]): Promise<void>;
}
