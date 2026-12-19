import type { OpeningHoursDay } from '@salonos/shared';
import { describe, expect, it } from 'vitest';
import {
  daysLabel,
  fromOpeningHours,
  fullWeek,
  hasOpenDay,
  timeOptions,
  toOpeningHours,
  toWorkingHours,
  validateBreaks,
  validateWeek,
  weekSummary,
  type DayRow,
} from './hours';

const week = (patch: Partial<Record<number, Partial<DayRow>>> = {}): DayRow[] =>
  fullWeek([]).map((r) => ({ ...r, ...patch[r.day] }));

describe('hours editor validation', () => {
  it('accepts a normal week', () => {
    expect(validateWeek(week())).toEqual({});
  });

  it('needs closing time after opening time', () => {
    const errors = validateWeek(week({ 3: { start: '18:00', end: '10:00' }, 5: { start: '10:00', end: '10:00' } }));
    expect(errors).toEqual({ 3: 'Closing time must be after opening time', 5: 'Closing time must be after opening time' });
  });

  it('says "End time" for a stylist', () => {
    expect(validateWeek(week({ 1: { start: '12:00', end: '11:00' } }), 'end')[1]).toBe('End time must be after start time');
  });

  it('skips closed days, even with bad times', () => {
    expect(validateWeek(week({ 0: { off: true, start: '18:00', end: '10:00' } }))).toEqual({});
  });

  it('only allows quarter-hour times', () => {
    expect(validateWeek(week({ 2: { start: '10:10' } }))[2]).toMatch(/quarter hour/);
  });

  it('knows when every day is closed', () => {
    expect(hasOpenDay(week())).toBe(true);
    expect(hasOpenDay(fullWeek([], { start: '10:00', end: '21:00', off: true }))).toBe(false);
  });
});

describe('breaks validation', () => {
  it('needs end after start and at least one day', () => {
    expect(
      validateBreaks([
        { days: [1], start: '14:00', end: '14:30', label: 'Lunch' },
        { days: [1], start: '15:00', end: '14:30', label: 'Tea' },
        { days: [], start: '16:00', end: '16:15', label: 'Call' },
      ]),
    ).toEqual({ 1: 'Break end must be after start', 2: 'Pick at least one day' });
  });
});

describe('converting between API shapes', () => {
  it('fills missing days and keeps Sunday→Saturday order', () => {
    const rows = fromOpeningHours([{ day: 3, open: '09:00', close: '18:00', closed: false }]);
    expect(rows.map((r) => r.day)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(rows[3]).toEqual({ day: 3, start: '09:00', end: '18:00', off: false });
    expect(rows[0]).toEqual({ day: 0, start: '10:00', end: '21:00', off: false });
  });

  it('round-trips opening hours and builds working hours with the right keys', () => {
    const hours: OpeningHoursDay[] = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: '10:00', close: '20:30', closed: day === 0 }));
    expect(toOpeningHours(fromOpeningHours(hours))).toEqual(hours);
    expect(toWorkingHours(fromOpeningHours(hours))[0]).toEqual({ day: 0, start: '10:00', end: '20:30', off: true });
  });

  it('lists times on the 15-minute grid', () => {
    expect(timeOptions('09:00', '10:00')).toEqual(['09:00', '09:15', '09:30', '09:45', '10:00']);
    expect(timeOptions()).toHaveLength(96);
  });
});

describe('summaries', () => {
  it('groups neighbouring days Monday first', () => {
    expect(daysLabel([1, 2, 3, 4, 5, 6])).toBe('Mon–Sat');
    expect(daysLabel([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
    expect(daysLabel([1, 3])).toBe('Mon, Wed');
    expect(daysLabel([6, 0])).toBe('Sat, Sun');
  });

  it('summarises a week', () => {
    expect(weekSummary(week({ 0: { off: true } }), 'closed')).toBe('Mon–Sat 10:00 AM – 9:00 PM · Sun closed');
  });
});
