import { daysBetween, minutesOfDay, utcToZoned, weekdayOf, type ClashWarning } from '@salonos/shared';
import { hoursOnDate, type SalonHoursLike } from './salon.hours';

/**
 * Pure clash checks (no database). A "clash" is an upcoming booking that a schedule change now puts outside
 * working time. Clashes are only reported as a warning; nothing is ever cancelled automatically.
 */

export interface ClashCandidate {
  appointmentId: string;
  startAt: Date;
  /** held end (whole 15-min blocks, includes buffer) */
  blockEndAt: Date;
  customerName: string;
  stylistName: string;
}

export interface StaffScheduleLike {
  workingHours?: Array<{ day?: number | null; start?: string | null; end?: string | null; off?: boolean | null }> | null;
  breaks?: Array<{ days?: number[] | null; start?: string | null; end?: string | null }> | null;
  timeOff?: Array<{ from?: string | null; to?: string | null }> | null;
}

export interface LocalSpan {
  /** salon-local date of the start */
  date: string;
  weekday: number;
  /** minutes from that day's midnight */
  startMin: number;
  /** may be > 1440 if the booking runs past midnight */
  endMin: number;
}

/** [startAt, blockEndAt) in salon-local minutes of the start day. */
export function localSpan(startAt: Date, blockEndAt: Date, tz: string): LocalSpan {
  const s = utcToZoned(startAt, tz);
  const e = utcToZoned(blockEndAt, tz);
  const endMin = e.minutes + 1440 * daysBetween(s.date, e.date);
  return { date: s.date, weekday: weekdayOf(s.date), startMin: s.minutes, endMin };
}

/** True when the salon is closed that day (closed weekday or holiday), or the booking is outside opening hours. */
export function clashesWithSalonHours(appt: Pick<ClashCandidate, 'startAt' | 'blockEndAt'>, salon: SalonHoursLike, tz: string): boolean {
  const span = localSpan(appt.startAt, appt.blockEndAt, tz);
  const hours = hoursOnDate(salon, span.date);
  if (!hours) return true;
  return span.startMin < minutesOfDay(hours.open) || span.endMin > minutesOfDay(hours.close);
}

/** True when the stylist is on leave or weekly off that day, or the booking is outside their hours or touches a break. */
export function clashesWithStaffSchedule(appt: Pick<ClashCandidate, 'startAt' | 'blockEndAt'>, staff: StaffScheduleLike, tz: string): boolean {
  const span = localSpan(appt.startAt, appt.blockEndAt, tz);
  if ((staff.timeOff ?? []).some((t) => !!t.from && !!t.to && t.from <= span.date && span.date <= t.to)) return true;
  const day = (staff.workingHours ?? []).find((d) => d.day === span.weekday);
  if (!day || day.off || !day.start || !day.end) return true;
  if (span.startMin < minutesOfDay(day.start) || span.endMin > minutesOfDay(day.end)) return true;
  return (staff.breaks ?? []).some((b) => {
    if (!b.start || !b.end || !(b.days ?? []).includes(span.weekday)) return false;
    return span.startMin < minutesOfDay(b.end) && minutesOfDay(b.start) < span.endMin;
  });
}

export function toClashList(list: ClashCandidate[]): ClashWarning['clashes'] {
  return [...list]
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
    .map((c) => ({ appointmentId: c.appointmentId, startAt: c.startAt.toISOString(), customerName: c.customerName, stylistName: c.stylistName }));
}

export function salonClashes(appts: ClashCandidate[], salon: SalonHoursLike, tz: string): ClashWarning['clashes'] {
  return toClashList(appts.filter((a) => clashesWithSalonHours(a, salon, tz)));
}

export function staffClashes(appts: ClashCandidate[], staff: StaffScheduleLike, tz: string): ClashWarning['clashes'] {
  return toClashList(appts.filter((a) => clashesWithStaffSchedule(a, staff, tz)));
}
