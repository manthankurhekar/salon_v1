import { errCode } from '../../lib/db';
import { Errors } from '../../lib/errors';

/** Runs a write; a duplicate key (unique code) becomes 409 CONFLICT with a clear message. */
export async function conflictOnDuplicate<T>(message: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (errCode(e) === 11000) throw Errors.conflict(message);
    throw e;
  }
}

/** "YYYY-MM-DD" strings compare correctly as text. */
export function assertDateOrder(from: string, to: string): void {
  if (from > to) throw Errors.badRequest('validFrom must be on or before validTo');
}

/** percent needs valueBps, flat needs valuePaise (same rule for coupons and commission rules). */
export function assertValueForType(r: { type: 'percent' | 'flat'; valueBps?: number | null; valuePaise?: number | null }): void {
  if (r.type === 'percent' && r.valueBps == null) throw Errors.badRequest('Give valueBps for a percent type');
  if (r.type === 'flat' && r.valuePaise == null) throw Errors.badRequest('Give valuePaise for a flat type');
}
