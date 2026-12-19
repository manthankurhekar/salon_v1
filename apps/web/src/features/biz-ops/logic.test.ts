import type { AppointmentDTO, CalendarStylistDTO, WalkinOptionDTO } from '@salonos/shared';
import { describe, expect, it } from 'vitest';
import {
  PX_PER_MIN,
  allowedActions,
  appointmentActions,
  blockGeometry,
  bookingSummary,
  describeFit,
  freeStartTimes,
  greetingFor,
  holdMinutes,
  hourLabel,
  hourMarks,
  minuteFromOffset,
  minuteOnDate,
  needsOverride,
  outsideRanges,
  pickStylist,
  timelineRange,
  visitsLine,
  type Viewer,
} from './logic';

const TZ = 'Asia/Kolkata';
const DATE = '2026-12-19';
/** IST "HH:mm" on DATE → UTC ISO (IST = UTC + 5:30) */
const at = (hhmm: string, date = DATE) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const [y, mo, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, h, m) - 330 * 60_000).toISOString();
};

function appt(over: Partial<AppointmentDTO> = {}): AppointmentDTO {
  return {
    id: 'a1',
    salonId: 's1',
    salonName: 'Luxe',
    salonSlug: 'luxe',
    timezone: TZ,
    stylistId: 'rohan',
    stylistName: 'Rohan',
    source: 'online',
    status: 'confirmed',
    anyStylistRequested: false,
    overrideRules: false,
    customer: { name: 'Aarav K.', phone: null, salonCustomerId: null, userId: null },
    items: [{ serviceId: 'x', name: 'Haircut', durationMin: 45, pricePaise: 39900 }],
    startAt: at('11:00'),
    endAt: at('11:45'),
    blockEndAt: at('11:45'),
    totalDurationMin: 45,
    subtotalPaise: 39900,
    discountPaise: 0,
    totalPaise: 39900,
    couponCode: null,
    notes: null,
    pendingExpiresAt: null,
    paymentStatus: 'unpaid',
    invoiceId: null,
    canCustomerChange: true,
    changeDeadline: at('09:00'),
    reviewed: false,
    cancellation: null,
    history: [],
    createdAt: at('08:00'),
    ...over,
  };
}

function stylist(over: Partial<CalendarStylistDTO> = {}): CalendarStylistDTO {
  return {
    stylistId: 'rohan',
    name: 'Rohan',
    initials: 'R',
    working: true,
    windows: [{ start: at('10:00'), end: at('21:00') }],
    breaks: [{ start: at('14:00'), end: at('14:30'), label: 'Lunch' }],
    appointments: [],
    ...over,
  };
}

// ------------------------------------------------------------------ timeline

