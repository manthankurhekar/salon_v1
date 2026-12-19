/**
 * The scheduling engine. PURE: no database, no clock — plain data in, plain data out.
 *
 * Words:
 *  - block   = 15 minutes of one stylist's time starting on :00/:15/:30/:45 (UTC and IST boundaries line up).
 *  - need    = ceil((total service minutes + buffer) / 15) blocks.
 *  - window  = the part of the day when the salon is open AND the stylist works.
 *
 * Every booking (online, walk-in, owner) is checked here first; the unique index on slot blocks is the
 * final guard against two requests at the same moment.
 */
import {
  addDaysToDate,
  blocksNeeded,
  ceilToSlot,
  minutesOfDay,
  SLOT_MINUTES,
  todayIn,
  weekdayOf,
  zonedToUtc,
} from '@salonos/shared';

const BLOCK_MS = SLOT_MINUTES * 60_000;

export interface EngineSalon {
  timezone: string;
  openingHours: Array<{ day: number; open: string; close: string; closed: boolean }>;
  holidays: Array<{ date: string }>;
  settings: { bufferAfterMin: number; maxAdvanceDays: number };
}

export interface EngineStylist {
  id: string;
  serviceIds: string[];
  workingHours: Array<{ day: number; start: string; end: string; off: boolean }>;
  breaks: Array<{ days: number[]; start: string; end: string; label: string }>;
  timeOff: Array<{ from: string; to: string }>;
}

export interface DayInput {
  /** salon-local YYYY-MM-DD */
  date: string;
  now: Date;
  salon: EngineSalon;
  stylists: EngineStylist[];
  /** stylistId → set of occupied slotStart epoch ms */
  occupied: Map<string, Set<number>>;
  serviceIds: string[];
  totalDurationMin: number;
  /** minutes from now before the first allowed start (online: salon setting; walk-in/owner: 0) */
  leadTimeMin: number;
  /** enforce "not in the past / not beyond maxAdvanceDays" (online bookings) */
  enforceAdvanceWindow?: boolean;
  /** owner override: ignore salon/stylist hours and breaks (whole local day), never occupancy */
  ignoreRules?: boolean;
  /** override the number of blocks (reschedule keeps the booking's original length) */
  needOverride?: number;
}

export interface Interval {
  start: Date;
  end: Date;
}

export interface StylistDay {
  stylistId: string;
  eligible: boolean;
  /** works this day (not weekly off, not on leave, salon open) */
  working: boolean;
  window: Interval | null;
  breaks: Array<Interval & { label: string }>;
  /** free 15-min blocks inside the window, ascending epoch ms */
  freeBlocks: number[];
  /** valid start times (epoch ms) for the whole booking, ascending */
  starts: number[];
}

export type ClosedReason = 'holiday' | 'closed' | 'out_of_range' | null;

export interface DayResult {
  date: string;
  closedReason: ClosedReason;
  need: number;
  /** now + lead time, rounded up to a block boundary */
  earliest: Date;
  salonWindow: Interval | null;
  stylists: StylistDay[];
}

export function isHoliday(salon: EngineSalon, date: string): boolean {
  return salon.holidays.some((h) => h.date === date);
}

export function salonHoursOn(salon: EngineSalon, date: string): { open: string; close: string } | null {
  const day = weekdayOf(date);
  const h = salon.openingHours.find((d) => d.day === day);
  if (!h || h.closed || isHoliday(salon, date)) return null;
  return { open: h.open, close: h.close };
}

export function isOnLeave(stylist: EngineStylist, date: string): boolean {
  return stylist.timeOff.some((t) => t.from <= date && date <= t.to);
}

export function canDoAll(stylist: EngineStylist, serviceIds: string[]): boolean {
  const own = new Set(stylist.serviceIds.map(String));
  return serviceIds.every((id) => own.has(String(id)));
}

/** Salon hours ∩ stylist hours on that date, or null when they don't work. */
export function stylistWindow(salon: EngineSalon, stylist: EngineStylist, date: string): Interval | null {
  const salonHours = salonHoursOn(salon, date);
  if (!salonHours || isOnLeave(stylist, date)) return null;
  const wh = stylist.workingHours.find((d) => d.day === weekdayOf(date));
  if (!wh || wh.off) return null;
  const startMin = Math.max(minutesOfDay(salonHours.open), minutesOfDay(wh.start));
  const endMin = Math.min(minutesOfDay(salonHours.close), minutesOfDay(wh.end));
  if (endMin <= startMin) return null;
  return { start: zonedToUtc(date, startMin, salon.timezone), end: zonedToUtc(date, endMin, salon.timezone) };
}

