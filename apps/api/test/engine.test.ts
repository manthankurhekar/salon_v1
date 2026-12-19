import { zonedToUtc } from '@salonos/shared';
import { describe, expect, it } from 'vitest';
import { blockStartsFor, computeDay, nextGap, type EngineSalon, type EngineStylist } from '../src/modules/scheduling/engine';

const TZ = 'Asia/Kolkata';
const t = (date: string, time: string) => zonedToUtc(date, time, TZ);
const ms = (date: string, time: string) => t(date, time).getTime();
const hhmm = (epoch: number) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(epoch));

const DAY = '2026-12-20'; // Sunday
const allWeek = [0, 1, 2, 3, 4, 5, 6];
const salon = (over: Partial<EngineSalon> = {}): EngineSalon => ({
  timezone: TZ,
  openingHours: allWeek.map((day) => ({ day, open: '10:00', close: '21:00', closed: false })),
  holidays: [],
  settings: { bufferAfterMin: 0, maxAdvanceDays: 30 },
  ...over,
});
const stylist = (id: string, over: Partial<EngineStylist> = {}): EngineStylist => ({
  id,
  serviceIds: ['haircut', 'beard'],
  workingHours: allWeek.map((day) => ({ day, start: '10:00', end: '21:00', off: false })),
  breaks: [],
  timeOff: [],
  ...over,
});
const occupy = (date: string, from: string, blocks: number) => new Set(blockStartsFor(t(date, from), blocks).map((d) => d.getTime()));

function run(over: Partial<Parameters<typeof computeDay>[0]> = {}) {
  return computeDay({
    date: DAY,
    now: t('2026-12-19', '12:00'),
    salon: salon(),
    stylists: [stylist('rohan')],
    occupied: new Map(),
    serviceIds: ['haircut', 'beard'],
    totalDurationMin: 65,
    leadTimeMin: 30,
    ...over,
  });
}

describe('computeDay', () => {
  it('needs 5 blocks for a 65-minute booking; the last start is 19:45 so it ends by 21:00', () => {
    const r = run();
    expect(r.need).toBe(5);
    const starts = r.stylists[0]!.starts.map(hhmm);
    expect(starts[0]).toBe('10:00');
    expect(starts.at(-1)).toBe('19:45');
    expect(starts).toHaveLength(40);
  });

  it('returns no times on a salon holiday or a closed weekday', () => {
    expect(run({ salon: salon({ holidays: [{ date: DAY }] }) }).closedReason).toBe('holiday');
    const closedSunday = salon({ openingHours: allWeek.map((day) => ({ day, open: '10:00', close: '21:00', closed: day === 0 })) });
    const r = run({ salon: closedSunday });
    expect(r.closedReason).toBe('closed');
    expect(r.stylists[0]!.starts).toEqual([]);
  });

  it('skips a stylist on their weekly off or on leave', () => {
    const off = stylist('rohan', { workingHours: allWeek.map((day) => ({ day, start: '10:00', end: '21:00', off: day === 0 })) });
    expect(run({ stylists: [off] }).stylists[0]!.working).toBe(false);
    const leave = stylist('rohan', { timeOff: [{ from: '2026-12-19', to: '2026-12-21' }] });
    expect(run({ stylists: [leave] }).stylists[0]!.working).toBe(false);
  });

  it('keeps a whole booking clear of a break', () => {
    const r = run({ stylists: [stylist('rohan', { breaks: [{ days: [0], start: '14:00', end: '14:30', label: 'Lunch' }] })] });
    const starts = r.stylists[0]!.starts.map(hhmm);
    expect(starts).toContain('12:45'); // 12:45 + 75 min = 14:00 exactly
    for (const bad of ['13:00', '13:30', '14:00', '14:15']) expect(starts).not.toContain(bad);
    expect(starts).toContain('14:30');
    expect(r.stylists[0]!.breaks[0]!.label).toBe('Lunch');
  });

  it('uses salon hours ∩ stylist hours', () => {
    const part = stylist('rohan', { workingHours: allWeek.map((day) => ({ day, start: '12:00', end: '18:00', off: false })) });
    const starts = run({ stylists: [part] }).stylists[0]!.starts.map(hhmm);
    expect(starts[0]).toBe('12:00');
    expect(starts.at(-1)).toBe('16:45');
  });

  it('never offers a start that overlaps an existing booking (incl. its rounded-up blocks)', () => {
    // Aarav 11:00, 65 min → holds 11:00–12:15
    const r = run({ occupied: new Map([['rohan', occupy(DAY, '11:00', 5)]]) });
    const starts = r.stylists[0]!.starts.map(hhmm);
    expect(starts).not.toContain('10:00'); // would need 10:00–11:15
    expect(starts).not.toContain('12:00');
    expect(starts[0]).toBe('12:15');
  });

  it('respects lead time today (now 11:40 + 30 min → first start 12:15)', () => {
    const r = run({ now: t(DAY, '11:40') });
    expect(hhmm(r.earliest.getTime())).toBe('12:15');
    expect(hhmm(r.stylists[0]!.starts[0]!)).toBe('12:15');
  });

  it('refuses past days and days beyond maxAdvanceDays for online bookings', () => {
    expect(run({ date: '2026-12-18', enforceAdvanceWindow: true }).closedReason).toBe('out_of_range');
    expect(run({ date: '2027-01-19', enforceAdvanceWindow: true }).closedReason).toBe('out_of_range');
    expect(run({ date: '2027-01-18', enforceAdvanceWindow: true }).closedReason).toBe(null);
  });

  it('only counts stylists who can do every selected service', () => {
    const r = run({ serviceIds: ['haircut', 'facial'], stylists: [stylist('rohan'), stylist('meera', { serviceIds: ['haircut', 'facial'] })] });
    expect(r.stylists[0]!.eligible).toBe(false);
    expect(r.stylists[0]!.starts).toEqual([]);
    expect(r.stylists[1]!.eligible).toBe(true);
    expect(r.stylists[1]!.starts.length).toBeGreaterThan(0);
  });

  it('adds the buffer before rounding (60 min + 10 min buffer = 5 blocks)', () => {
    const r = run({ salon: salon({ settings: { bufferAfterMin: 10, maxAdvanceDays: 30 } }), totalDurationMin: 60 });
    expect(r.need).toBe(5);
  });

  it('finds the next free gap for walk-ins', () => {
    const occ = new Set([...occupy(DAY, '10:00', 4), ...occupy(DAY, '12:00', 4)]);
    const r = run({ occupied: new Map([['rohan', occ]]), now: t(DAY, '10:50'), leadTimeMin: 0 });
    const gap = nextGap(r.stylists[0]!, r.earliest);
    expect(hhmm(gap!.start.getTime())).toBe('11:00');
    expect(gap!.minutes).toBe(60); // 11:00–12:00, too short for 65 min
    expect(hhmm(r.stylists[0]!.starts[0]!)).toBe('13:00');
  });

  it('owner override ignores hours and breaks but never occupancy', () => {
    const r = run({
      ignoreRules: true,
      totalDurationMin: 30,
      stylists: [stylist('rohan', { breaks: [{ days: [0], start: '14:00', end: '14:30', label: 'Lunch' }] })],
      occupied: new Map([['rohan', occupy(DAY, '22:00', 2)]]),
    });
    const starts = r.stylists[0]!.starts.map(hhmm);
    expect(starts).toContain('14:00');
    expect(starts).toContain('08:00');
    expect(starts).not.toContain('22:00');
    expect(starts).not.toContain('21:45');
  });
});