describe('timeline maths', () => {
  it('turns an instant into minutes after the salon’s midnight (IST, not the browser zone)', () => {
    expect(minuteOnDate(at('10:00'), DATE, TZ)).toBe(600);
    expect(minuteOnDate(at('13:45'), DATE, TZ)).toBe(825);
  });

  it('shows whole hours from opening to closing', () => {
    const range = timelineRange({ date: DATE, timezone: TZ, dayStart: at('10:00'), dayEnd: at('21:00'), stylists: [stylist()] });
    expect(range).toEqual({ startMin: 600, endMin: 1260 });
  });

  it('widens the range to a booking outside opening hours', () => {
    const late = appt({ startAt: at('21:15'), blockEndAt: at('22:00') });
    const range = timelineRange({
      date: DATE,
      timezone: TZ,
      dayStart: at('10:00'),
      dayEnd: at('21:00'),
      stylists: [stylist({ appointments: [late] })],
    });
    expect(range).toEqual({ startMin: 600, endMin: 1320 });
  });

  it('falls back to 10 AM – 9 PM when the day has no hours and no bookings', () => {
    expect(timelineRange({ date: DATE, timezone: TZ, dayStart: null, dayEnd: null, stylists: [] })).toEqual({
      startMin: 600,
      endMin: 1260,
    });
  });

  it('places a block by its start and held end (80 px per hour)', () => {
    const range = { startMin: 600, endMin: 1260 };
    // 11:00 → 1 hour below the top; 11:00–12:15 (65 min rounded up to 75) → 100 px tall
    expect(blockGeometry(at('11:00'), at('12:15'), DATE, TZ, range)).toEqual({ top: 80, height: 100 });
    expect(PX_PER_MIN * 15).toBe(20);
  });

  it('clips a block that starts before the visible range', () => {
    const range = { startMin: 600, endMin: 1260 };
    expect(blockGeometry(at('09:30'), at('10:30'), DATE, TZ, range)).toEqual({ top: 0, height: 40 });
  });

  it('lists hour marks and labels them in 12-hour time', () => {
    expect(hourMarks({ startMin: 600, endMin: 780 })).toEqual([600, 660, 720, 780]);
    expect([600, 720, 780, 0].map(hourLabel)).toEqual(['10 AM', '12 PM', '1 PM', '12 AM']);
  });

  it('turns a tap into the 15-minute slot under the finger', () => {
    const range = { startMin: 600, endMin: 1260 };
    expect(minuteFromOffset(0, range)).toBe(600);
    expect(minuteFromOffset(19, range)).toBe(600); // still inside 10:00–10:15
    expect(minuteFromOffset(20, range)).toBe(615);
    expect(minuteFromOffset(7 * 80 + 10, range)).toBe(1020); // 5:00 PM
    expect(minuteFromOffset(99_999, range)).toBe(1245); // last slot, never past closing
  });

  it('shades time outside the working windows', () => {
    expect(outsideRanges([{ startMin: 660, endMin: 1200 }], { startMin: 600, endMin: 1260 })).toEqual([
      { startMin: 600, endMin: 660 },
      { startMin: 1200, endMin: 1260 },
    ]);
    expect(outsideRanges([], { startMin: 600, endMin: 660 })).toEqual([{ startMin: 600, endMin: 660 }]);
  });

  it('knows when a tapped slot needs "Ignore working hours"', () => {
    const s = stylist();
    expect(needsOverride(s, DATE, TZ, 11 * 60)).toBe(false);
    expect(needsOverride(s, DATE, TZ, 14 * 60 + 15)).toBe(true); // lunch
    expect(needsOverride(s, DATE, TZ, 21 * 60)).toBe(true); // after closing
  });
});

// ------------------------------------------------------------------ free times

describe('freeStartTimes', () => {
  const morning = new Date(at('09:00'));
  const times = (ms: number[]) => ms.map((t) => new Date(t).toISOString());

  it('skips breaks and other bookings, and needs the whole hold to fit', () => {
    const s = stylist({
      windows: [{ start: at('10:00'), end: at('15:00') }],
      appointments: [appt({ startAt: at('11:00'), blockEndAt: at('12:15') })],
    });
    const starts = times(freeStartTimes({ date: DATE, tz: TZ, stylist: s, holdMin: 60, now: morning }));
    expect(starts).toContain(at('10:00'));
    expect(starts).not.toContain(at('10:15')); // would run into the 11:00 booking
    expect(starts).toContain(at('12:15'));
    expect(starts).toContain(at('13:00'));
    expect(starts).not.toContain(at('13:15')); // runs into lunch at 2 PM
    expect(starts).not.toContain(at('14:00'));
    expect(starts).toEqual([at('10:00'), at('12:15'), at('12:30'), at('12:45'), at('13:00')]);
  });

  it('does not count the booking being moved as busy', () => {
    const own = appt({ id: 'me', startAt: at('11:00'), blockEndAt: at('11:45') });
    const s = stylist({ appointments: [own] });
    const starts = freeStartTimes({ date: DATE, tz: TZ, stylist: s, holdMin: 45, now: morning, excludeAppointmentId: 'me' });
    expect(times(starts)).toContain(at('11:15'));
  });

  it('ignores ended bookings (their future time was freed)', () => {
    const done = appt({ status: 'completed', startAt: at('11:00'), blockEndAt: at('12:00') });
    const starts = freeStartTimes({ date: DATE, tz: TZ, stylist: stylist({ appointments: [done] }), holdMin: 30, now: morning });
    expect(times(starts)).toContain(at('11:00'));
  });

  it('never offers a time that has already passed', () => {
    const starts = freeStartTimes({ date: DATE, tz: TZ, stylist: stylist(), holdMin: 30, now: new Date(at('19:07')) });
    expect(times(starts)[0]).toBe(at('19:15'));
  });

  it('"Ignore working hours" opens the given range and breaks, but never another booking', () => {
    const s = stylist({ appointments: [appt({ startAt: at('21:00'), blockEndAt: at('21:30') })] });
    const starts = times(
      freeStartTimes({
        date: DATE,
        tz: TZ,
        stylist: s,
        holdMin: 30,
        now: morning,
        overrideRules: true,
        overrideRange: { startMin: 9 * 60, endMin: 22 * 60 },
      }),
    );
    expect(starts).toContain(at('09:00'));
    expect(starts).toContain(at('14:00')); // over lunch is allowed
    expect(starts).not.toContain(at('20:45')); // would overlap the 9 PM booking
    expect(starts).toContain(at('21:30'));
    expect(starts).not.toContain(at('21:45')); // would end after the range
  });

  it('rounds the hold up to whole 15-minute blocks, buffer included', () => {
    expect(holdMinutes(65)).toBe(75);
    expect(holdMinutes(45, 10)).toBe(60);
    expect(holdMinutes(60)).toBe(60);
  });
});

