import { blocksNeeded, formatIndianPhone, normalizeIndianPhone } from '@salonos/shared';

/**
 * Small pure helpers for the owner setup forms.
 * Owners type rupees and percents; the API wants whole paise and basis points (1% = 100 bps).
 */

/** "399" → 39900, "1,299.5" → 129950, "₹ 450" → 45000. Empty, negative, or more than 2 decimals → null. */
export function parseRupees(input: string): number | null {
  const clean = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole = '0', frac = ''] = clean.split('.');
  // Work in whole numbers so 0.1 + 0.2 style float errors never reach the API.
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** 39900 → "399", 39950 → "399.50" (for filling a rupees input). */
export function paiseToRupeesInput(paise: number): string {
  if (!Number.isFinite(paise) || paise < 0) return '';
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, '0')}`;
}

/** "18" → 1800, "2.5" → 250, "" → null. Two decimals at most (1 bps = 0.01%). */
export function parsePercentToBps(input: string): number | null {
  const clean = input.replace(/[%\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [whole = '0', frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** 1800 → "18", 250 → "2.5", 1234 → "12.34". */
export function bpsToPercentInput(bps: number): string {
  if (!Number.isFinite(bps) || bps < 0) return '';
  const whole = Math.floor(bps / 100);
  const rest = bps % 100;
  if (rest === 0) return String(whole);
  return `${whole}.${String(rest).padStart(2, '0').replace(/0$/, '')}`;
}

/** 45 → "45 min", 60 → "1 hr", 90 → "1 hr 30 min". */
export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

/**
 * Duration with the number of 15-minute calendar slots it holds: 45 → "45 min (3 slots)", 15 → "15 min (1 slot)",
 * 20 → "20 min (2 slots)" (a 20-minute service still holds two 15-minute blocks).
 */
export function durationLabel(min: number): string {
  const slots = blocksNeeded(min);
  return `${formatDuration(min)} (${slots} ${slots === 1 ? 'slot' : 'slots'})`;
}

/** Service durations offered in the form: 15 min to 8 hours in 15-minute steps. */
export const DURATION_STEP = 15;
export const DURATION_MIN = 15;
export const DURATION_MAX = 480;

/** Move a duration one step up/down, staying on the 15-minute grid and inside the limits. */
export function stepDuration(current: number, direction: 1 | -1): number {
  const snapped = direction > 0 ? Math.floor(current / DURATION_STEP) * DURATION_STEP : Math.ceil(current / DURATION_STEP) * DURATION_STEP;
  const next = snapped + direction * DURATION_STEP;
  return Math.min(DURATION_MAX, Math.max(DURATION_MIN, next));
}

/** "+919876543210" → "9876543210" (the +91 is shown as a prefix in the input). */
export function phoneForInput(e164: string | null | undefined): string {
  if (!e164) return '';
  const m = /^\+91(\d{10})$/.exec(e164);
  return m ? m[1]! : e164;
}

/** Readable phone for display: "+91 98765 43210" for Indian numbers, otherwise as stored. */
export function formatPhoneDisplay(phone: string | null | undefined): string {
  if (!phone) return '';
  return formatIndianPhone(normalizeIndianPhone(phone) ?? phone);
}

/** True when the text is a valid Indian mobile (10 digits starting with 6-9, +91/0 allowed). */
export function isIndianMobile(input: string): boolean {
  return normalizeIndianPhone(input) !== null;
}

/** Simple email check for instant feedback (the API does the real check). */
export function looksLikeEmail(input: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.trim());
}

const PASSWORD_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 10-character temporary password without look-alike letters (no 0/O, 1/l/I). */
export function generateTempPassword(length = 10): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += PASSWORD_ALPHABET[b % PASSWORD_ALPHABET.length];
  return out;
}

/** Whole number from a text box ("" or junk → null). */
export function parseWholeNumber(input: string): number | null {
  const clean = input.trim();
  if (!/^\d+$/.test(clean)) return null;
  return Number(clean);
}
