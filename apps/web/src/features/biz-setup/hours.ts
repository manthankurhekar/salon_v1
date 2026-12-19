import {
  formatHHmm12,
  minutesOfDay,
  timeFromMinutes,
  weekdayShort,
  type BreakRule,
  type OpeningHoursDay,
  type WorkingDay,
} from '@salonos/shared';

/**
 * One row of a weekly schedule. Salon opening hours ({open, close, closed}) and stylist working hours
 * ({start, end, off}) use the same editor, so both are turned into this shape first.
 * Times are "HH:mm" in salon time. 0 = Sunday … 6 = Saturday.
 */
export interface DayRow {
  day: number;
  start: string;
  end: string;
  off: boolean;
}

/** Monday first, like Indian calendars and the designs. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const DEFAULT_START = '10:00';
export const DEFAULT_END = '21:00';

/** "00:00", "00:15", … "23:45" (or a smaller window). Hours must sit on a 15-minute boundary. */
export function timeOptions(from = '00:00', to = '23:45'): string[] {
  const out: string[] = [];
  for (let m = minutesOfDay(from); m <= minutesOfDay(to); m += 15) out.push(timeFromMinutes(m));
  return out;
}

/** Always 7 rows, sorted Sunday→Saturday, missing days filled with the default. */
export function fullWeek(rows: ReadonlyArray<DayRow>, fallback: Omit<DayRow, 'day'> = { start: DEFAULT_START, end: DEFAULT_END, off: false }): DayRow[] {
  return [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const found = rows.find((r) => r.day === day);
    return found ? { ...found } : { day, ...fallback };
  });
}

export function fromOpeningHours(days: ReadonlyArray<OpeningHoursDay>): DayRow[] {
  return fullWeek(days.map((d) => ({ day: d.day, start: d.open, end: d.close, off: d.closed })));
}

export function toOpeningHours(rows: ReadonlyArray<DayRow>): OpeningHoursDay[] {
  return fullWeek(rows).map((r) => ({ day: r.day, open: r.start, close: r.end, closed: r.off }));
}

export function fromWorkingHours(days: ReadonlyArray<WorkingDay>): DayRow[] {
  return fullWeek(days.map((d) => ({ day: d.day, start: d.start, end: d.end, off: d.off })));
}

export function toWorkingHours(rows: ReadonlyArray<DayRow>): WorkingDay[] {
  return fullWeek(rows).map((r) => ({ day: r.day, start: r.start, end: r.end, off: r.off }));
}

/** A new stylist works the salon's hours; a day the salon is closed is their day off. */
export function workingHoursFromSalon(openingHours: ReadonlyArray<OpeningHoursDay>): DayRow[] {
  return fromOpeningHours(openingHours);
}

function isSlotTime(t: string): boolean {
  return /^([01]\d|2[0-3]):(00|15|30|45)$/.test(t);
}

/**
 * Problems per weekday: { 3: "Closing time must be after opening time" }. Days marked off are not checked.
 * `closeWord` lets the stylist editor say "End time" instead of "Closing time".
 */
export function validateWeek(rows: ReadonlyArray<DayRow>, closeWord: 'closing' | 'end' = 'closing'): Record<number, string> {
  const errors: Record<number, string> = {};
  for (const r of rows) {
    if (r.off) continue;
    if (!isSlotTime(r.start) || !isSlotTime(r.end)) {
      errors[r.day] = 'Pick times on the quarter hour (:00, :15, :30, :45)';
    } else if (minutesOfDay(r.end) <= minutesOfDay(r.start)) {
      errors[r.day] = closeWord === 'closing' ? 'Closing time must be after opening time' : 'End time must be after start time';
    }
  }
  return errors;
}

export function hasOpenDay(rows: ReadonlyArray<DayRow>): boolean {
  return rows.some((r) => !r.off);
}

/** Problems per break (by index): end after start, at least one day. */
export function validateBreaks(breaks: ReadonlyArray<BreakRule>): Record<number, string> {
  const errors: Record<number, string> = {};
  breaks.forEach((b, i) => {
    if (b.days.length === 0) errors[i] = 'Pick at least one day';
    else if (!isSlotTime(b.start) || !isSlotTime(b.end)) errors[i] = 'Pick times on the quarter hour (:00, :15, :30, :45)';
    else if (minutesOfDay(b.end) <= minutesOfDay(b.start)) errors[i] = 'Break end must be after start';
  });
  return errors;
}

/** "Mon, Tue, Wed" → "Mon–Wed" style short list for a set of weekdays (Monday first). */
export function daysLabel(days: ReadonlyArray<number>): string {
  const set = new Set(days);
  if (set.size === 7) return 'Every day';
  if (set.size === 0) return 'No days';
  const ordered = WEEK_ORDER.filter((d) => set.has(d));
  // Group neighbours in Monday-first order: Mon–Fri, Sun.
  const groups: number[][] = [];
  for (const d of ordered) {
    const last = groups[groups.length - 1];
    const prev = last?.[last.length - 1];
    if (last && prev !== undefined && WEEK_ORDER.indexOf(d as (typeof WEEK_ORDER)[number]) === WEEK_ORDER.indexOf(prev as (typeof WEEK_ORDER)[number]) + 1) {
      last.push(d);
    } else {
      groups.push([d]);
    }
  }
  return groups
    .map((g) => (g.length >= 3 ? `${weekdayShort(g[0]!)}–${weekdayShort(g[g.length - 1]!)}` : g.map(weekdayShort).join(', ')))
    .join(', ');
}

/** "10:00 AM – 9:00 PM" */
export function rangeLabel(start: string, end: string): string {
  return `${formatHHmm12(start)} – ${formatHHmm12(end)}`;
}

/**
 * Short summary of a week for list rows: "Mon–Sat 10:00 AM – 9:00 PM · Sun off".
 * Days with the same hours are grouped.
 */
export function weekSummary(rows: ReadonlyArray<DayRow>, offWord = 'off'): string {
  const week = fullWeek(rows);
  const byHours = new Map<string, number[]>();
  const offDays: number[] = [];
  for (const d of WEEK_ORDER) {
    const r = week.find((x) => x.day === d)!;
    if (r.off) offDays.push(d);
    else {
      const key = `${r.start}-${r.end}`;
      byHours.set(key, [...(byHours.get(key) ?? []), d]);
    }
  }
  const parts = [...byHours.entries()].map(([key, days]) => {
    const [s, e] = key.split('-') as [string, string];
    return `${daysLabel(days)} ${rangeLabel(s, e)}`;
  });
  if (offDays.length) parts.push(`${daysLabel(offDays)} ${offWord}`);
  return parts.join(' · ') || `Every day ${offWord}`;
}