// ------------------------------------------------------------------ walk-in cards

describe('walk-in "who fits" cards', () => {
  const ctx = { totalDurationMin: 65, earliest: at('11:45'), tz: TZ };
  const option = (over: Partial<WalkinOptionDTO>): WalkinOptionDTO => ({
    stylistId: 'x',
    name: 'Imran',
    initials: 'I',
    state: 'fits',
    freeFrom: at('11:45'),
    gapMin: 120,
    fitsAt: at('11:45'),
    missingServiceNames: [],
    ...over,
  });

  it('fits now → green "Free now"', () => {
    expect(describeFit(option({}), ctx)).toEqual({
      tag: 'Free now · fits 65 min',
      tone: 'fits',
      note: null,
      selectable: true,
      startAt: at('11:45'),
    });
  });

  it('fits later → "Free from 12:30 PM"', () => {
    const v = describeFit(option({ freeFrom: at('12:30'), fitsAt: at('12:30') }), ctx);
    expect(v.tag).toBe('Free from 12:30 PM · fits 65 min');
    expect(v.startAt).toBe(at('12:30'));
  });

  it('short gap → amber "only X min free" and can still be booked at "Fits at"', () => {
    const v = describeFit(option({ state: 'short', freeFrom: at('12:00'), gapMin: 60, fitsAt: at('14:00') }), ctx);
    expect(v).toEqual({
      tag: 'Free at 12:00 PM · only 60 min free',
      tone: 'short',
      note: 'Fits at 2:00 PM',
      selectable: true,
      startAt: at('14:00'),
    });
  });

  it('short gap with nothing longer later → cannot be picked', () => {
    const v = describeFit(option({ state: 'short', freeFrom: at('11:45'), gapMin: 30, fitsAt: null }), ctx);
    expect(v.tag).toBe('Free now · only 30 min free');
    expect(v.selectable).toBe(false);
  });

  it('full, off and ineligible are grey with the reason written', () => {
    expect(describeFit(option({ state: 'full', freeFrom: null, gapMin: null, fitsAt: null }), ctx)).toMatchObject({
      tag: 'Fully booked today',
      tone: 'none',
      selectable: false,
    });
    expect(describeFit(option({ state: 'off', freeFrom: null, fitsAt: null }), ctx).tag).toBe('Not working today');
    expect(
      describeFit(option({ state: 'ineligible', freeFrom: null, fitsAt: null, missingServiceNames: ['Facial', 'Hair spa'] }), ctx).tag,
    ).toBe("Doesn't do Facial, Hair spa");
  });

  it('selects the first stylist who can be picked, and keeps the owner’s choice while it is still valid', () => {
    const opts = [
      option({ stylistId: 'meera', state: 'ineligible', fitsAt: null, freeFrom: null }),
      option({ stylistId: 'imran' }),
      option({ stylistId: 'rohan', state: 'short', gapMin: 30, fitsAt: at('15:00') }),
    ];
    expect(pickStylist(opts, null, ctx)).toBe('imran');
    expect(pickStylist(opts, 'rohan', ctx)).toBe('rohan');
    expect(pickStylist(opts, 'meera', ctx)).toBe('imran');
    expect(pickStylist([opts[0]!], null, ctx)).toBeNull();
  });

  it('bottom bar: duration and the real end time (not the rounded-up hold)', () => {
    expect(bookingSummary(at('11:45'), 65, TZ)).toBe('65 min · 11:45 AM – 12:50 PM');
    expect(bookingSummary(null, 65, TZ)).toBe('65 min');
    expect(bookingSummary(null, 0, TZ)).toBe('Pick a service');
  });
});

