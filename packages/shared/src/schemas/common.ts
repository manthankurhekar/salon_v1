import { z } from 'zod';
import { normalizeIndianPhone } from '../phone';
import { isValidDateStr, isValidTimeStr, minutesOfDay } from '../time';

export const objectId = z.string().regex(/^[a-f0-9]{24}$/i, 'Must be a valid id');

/** Indian mobile, normalised to "+91XXXXXXXXXX". */
export const indianPhone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const n = normalizeIndianPhone(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid 10-digit Indian mobile number' });
      return z.NEVER;
    }
    return n;
  });

export const dateStr = z.string().refine(isValidDateStr, 'Use YYYY-MM-DD');

/** "HH:mm" (any minute) */
export const timeStr = z.string().refine(isValidTimeStr, 'Use HH:mm (24-hour)');

/** "HH:mm" on a 15-minute boundary (salon/staff hours and breaks). */
export const slotTimeStr = timeStr.refine((t) => minutesOfDay(t) % 15 === 0, 'Minutes must be 00, 15, 30 or 45');

export const isoInstant = z.iso.datetime({ offset: true }).transform((s) => new Date(s));

export const weekday = z.number().int().min(0).max(6);

/** "a,b,c" or ["a","b"] → string[] of ids (for query strings). */
export const idList = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(',')).map((s) => s.trim()).filter(Boolean))
  .pipe(z.array(objectId).min(1, 'Pick at least one service').max(10));

export const stylistChoice = z.union([z.literal('any'), objectId]);

export const paise = z.number().int().min(0).max(10_000_000_00);

export const boolish = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .transform((v) => v === true || v === 'true' || v === '1');

export const idParams = z.object({ id: objectId });
export const salonParams = z.object({ salonId: objectId });
export const salonItemParams = z.object({ salonId: objectId, id: objectId });
export const slugParams = z.object({ slug: z.string().min(1).max(120) });
