import type { ClientSession } from 'mongoose';
import type { AppointmentDoc } from '../appointments/appointment.model';

/**
 * Called INSIDE the transaction that marks an appointment completed.
 * For source 'online' only: pick the most specific active rule (salon > plan > global) effective at
 * appointment.startAt and write one CommissionEntry (unique per appointment). Must be idempotent.
 * Stub — implemented by the business module (same signature).
 */
export async function accrueCommission(_session: ClientSession, _appointment: AppointmentDoc): Promise<void> {
  // no-op until implemented
}
