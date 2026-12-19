/**
 * Pure helpers for the owner/staff day screens (no React, no network), so they are easy to test.
 * Times: instants are UTC ISO strings from the API; everything shown is in the salon's timezone.
 */
import {
  ACTIVE_STATUSES,
  formatDateShort,
  SLOT_MINUTES,
  ceilToSlot,
  formatTime12,
  todayIn,
  utcToZoned,
  zonedToUtc,
  type AppointmentDTO,
  type CalendarDTO,
  type CalendarStylistDTO,
  type Role,
  type SalonCustomerDTO,
  type WalkinOptionDTO,
} from '@salonos/shared';

const MINUTE = 60_000;
const SLOT_MS = SLOT_MINUTES * MINUTE;

// ------------------------------------------------------------------ timeline maths

/** Height of one hour on the calendar, in px. 15 minutes = 20 px. */
export const HOUR_HEIGHT = 80;
export const PX_PER_MIN = HOUR_HEIGHT / 60;

/** Part of a salon day, as minutes after local midnight (600 = 10:00). */
export interface MinuteRange {
  startMin: number;
  endMin: number;
}

/** Default range when a day has no hours and no bookings: 10 AM – 9 PM. */
export const DEFAULT_RANGE: MinuteRange = { startMin: 600, endMin: 1260 };

/**
 * Minutes from the salon's local midnight of `date` to `iso`.
 * Can be below 0 or above 1440 when the instant is on another day.
 */
export function minuteOnDate(iso: string, date: string, tz: string): number {
  const midnight = zonedToUtc(date, 0, tz).getTime();
  return Math.round((new Date(iso).getTime() - midnight) / MINUTE);
}

/** Salon-local date + minutes after midnight → UTC ISO string. */
export function instantAt(date: string, minutes: number, tz: string): string {
  return new Date(zonedToUtc(date, 0, tz).getTime() + minutes * MINUTE).toISOString();
}

/**
 * Which hours the day view should show: from the earliest opening/booking to the latest closing/booking,
 * widened to whole hours and kept inside the day.
 */
export function timelineRange(cal: Pick<CalendarDTO, 'date' | 'timezone' | 'dayStart' | 'dayEnd' | 'stylists'>): MinuteRange {
  const { date, timezone: tz } = cal;
  const points: number[] = [];
  if (cal.dayStart) points.push(minuteOnDate(cal.dayStart, date, tz));
  if (cal.dayEnd) points.push(minuteOnDate(cal.dayEnd, date, tz));
  for (const s of cal.stylists) {
    for (const w of s.windows) points.push(minuteOnDate(w.start, date, tz), minuteOnDate(w.end, date, tz));
    for (const a of s.appointments) points.push(minuteOnDate(a.startAt, date, tz), minuteOnDate(a.blockEndAt, date, tz));
  }
  if (points.length === 0) return { ...DEFAULT_RANGE };
  const startMin = Math.max(0, Math.floor(Math.min(...points) / 60) * 60);
  let endMin = Math.min(24 * 60, Math.ceil(Math.max(...points) / 60) * 60);
  if (endMin <= startMin) endMin = Math.min(24 * 60, startMin + 60);
  return { startMin, endMin };
}

/** Total height of the timeline for a range. */
export function timelineHeight(range: MinuteRange): number {
  return (range.endMin - range.startMin) * PX_PER_MIN;
}

/** Top offset and height (px) of something from `startIso` to `endIso`, clipped to the range. */
export function blockGeometry(
  startIso: string,
  endIso: string,
  date: string,
  tz: string,
  range: MinuteRange,
): { top: number; height: number } {
  const clip = (m: number) => Math.min(range.endMin, Math.max(range.startMin, m));
  const s = clip(minuteOnDate(startIso, date, tz));
  const e = clip(minuteOnDate(endIso, date, tz));
  return { top: (s - range.startMin) * PX_PER_MIN, height: Math.max(0, (e - s) * PX_PER_MIN) };
}

/** Every whole hour in the range, including both ends: [600, 660, …, 1260]. */
export function hourMarks(range: MinuteRange): number[] {
  const marks: number[] = [];
  for (let m = Math.ceil(range.startMin / 60) * 60; m <= range.endMin; m += 60) marks.push(m);
  return marks;
}

