import type { ServiceDTO, SlotDTO, StylistPublicDTO } from '@salonos/shared';
import { describe, expect, it } from 'vitest';
import {
  bookUrl,
  formatTimeRange,
  IdempotencyKeeper,
  isUnclearFailure,
  parseIdList,
  stylistsForServices,
  summarizeServices,
  withOwnBooking,
} from './booking';

const svc = (id: string, name: string, durationMin: number, pricePaise: number): ServiceDTO => ({
  id,
  salonId: 's1',
  name,
  category: 'Haircut',
  durationMin,
  pricePaise,
  gender: 'unisex',
  description: null,
  active: true,
  sortOrder: 0,
});

const HAIRCUT = svc('cut', 'Haircut', 45, 39900);
const BEARD = svc('beard', 'Beard trim', 20, 19900);
const FACIAL = svc('facial', 'Facial', 50, 79900);
const MENU = [HAIRCUT, BEARD, FACIAL];

const stylist = (id: string, name: string, serviceIds: string[]): StylistPublicDTO => ({
  id,
  name,
  initials: name[0]!,
  title: null,
  serviceIds,
});

describe('stylistsForServices', () => {
  const rohan = stylist('r', 'Rohan', ['cut', 'beard']);
  const meera = stylist('m', 'Meera', ['cut', 'facial']);
  const imran = stylist('i', 'Imran', ['cut', 'beard', 'facial']);
  const all = [rohan, meera, imran];

  it('keeps only stylists who can do EVERY chosen service', () => {
    expect(stylistsForServices(all, ['cut', 'beard']).map((s) => s.name)).toEqual(['Rohan', 'Imran']);
    expect(stylistsForServices(all, ['facial', 'beard']).map((s) => s.name)).toEqual(['Imran']);
  });

  it('a stylist who does only some of the services is left out', () => {
    expect(stylistsForServices([rohan, meera], ['cut', 'beard', 'facial'])).toEqual([]);
  });

  it('with no services chosen yet, everyone is shown', () => {
    expect(stylistsForServices(all, [])).toHaveLength(3);
  });
});

describe('summarizeServices', () => {
  it('adds up time and price, in menu order, and skips unknown ids', () => {
    const s = summarizeServices(MENU, ['beard', 'cut', 'gone']);
    expect(s.title).toBe('Haircut + Beard trim');
    expect(s.totalDurationMin).toBe(65);
    expect(s.subtotalPaise).toBe(59800);
  });

  it('is empty for no choice', () => {
    expect(summarizeServices(MENU, [])).toMatchObject({ title: '', totalDurationMin: 0, subtotalPaise: 0 });
  });
});

describe('formatTimeRange (booking summary end time)', () => {
  it('shows the REAL end (65 min), not the rounded 75-minute hold, in IST', () => {
    // 11:45 IST = 06:15 UTC; 65 min later = 12:50 IST
    expect(formatTimeRange('2026-12-20T06:15:00.000Z', 65, 'Asia/Kolkata')).toBe('11:45 AM – 12:50 PM');
  });

  it('crosses noon and keeps the salon timezone whatever the browser timezone is', () => {
    expect(formatTimeRange('2026-12-20T06:00:00.000Z', 45, 'Asia/Kolkata')).toBe('11:30 AM – 12:15 PM');
  });
});

describe('parseIdList / bookUrl', () => {
  it('parses a comma list, drops blanks and repeats', () => {
    expect(parseIdList('a, b,,a ,c')).toEqual(['a', 'b', 'c']);
    expect(parseIdList(null)).toEqual([]);
  });

  it('builds the booking link with services and stylist', () => {
    expect(bookUrl('luxe-co', { serviceIds: ['a', 'b'], stylistId: 'r1' })).toBe('/book/luxe-co?services=a%2Cb&stylist=r1');
    expect(bookUrl('luxe-co')).toBe('/book/luxe-co');
  });
});

describe('IdempotencyKeeper (one key per confirm attempt)', () => {
  const makeKeeper = () => {
    let n = 0;
    return new IdempotencyKeeper(() => `key-${++n}`);
  };
  const details = { salonId: 's', serviceIds: ['a'], stylistId: 'any', startAt: '2026-12-20T06:15:00.000Z' };

  it('reuses the key when the same booking is retried after a network error', () => {
    const k = makeKeeper();
    const first = k.keyFor(details);
    // network error → isUnclearFailure → no reset
    expect(isUnclearFailure(0)).toBe(true);
    expect(k.keyFor({ ...details })).toBe(first);
  });

  it('uses a new key after a clear answer (reset) or when the details change', () => {
    const k = makeKeeper();
    const first = k.keyFor(details);
    expect(isUnclearFailure(409)).toBe(false);
    k.reset();
    const second = k.keyFor(details);
    expect(second).not.toBe(first);
    expect(k.keyFor({ ...details, startAt: '2026-12-20T06:30:00.000Z' })).not.toBe(second);
  });

  it('treats 5xx as unclear (the booking may have been saved)', () => {
    expect(isUnclearFailure(503)).toBe(true);
    expect(isUnclearFailure(400)).toBe(false);
  });
});

describe('withOwnBooking (reschedule grid)', () => {
  // Rohan's day, 15-min slots from 12:00 IST (06:30 UTC). Booking needs 2 blocks (30 min).
  const at = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number) as [number, number];
    const utcMin = h * 60 + m - 330;
    return `2026-12-20T${String(Math.floor(utcMin / 60)).padStart(2, '0')}:${String(utcMin % 60).padStart(2, '0')}:00.000Z`;
  };
  const slot = (time: string, free: boolean): SlotDTO => ({
    startAt: at(time),
    time,
    available: free,
    stylistIds: free ? ['rohan'] : [],
  });
  // own booking 12:15–12:45 (blocks 12:15, 12:30). Free: 12:45 onwards (12:45 start covers 12:45, 13:00).
  const slots = [
    slot('12:00', false),
    slot('12:15', false),
    slot('12:30', false),
    slot('12:45', true),
    slot('13:00', false),
  ];
  const own = { stylistId: 'rohan', startAt: at('12:15'), blockEndAt: at('12:45') };

  it('lets the booking move 15 minutes later over its own blocks', () => {
    const out = withOwnBooking(slots, own, 2);
    const byTime = Object.fromEntries(out.map((s) => [s.time, s.available]));
    expect(byTime['12:30']).toBe(true); // 12:30 (own) + 12:45 (known free)
    expect(byTime['12:15']).toBe(true); // its own current time (the grid marks it "Your time")
    expect(byTime['12:00']).toBe(false); // 12:00 is not known to be free
    expect(byTime['13:00']).toBe(false); // 13:15 is not known to be free
  });

  it("never mixes in another stylist's free blocks", () => {
    // Meera's booking: the free 12:45 block belongs to Rohan, so Meera can't move to 12:30
    const out = withOwnBooking(slots, { ...own, stylistId: 'meera' }, 2);
    const byTime = Object.fromEntries(out.map((s) => [s.time, s.available]));
    expect(byTime['12:30']).toBe(false);
    expect(byTime['12:15']).toBe(true); // only her own current time
    expect(out.find((s) => s.time === '12:45')?.stylistIds).toEqual(['rohan']);
  });
});
