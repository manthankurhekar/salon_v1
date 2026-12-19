import type { ClientSession } from 'mongoose';
import type { AppointmentDoc } from '../appointments/appointment.model';
import type { AppointmentEvent, NotificationsPort } from './notifications.port';

/** Stub — the notifications module replaces these bodies (same signatures). */
export const notifications: NotificationsPort = {
  async recordAppointmentEvent(_session: ClientSession, _appointment: AppointmentDoc, _event: AppointmentEvent): Promise<string[]> {
    return [];
  },
  async dispatchNotifications(_ids: string[]): Promise<void> {
    // no-op
  },
};
