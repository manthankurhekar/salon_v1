import type { AreaDTO } from '@salonos/shared';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCATION, nearestArea } from './location';

const area = (name: string, city: string, lat: number, lng: number): AreaDTO => ({ id: name, name, city, lat, lng });
const AREAS = [
  area('Indiranagar', 'Bengaluru', 12.9784, 77.6408),
  area('Bandra West', 'Mumbai', 19.0596, 72.8295),
  area('Khar West', 'Mumbai', 19.0717, 72.8341),
  area('Juhu', 'Mumbai', 19.1075, 72.8263),
];

describe('nearestArea', () => {
  it('picks the closest area to the browser location', () => {
    // a point on Linking Road, between Bandra and Khar but closer to Khar
    expect(nearestArea(AREAS, 19.0695, 72.834)?.name).toBe('Khar West');
    expect(nearestArea(AREAS, 12.97, 77.64)?.name).toBe('Indiranagar');
  });

  it('returns null for an empty list', () => {
    expect(nearestArea([], 19, 72)).toBeNull();
  });

  it('defaults to Bandra West, Mumbai', () => {
    expect(DEFAULT_LOCATION).toMatchObject({ name: 'Bandra West', city: 'Mumbai', lat: 19.0596, lng: 72.8295 });
  });
});