export function stylistBreaks(salon: EngineSalon, stylist: EngineStylist, date: string): Array<Interval & { label: string }> {
  const day = weekdayOf(date);
  return stylist.breaks
    .filter((b) => b.days.includes(day))
    .map((b) => ({ start: zonedToUtc(date, b.start, salon.timezone), end: zonedToUtc(date, b.end, salon.timezone), label: b.label || 'Break' }))
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

function overlapsAny(blockStart: number, intervals: Interval[]): boolean {
  const blockEnd = blockStart + BLOCK_MS;
  return intervals.some((i) => blockStart < i.end.getTime() && blockEnd > i.start.getTime());
}

export function computeDay(input: DayInput): DayResult {
  const { date, salon, now } = input;
  const need = input.needOverride ?? blocksNeeded(input.totalDurationMin, salon.settings.bufferAfterMin);
  const earliest = ceilToSlot(new Date(now.getTime() + input.leadTimeMin * 60_000));
  const base = { date, need, earliest };

  if (input.enforceAdvanceWindow) {
    const today = todayIn(salon.timezone, now);
    if (date < today || date > addDaysToDate(today, salon.settings.maxAdvanceDays)) {
      return { ...base, closedReason: 'out_of_range', salonWindow: null, stylists: input.stylists.map((s) => emptyDay(s, input.serviceIds)) };
    }
  }

  let salonWindow: Interval | null;
  let closedReason: ClosedReason = null;
  if (input.ignoreRules) {
    salonWindow = { start: zonedToUtc(date, 0, salon.timezone), end: zonedToUtc(addDaysToDate(date, 1), 0, salon.timezone) };
  } else {
    const hours = salonHoursOn(salon, date);
    if (!hours) closedReason = isHoliday(salon, date) ? 'holiday' : 'closed';
    salonWindow = hours ? { start: zonedToUtc(date, hours.open, salon.timezone), end: zonedToUtc(date, hours.close, salon.timezone) } : null;
  }

  const stylists = input.stylists.map((s): StylistDay => {
    const eligible = canDoAll(s, input.serviceIds);
    const window = input.ignoreRules ? (isOnLeave(s, date) ? null : salonWindow) : stylistWindow(salon, s, date);
    if (!window) return { stylistId: s.id, eligible, working: false, window: null, breaks: [], freeBlocks: [], starts: [] };
    const breaks = input.ignoreRules ? [] : stylistBreaks(salon, s, date);
    const occupied = input.occupied.get(s.id) ?? new Set<number>();
    const free: number[] = [];
    for (let t = window.start.getTime(); t + BLOCK_MS <= window.end.getTime(); t += BLOCK_MS) {
      if (!occupied.has(t) && !overlapsAny(t, breaks)) free.push(t);
    }
    const starts: number[] = [];
    if (eligible && need > 0) {
      const freeSet = new Set(free);
      for (const t of free) {
        if (t < earliest.getTime()) continue;
        let ok = true;
        for (let k = 1; k < need; k++) {
          if (!freeSet.has(t + k * BLOCK_MS)) {
            ok = false;
            break;
          }
        }
        if (ok) starts.push(t);
      }
    }
    return { stylistId: s.id, eligible, working: true, window, breaks, freeBlocks: free, starts };
  });

  return { ...base, closedReason, salonWindow, stylists };
}

function emptyDay(s: EngineStylist, serviceIds: string[]): StylistDay {
  return { stylistId: s.id, eligible: canDoAll(s, serviceIds), working: false, window: null, breaks: [], freeBlocks: [], starts: [] };
}

/** The block start times a booking of `need` blocks at `start` holds. */
export function blockStartsFor(start: Date, need: number): Date[] {
  return Array.from({ length: need }, (_, k) => new Date(start.getTime() + k * BLOCK_MS));
}

/** Next free gap at or after `from`: its start and length in minutes (contiguous free blocks). */
export function nextGap(day: StylistDay, from: Date): { start: Date; minutes: number } | null {
  const first = day.freeBlocks.find((t) => t >= from.getTime());
  if (first === undefined) return null;
  const set = new Set(day.freeBlocks);
  let n = 0;
  while (set.has(first + n * BLOCK_MS)) n++;
  return { start: new Date(first), minutes: n * SLOT_MINUTES };
}
