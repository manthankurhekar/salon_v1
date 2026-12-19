import { TZDate } from '@date-fns/tz';
import { SLOT_MINUTES } from './enums';

/**
 * Time rules for the whole app:
 * - Instants are stored and sent as UTC (Date / ISO string).
 * - A salon's calendar day is "YYYY-MM-DD" and a time of day is "HH:mm", both in the salon's timezone.
 * IST (UTC+5:30) has no daylight saving, but nothing here assumes that.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseDateStr(date: string): { y: number; m: number; d: number } {
  const m = DATE_RE.exec(date);
  if (!m) throw new Error(`Bad date "${date}"`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

export function isValidDateStr(date: string): boolean {
  const m = DATE_RE.exec(date);
  if (!m) return false;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return dt.getUTCFullYear() === Number(m[1]) && dt.getUTCMonth() === Number(m[2]) - 1 && dt.getUTCDate() === Number(m[3]);
}

export function isValidTimeStr(time: string): boolean {
  return TIME_RE.test(time);
}

/** "10:30" → 630 */
export function minutesOfDay(time: string): number {
  const m = TIME_RE.exec(time);
  if (!m) throw new Error(`Bad time "${time}"`);
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 630 → "10:30" */
export function timeFromMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** 0 = Sunday … 6 = Saturday, for a calendar date (timezone-independent). */
export function weekdayOf(date: string): number {
  const { y, m, d } = parseDateStr(date);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDaysToDate(date: string, days: number): string {
  const { y, m, d } = parseDateStr(date);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  const pa = parseDateStr(a);
  const pb = parseDateStr(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

/** Salon-local date + "HH:mm" (or minutes from midnight) → UTC instant. */
export function zonedToUtc(date: string, time: string | number, tz: string): Date {
  const { y, m, d } = parseDateStr(date);
  const mins = typeof time === 'number' ? time : minutesOfDay(time);
  const local = new TZDate(y, m - 1, d, Math.floor(mins / 60), mins % 60, 0, 0, tz);
  return new Date(local.getTime());
}

const partsCache = new Map<string, Intl.DateTimeFormat>();
function partsFmt(tz: string): Intl.DateTimeFormat {
  let f = partsCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    partsCache.set(tz, f);
  }
  return f;
}

/** UTC instant → salon-local { date: "YYYY-MM-DD", time: "HH:mm", minutes } */
export function utcToZoned(instant: Date | string, tz: string): { date: string; time: string; minutes: number } {
  const dt = typeof instant === 'string' ? new Date(instant) : instant;
  const p = Object.fromEntries(partsFmt(tz).formatToParts(dt).map((x) => [x.type, x.value]));
  const time = `${p.hour}:${p.minute}`;
  return { date: `${p.year}-${p.month}-${p.day}`, time, minutes: minutesOfDay(time) };
}

export function todayIn(tz: string, now: Date = new Date()): string {
  return utcToZoned(now, tz).date;
}

/** Round an instant UP to the next 15-minute boundary (unchanged if already on one). */
export function ceilToSlot(instant: Date): Date {
  const ms = SLOT_MINUTES * 60_000;
  return new Date(Math.ceil(instant.getTime() / ms) * ms);
}

export function isOnSlotBoundary(instant: Date): boolean {
  return instant.getTime() % (SLOT_MINUTES * 60_000) === 0;
}

/** ceil((duration + buffer) / 15). 65 min, buffer 0 → 5 blocks. */
export function blocksNeeded(totalDurationMin: number, bufferAfterMin = 0): number {
  return Math.ceil((totalDurationMin + bufferAfterMin) / SLOT_MINUTES);
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * 60_000);
}

const time12Cache = new Map<string, Intl.DateTimeFormat>();
/** UTC instant → "11:45 AM" in the given timezone. */
export function formatTime12(instant: Date | string, tz: string): string {
  let f = time12Cache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
    time12Cache.set(tz, f);
  }
  return f.format(typeof instant === 'string' ? new Date(instant) : instant);
}

/** "14:30" → "2:30 PM" */
export function formatHHmm12(time: string): string {
  const mins = minutesOfDay(time);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function weekdayShort(day: number): string {
  return WEEKDAYS_SHORT[day] ?? '';
}
export function weekdayLong(day: number): string {
  return WEEKDAYS_LONG[day] ?? '';
}

/** "2026-12-19" → "Sat, 19 Dec" */
export function formatDateShort(date: string): string {
  const { m, d } = parseDateStr(date);
  return `${WEEKDAYS_SHORT[weekdayOf(date)]}, ${d} ${MONTHS_SHORT[m - 1]}`;
}

/** "2026-12-19" → "Sat, 19 Dec 2026" */
export function formatDateWithYear(date: string): string {
  return `${formatDateShort(date)} ${parseDateStr(date).y}`;
}

/** "2026-12-19" → "December 2026" */
export function formatMonthYear(date: string): string {
  const { y, m } = parseDateStr(date);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}
