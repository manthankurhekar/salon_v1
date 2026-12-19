import { ApiError, getErrorMessage } from '@/lib/api';

/**
 * Field errors from an API answer. The API sends Zod issues as
 * `details: [{ in: 'body', path: 'address.pincode', message: '6-digit pincode' }]`.
 * Returns `{ 'address.pincode': '6-digit pincode' }` (first message per field).
 */
export function fieldErrorsOf(error: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return out;
  for (const item of error.details as unknown[]) {
    if (typeof item !== 'object' || item === null) continue;
    const { path, message } = item as { path?: unknown; message?: unknown };
    const key = Array.isArray(path) ? path.join('.') : typeof path === 'string' ? path : '';
    if (key && typeof message === 'string' && !(key in out)) out[key] = message;
  }
  return out;
}

/**
 * Field errors for one form: API field errors whose path starts with `prefix` (prefix removed),
 * e.g. pickFieldErrors(errs, 'address.') → { pincode: '…' }.
 */
export function pickFieldErrors(errors: Record<string, string>, prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(errors)) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out;
}

/** True for a 403 that means "your plan does not include this" (premium features, plan limits). */
export function isPlanError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403 && /plan/i.test(error.message);
}

/** The message for a toast when the error is not about one field. */
export function formErrorMessage(error: unknown): string {
  return getErrorMessage(error);
}

/**
 * Bookings returned with a 409 (e.g. "Rohan has 2 upcoming bookings. Move or cancel them first.").
 * Shape: details.appointments = [{ appointmentId, startAt, customerName, stylistName }].
 */
export function conflictAppointmentsOf(
  error: unknown,
): Array<{ appointmentId: string; startAt: string; customerName: string; stylistName: string }> {
  if (!(error instanceof ApiError) || typeof error.details !== 'object' || error.details === null) return [];
  const list = (error.details as { appointments?: unknown }).appointments;
  return Array.isArray(list) ? (list as Array<{ appointmentId: string; startAt: string; customerName: string; stylistName: string }>) : [];
}