/** 600 → "10 AM", 720 → "12 PM", 780 → "1 PM", 0 → "12 AM". */
export function hourLabel(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12} ${suffix}`;
}

/** A tap `y` px below the top of the timeline → the 15-minute slot it falls in (minutes after midnight). */
export function minuteFromOffset(y: number, range: MinuteRange): number {
  const raw = range.startMin + y / PX_PER_MIN;
  const snapped = Math.floor(raw / SLOT_MINUTES) * SLOT_MINUTES;
  return Math.min(range.endMin - SLOT_MINUTES, Math.max(range.startMin, snapped));
}

/** Parts of the range that are NOT inside any working window (for grey shading). */
export function outsideRanges(windows: MinuteRange[], range: MinuteRange): MinuteRange[] {
  const sorted = windows
    .map((w) => ({ startMin: Math.max(range.startMin, w.startMin), endMin: Math.min(range.endMin, w.endMin) }))
    .filter((w) => w.endMin > w.startMin)
    .sort((a, b) => a.startMin - b.startMin);
  const out: MinuteRange[] = [];
  let cursor = range.startMin;
  for (const w of sorted) {
    if (w.startMin > cursor) out.push({ startMin: cursor, endMin: w.startMin });
    cursor = Math.max(cursor, w.endMin);
  }
  if (cursor < range.endMin) out.push({ startMin: cursor, endMin: range.endMin });
  return out;
}

/** Working windows of a stylist as minute ranges on `date`. */
export function windowRanges(stylist: Pick<CalendarStylistDTO, 'windows'>, date: string, tz: string): MinuteRange[] {
  return stylist.windows.map((w) => ({ startMin: minuteOnDate(w.start, date, tz), endMin: minuteOnDate(w.end, date, tz) }));
}

/** True when the slot [minute, minute+15) is outside working hours or touches a break. */
export function needsOverride(stylist: CalendarStylistDTO, date: string, tz: string, minute: number): boolean {
  const end = minute + SLOT_MINUTES;
  const inWindow = windowRanges(stylist, date, tz).some((w) => minute >= w.startMin && end <= w.endMin);
  if (!inWindow) return true;
  return stylist.breaks.some((b) => minute < minuteOnDate(b.end, date, tz) && end > minuteOnDate(b.start, date, tz));
}

// ------------------------------------------------------------------ free times (reschedule / new booking)

export interface FreeStartsInput {
  date: string;
  tz: string;
  stylist: CalendarStylistDTO;
  /** minutes the booking holds (whole 15-min blocks, buffer included) */
  holdMin: number;
  now: Date;
  /** the booking being moved: its own time does not count as busy */
  excludeAppointmentId?: string;
  /** owner "Ignore working hours": any time in `overrideRange`, still never over another booking */
  overrideRules?: boolean;
  overrideRange?: MinuteRange;
}

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) => aStart < bEnd && aEnd > bStart;

/**
 * Start times (UTC ms) when `stylist` can take a booking of `holdMin` minutes on `date`, worked out from
 * the calendar data. Same rules as the server engine: 15-minute steps, inside working hours, not over a
 * break, not over another active booking, not in the past. The server still has the final say (409).
 */
export function freeStartTimes(input: FreeStartsInput): number[] {
  const { date, tz, stylist, now, excludeAppointmentId } = input;
  const holdMs = Math.max(SLOT_MINUTES, Math.ceil(input.holdMin / SLOT_MINUTES) * SLOT_MINUTES) * MINUTE;
  const earliest = ceilToSlot(now).getTime();

  const busy = stylist.appointments
    .filter((a) => a.id !== excludeAppointmentId && ACTIVE_STATUSES.includes(a.status))
    .map((a) => [new Date(a.startAt).getTime(), new Date(a.blockEndAt).getTime()] as const);
  const breaks = stylist.breaks.map((b) => [new Date(b.start).getTime(), new Date(b.end).getTime()] as const);

  let spans: Array<readonly [number, number]>;
  if (input.overrideRules) {
    const r = input.overrideRange ?? { startMin: 0, endMin: 24 * 60 };
    spans = [[zonedToUtc(date, 0, tz).getTime() + r.startMin * MINUTE, zonedToUtc(date, 0, tz).getTime() + r.endMin * MINUTE]];
  } else {
    spans = stylist.windows.map((w) => [new Date(w.start).getTime(), new Date(w.end).getTime()] as const);
  }

  const starts: number[] = [];
  for (const [spanStart, spanEnd] of spans) {
    const first = Math.ceil(spanStart / SLOT_MS) * SLOT_MS;
    for (let t = first; t + holdMs <= spanEnd; t += SLOT_MS) {
      if (t < earliest) continue;
      const end = t + holdMs;
      if (busy.some(([s, e]) => overlaps(t, end, s, e))) continue;
      if (!input.overrideRules && breaks.some(([s, e]) => overlaps(t, end, s, e))) continue;
      starts.push(t);
    }
  }
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** Minutes a booking holds: whole 15-minute blocks of (services + buffer). 65 min → 75. */
export function holdMinutes(totalDurationMin: number, bufferAfterMin = 0): number {
  return Math.ceil((totalDurationMin + bufferAfterMin) / SLOT_MINUTES) * SLOT_MINUTES;
}

// ------------------------------------------------------------------ walk-in "who fits" cards

export type FitTone = 'fits' | 'short' | 'none';

export interface FitView {
  /** e.g. "Free now · fits 65 min", "Free at 12:00 PM · only 60 min free", "Doesn't do Facial" */
  tag: string;
  tone: FitTone;
  /** second line, e.g. "Fits at 2:00 PM" */
  note: string | null;
  selectable: boolean;
  /** when the walk-in would start with this stylist (UTC ISO) */
  startAt: string | null;
}

/** Card text for one stylist on the Add walk-in screen (design 3.5). */
export function describeFit(o: WalkinOptionDTO, ctx: { totalDurationMin: number; earliest: string; tz: string }): FitView {
  const t = (iso: string) => formatTime12(iso, ctx.tz);
  const isNow = (iso: string | null) => iso !== null && new Date(iso).getTime() <= new Date(ctx.earliest).getTime();
  switch (o.state) {
    case 'fits': {
      const from = o.freeFrom ?? o.fitsAt;
      const when = from === null || isNow(from) ? 'Free now' : `Free from ${t(from)}`;
      return { tag: `${when} · fits ${ctx.totalDurationMin} min`, tone: 'fits', note: null, selectable: true, startAt: o.fitsAt ?? o.freeFrom };
    }
    case 'short': {
      const when = o.freeFrom === null ? 'Free later' : isNow(o.freeFrom) ? 'Free now' : `Free at ${t(o.freeFrom)}`;
      const gap = o.gapMin !== null ? ` · only ${o.gapMin} min free` : '';
      return {
        tag: `${when}${gap}`,
        tone: 'short',
        note: o.fitsAt ? `Fits at ${t(o.fitsAt)}` : 'No gap long enough today',
        selectable: o.fitsAt !== null,
        startAt: o.fitsAt,
      };
    }
    case 'full':
      return { tag: 'Fully booked today', tone: 'none', note: null, selectable: false, startAt: null };
    case 'off':
      return { tag: 'Not working today', tone: 'none', note: null, selectable: false, startAt: null };
    case 'ineligible': {
      const names = o.missingServiceNames.length ? o.missingServiceNames.join(', ') : 'these services';
      return { tag: `Doesn't do ${names}`, tone: 'none', note: null, selectable: false, startAt: null };
    }
    default:
      return { tag: 'Not available', tone: 'none', note: null, selectable: false, startAt: null };
  }
}