// ------------------------------------------------------------------ who may do what

describe('appointment actions by role, status and time', () => {
  const owner: Viewer = { role: 'owner', staffId: null };
  const rohan: Viewer = { role: 'staff', staffId: 'rohan' };
  const meera: Viewer = { role: 'staff', staffId: 'meera' };
  const tenThirty = new Date(at('10:30')); // booking starts 11:00
  const tenTwentyNine = new Date(at('10:29'));
  const elevenOhFive = new Date(at('11:05'));

  it('pending: only the owner can accept, reject or move it', () => {
    const a = appt({ status: 'pending' });
    expect(allowedActions(a, owner, tenThirty)).toEqual(['accept', 'reject', 'reschedule']);
    expect(allowedActions(a, rohan, tenThirty)).toEqual([]);
  });

  it('start and complete open 30 minutes before the start time', () => {
    expect(allowedActions(appt(), owner, tenTwentyNine)).toEqual(['reschedule', 'cancel']);
    expect(allowedActions(appt(), owner, tenThirty)).toEqual(['start', 'complete', 'reschedule', 'cancel']);
  });

  it('before the window, today’s booking shows a greyed Start with the time it opens', () => {
    const start = appointmentActions(appt(), owner, new Date(at('09:00'))).find((s) => s.action === 'start');
    expect(start).toEqual({ action: 'start', enabled: false, reason: 'Can start from 10:30 AM' });
  });

  it('a booking on a later day has no Start button at all', () => {
    const tomorrow = appt({ startAt: at('11:00', '2026-12-20') });
    expect(appointmentActions(tomorrow, owner, tenThirty).map((s) => s.action)).toEqual(['reschedule', 'cancel']);
  });

  it('no-show only once the start time has passed', () => {
    expect(allowedActions(appt(), owner, tenThirty)).not.toContain('no_show');
    expect(allowedActions(appt(), owner, elevenOhFive)).toEqual(['start', 'complete', 'no_show', 'reschedule', 'cancel']);
  });

  it('staff: start / complete / no-show on their own bookings, never reschedule or cancel', () => {
    expect(allowedActions(appt(), rohan, elevenOhFive)).toEqual(['start', 'complete', 'no_show']);
    expect(allowedActions(appt({ status: 'in_progress' }), rohan, elevenOhFive)).toEqual(['complete']);
  });

  it('staff get nothing on another stylist’s booking', () => {
    expect(appointmentActions(appt(), meera, elevenOhFive)).toEqual([]);
    expect(appointmentActions(appt({ status: 'in_progress' }), meera, elevenOhFive)).toEqual([]);
  });

  it('in progress: complete any time; owner can still cancel', () => {
    expect(allowedActions(appt({ status: 'in_progress' }), owner, tenTwentyNine)).toEqual(['complete', 'cancel']);
  });

  it.each(['completed', 'cancelled', 'rejected', 'expired', 'no_show'] as const)('%s: no buttons', (status) => {
    expect(appointmentActions(appt({ status }), owner, elevenOhFive)).toEqual([]);
  });
});

// ------------------------------------------------------------------ small text

describe('text helpers', () => {
  it('greets by the salon’s time of day', () => {
    expect(greetingFor(new Date(at('09:00')), TZ)).toBe('Good morning');
    expect(greetingFor(new Date(at('13:00')), TZ)).toBe('Good afternoon');
    expect(greetingFor(new Date(at('19:00')), TZ)).toBe('Good evening');
  });

  it('describes visits', () => {
    expect(visitsLine({ visits: 4, lastVisitAt: at('12:00') }, TZ)).toBe('4 visits · last on Sat, 19 Dec');
    expect(visitsLine({ visits: 1, lastVisitAt: at('00:10') }, TZ)).toBe('1 visit · last on Sat, 19 Dec');
    expect(visitsLine({ visits: 0, lastVisitAt: null }, TZ)).toBe('0 visits · no visit yet');
  });
});
