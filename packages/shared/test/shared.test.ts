import { describe, expect, it } from 'vitest';
import {
  addDaysToDate, blocksNeeded, ceilToSlot, formatDateShort, formatINR, formatTime12, idList, indianPhone,
  normalizeIndianPhone, todayIn, utcToZoned, weekdayOf, zonedToUtc,
} from '../src';

const IST = 'Asia/Kolkata';

describe('time', () => {
  it('converts IST wall time to UTC and back', () => {
    const utc = zonedToUtc('2026-12-19', '11:45', IST);
    expect(utc.toISOString()).toBe('2026-12-19T06:15:00.000Z');
    expect(utcToZoned(utc, IST)).toEqual({ date: '2026-12-19', time: '11:45', minutes: 705 });
  });
  it('handles a time just after IST midnight (previous UTC day)', () => {
    const utc = zonedToUtc('2026-12-20', '00:15', IST);
    expect(utc.toISOString()).toBe('2026-12-19T18:45:00.000Z');
    expect(todayIn(IST, utc)).toBe('2026-12-20');
  });
  it('knows 19 Dec 2026 is a Saturday', () => {
    expect(weekdayOf('2026-12-19')).toBe(6);
    expect(formatDateShort('2026-12-19')).toBe('Sat, 19 Dec');
  });
  it('adds days across month/year ends', () => {
    expect(addDaysToDate('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('rounds up to 15-minute boundaries that line up in IST and UTC', () => {
    expect(ceilToSlot(new Date('2026-12-19T06:01:00Z')).toISOString()).toBe('2026-12-19T06:15:00.000Z');
    expect(ceilToSlot(new Date('2026-12-19T06:15:00Z')).toISOString()).toBe('2026-12-19T06:15:00.000Z');
  });
  it('needs 5 blocks for 65 minutes, 2 for 20, 4 for 50', () => {
    expect(blocksNeeded(65)).toBe(5);
    expect(blocksNeeded(20)).toBe(2);
    expect(blocksNeeded(50)).toBe(4);
    expect(blocksNeeded(60, 10)).toBe(5);
  });
  it('formats 12-hour IST', () => {
    expect(formatTime12('2026-12-19T06:15:00.000Z', IST)).toBe('11:45 AM');
  });
});

describe('money', () => {
  it('formats rupees with Indian grouping', () => {
    expect(formatINR(845000)).toBe('₹8,450');
    expect(formatINR(59800)).toBe('₹598');
    expect(formatINR(12345678)).toBe('₹1,23,456.78');
  });
});

describe('phone', () => {
  it('normalises Indian mobiles', () => {
    expect(normalizeIndianPhone('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91 98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('5876543210')).toBeNull();
    expect(normalizeIndianPhone('12345')).toBeNull();
  });
  it('zod phone schema rejects bad numbers', () => {
    expect(indianPhone.safeParse('123').success).toBe(false);
    expect(indianPhone.parse('9876543210')).toBe('+919876543210');
  });
  it('parses comma-separated id lists', () => {
    const a = 'a'.repeat(24), b = 'b'.repeat(24);
    expect(idList.parse(`${a},${b}`)).toEqual([a, b]);
    expect(idList.safeParse('').success).toBe(false);
  });
});