/**
 * Which card to select: keep the current choice while it can still be picked, else the first one that can
 * (the server sorts "can start soonest" first).
 */
export function pickStylist(
  options: WalkinOptionDTO[],
  current: string | null,
  ctx: { totalDurationMin: number; earliest: string; tz: string },
): string | null {
  const ok = options.filter((o) => describeFit(o, ctx).selectable);
  if (current && ok.some((o) => o.stylistId === current)) return current;
  return ok[0]?.stylistId ?? null;
}

/** "65 min · 11:45 AM – 12:50 PM" (the real end the customer sees, not the rounded-up hold). */
export function bookingSummary(startAt: string | null, totalDurationMin: number, tz: string): string {
  if (totalDurationMin <= 0) return 'Pick a service';
  const dur = `${totalDurationMin} min`;
  if (!startAt) return dur;
  const end = new Date(new Date(startAt).getTime() + totalDurationMin * MINUTE);
  return `${dur} · ${formatTime12(startAt, tz)} – ${formatTime12(end, tz)}`;
}

// ------------------------------------------------------------------ what each person may do

export type AppointmentAction = 'accept' | 'reject' | 'start' | 'complete' | 'no_show' | 'reschedule' | 'cancel';

export interface Viewer {
  role: Role;
  staffId: string | null;
}

