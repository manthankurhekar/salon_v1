import { minutesOfDay, utcToZoned, weekdayOf } from '@salonos/shared';

/** Plain shapes, so these helpers work on lean docs and test data alike. */
export interface HoursDayLike {
  day?: number | null;
  open?: string | null;
  close?: string | null;
  closed?: boolean | null;
}
export interface HolidayLike {
  date?: string | null;
  reason?: string | null;
}
export interface SalonHoursLike {
  openingHours?: HoursDayLike[] | null;
  holidays?: HolidayLike[] | null;
}

/** Salon hours on a salon-local date, or null when closed that day (weekly closed day or holiday). */
export function hoursOnDate(salon: SalonHoursLike, date: string): { open: string; close: string } | null {
  if ((salon.holidays ?? []).some((h) => h.date === date)) return null;
  const weekday = weekdayOf(date);
  const day = (salon.openingHours ?? []).find((d) => d.day === weekday);
  if (!day || day.closed || !day.open || !day.close) return null;
  return { open: day.open, close: day.close };
}

/** "Open now" and today's hours, both in the salon's own timezone. */
export function openStatus(
  salon: SalonHoursLike,
  tz: string,
  now: Date,
): { openNow: boolean; todayHours: { open: string; close: string } | null } {
  const local = utcToZoned(now, tz);
  const todayHours = hoursOnDate(salon, local.date);
  const openNow = !!todayHours && local.minutes >= minutesOfDay(todayHours.open) && local.minutes < minutesOfDay(todayHours.close);
  return { openNow, todayHours };
}

/** Default hours for a new salon: 10:00–21:00, all 7 days. */
export function defaultOpeningHours(): Array<{ day: number; open: string; close: string; closed: boolean }> {
  return [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '10:00', close: '21:00', closed: false }));
}