export function isOwnerRole(role: Role | undefined | null): boolean {
  return role === 'owner' || role === 'admin';
}

/** Start (and complete from "confirmed") opens this many minutes before the start time (API rule). */
export const START_WINDOW_MIN = 30;

export interface ActionState {
  action: AppointmentAction;
  /** false = shown greyed out, with `reason` */
  enabled: boolean;
  /** why it can't be used yet, e.g. "Can start from 10:30 AM" */
  reason: string | null;
}

type ActionAppt = Pick<AppointmentDTO, 'status' | 'stylistId' | 'startAt' | 'timezone'>;

/**
 * Every button for a booking, in order, with whether it can be used now. Same rules as the API:
 * - accept / reject / cancel / reschedule: owner only.
 * - start: owner or the booking's own stylist, from 30 minutes before the start time.
 *   Before that it is shown greyed out with "Can start from …" when the booking is today, and hidden otherwise.
 * - complete: when in progress, or when confirmed and the start window has opened.
 * - no-show: once the start time has passed.
 * Ended bookings get no buttons.
 */
export function appointmentActions(appt: ActionAppt, viewer: Viewer, now: Date = new Date()): ActionState[] {
  const owner = isOwnerRole(viewer.role);
  const own = viewer.role === 'staff' && viewer.staffId !== null && viewer.staffId === appt.stylistId;
  const canWork = owner || own;
  const tz = appt.timezone;
  const startMs = new Date(appt.startAt).getTime();
  const opensAt = startMs - START_WINDOW_MIN * 60_000;
  const windowOpen = now.getTime() >= opensAt;
  const startPassed = now.getTime() >= startMs;
  const isToday = utcToZoned(appt.startAt, tz).date === todayIn(tz, now);
  const on = (action: AppointmentAction): ActionState => ({ action, enabled: true, reason: null });

  const out: ActionState[] = [];
  switch (appt.status) {
    case 'pending':
      if (owner) out.push(on('accept'), on('reject'), on('reschedule'));
      break;
    case 'confirmed':
      if (canWork && windowOpen) out.push(on('start'), on('complete'));
      else if (canWork && isToday) {
        out.push({ action: 'start', enabled: false, reason: `Can start from ${formatTime12(new Date(opensAt), tz)}` });
      }
      if (canWork && startPassed) out.push(on('no_show'));
      if (owner) out.push(on('reschedule'), on('cancel'));
      break;
    case 'in_progress':
      if (canWork) out.push(on('complete'));
      if (owner) out.push(on('cancel'));
      break;
    default:
      break;
  }
  return out;
}

/** Only the actions that can be used right now. */
export function allowedActions(appt: ActionAppt, viewer: Viewer, now: Date = new Date()): AppointmentAction[] {
  return appointmentActions(appt, viewer, now)
    .filter((a) => a.enabled)
    .map((a) => a.action);
}

// ------------------------------------------------------------------ small text helpers

/** "Haircut + Beard trim" */
export function serviceNames(appt: Pick<AppointmentDTO, 'items'>): string {
  return appt.items.map((i) => i.name).join(' + ') || 'Booking';
}

/** "Good morning" before 12, "Good afternoon" before 5 PM, else "Good evening" (salon time). */
export function greetingFor(now: Date, tz: string): string {
  const mins = utcToZoned(now, tz).minutes;
  if (mins < 12 * 60) return 'Good morning';
  if (mins < 17 * 60) return 'Good afternoon';
  return 'Good evening';
}

/** "Priya Shah" → "Priya" */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** Where a booking came from, in plain words. */
export function sourceLabel(source: AppointmentDTO['source']): string {
  switch (source) {
    case 'online':
      return 'Online booking';
    case 'walkin':
      return 'Walk-in';
    case 'owner':
      return 'Added by the salon';
    default:
      return String(source);
  }
}

/** "4 visits · last on Sat, 19 Dec" (date in the salon's timezone) */
export function visitsLine(c: Pick<SalonCustomerDTO, 'visits' | 'lastVisitAt'>, tz: string): string {
  const visits = `${c.visits} visit${c.visits === 1 ? '' : 's'}`;
  if (!c.lastVisitAt) return `${visits} · no visit yet`;
  return `${visits} · last on ${formatDateShort(utcToZoned(c.lastVisitAt, tz).date)}`;
}
