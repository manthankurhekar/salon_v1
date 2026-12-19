import type { ServiceDTO, StaffDTO } from '@salonos/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { conflictAppointmentsOf, fieldErrorsOf, isPlanError, pickFieldErrors } from './apiErrors';
import { distanceKm, groupAreasByCity, nearestArea, stateOfCity } from './location';
import { activeStaffDoing, groupServices, staffServiceUpdates } from './services';
import { readReachedStep, resumeStep, saveReachedStep, type ResumeInput } from './wizard';

const draft = { status: 'draft' as const, location: { lat: 19, lng: 72 } };
const base: ResumeInput = { salon: draft, servicesCount: 0, staffCount: 0, reached: null };

describe('wizard resume step', () => {
  it('starts at details when there is no salon', () => {
    expect(resumeStep({ ...base, salon: null })).toBe('details');
  });

  it('asks for the location when the salon has none', () => {
    expect(resumeStep({ ...base, salon: { status: 'draft', location: null } })).toBe('location');
  });

  it('opens hours when nothing after location is saved yet', () => {
    expect(resumeStep(base)).toBe('hours');
    expect(resumeStep({ ...base, reached: 'location' })).toBe('hours');
  });

  it('skips to services once this browser saved the hours', () => {
    expect(resumeStep({ ...base, reached: 'hours' })).toBe('services');
    expect(resumeStep({ ...base, reached: 'staff' })).toBe('services');
  });

  it('goes to stylists once there is a service, and to review when both exist', () => {
    expect(resumeStep({ ...base, servicesCount: 2 })).toBe('staff');
    expect(resumeStep({ ...base, servicesCount: 2, staffCount: 1 })).toBe('review');
  });

  it('shows the review (live) screen for a salon that is already live', () => {
    expect(resumeStep({ ...base, salon: { status: 'active', location: { lat: 1, lng: 2 } } })).toBe('review');
  });
});

describe('reached step storage', () => {
  afterEach(() => window.localStorage.clear());

  it('only moves forward', () => {
    expect(readReachedStep('s1')).toBeNull();
    saveReachedStep('s1', 'services');
    saveReachedStep('s1', 'hours');
    expect(readReachedStep('s1')).toBe('services');
    expect(readReachedStep('other')).toBeNull();
  });

  it('ignores junk in storage', () => {
    window.localStorage.setItem('salonos:onboarding:s2', 'nonsense');
    expect(readReachedStep('s2')).toBeNull();
  });
});

describe('API error helpers', () => {
  it('maps Zod issues to field errors (first message wins)', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'bad', [
      { in: 'body', path: 'address.pincode', message: '6-digit pincode' },
      { in: 'body', path: 'name', message: 'Too short' },
      { in: 'body', path: 'name', message: 'Second' },
    ]);
    const fe = fieldErrorsOf(err);
    expect(fe).toEqual({ 'address.pincode': '6-digit pincode', name: 'Too short' });
    expect(pickFieldErrors(fe, 'address.')).toEqual({ pincode: '6-digit pincode' });
  });

  it('ignores details that are not field issues (e.g. publish checklist names)', () => {
    expect(fieldErrorsOf(new ApiError(400, 'VALIDATION_ERROR', 'x', ['services', 'staff']))).toEqual({});
    expect(fieldErrorsOf(new Error('x'))).toEqual({});
  });

  it('spots plan errors and 409 booking lists', () => {
    expect(isPlanError(new ApiError(403, 'FORBIDDEN', 'Premium analytics is part of a paid plan'))).toBe(true);
    expect(isPlanError(new ApiError(403, 'FORBIDDEN', 'You do not have access to this'))).toBe(false);
    const appts = [{ appointmentId: 'a', startAt: '2026-12-20T05:30:00.000Z', customerName: 'Aarav', stylistName: 'Rohan' }];
    expect(conflictAppointmentsOf(new ApiError(409, 'CONFLICT', 'busy', { appointments: appts }))).toEqual(appts);
    expect(conflictAppointmentsOf(new ApiError(409, 'CONFLICT', 'busy'))).toEqual([]);
  });
});

describe('location helpers', () => {
  const areas = [
    { id: '1', name: 'Bandra West', city: 'Mumbai', lat: 19.0596, lng: 72.8295 },
    { id: '2', name: 'Juhu', city: 'Mumbai', lat: 19.1075, lng: 72.8263 },
    { id: '3', name: 'Koramangala', city: 'Bengaluru', lat: 12.9352, lng: 77.6245 },
  ];

  it('finds the nearest area', () => {
    expect(nearestArea({ lat: 19.0544, lng: 72.8296 }, areas)?.area.name).toBe('Bandra West');
    expect(nearestArea({ lat: 12.93, lng: 77.62 }, areas)?.area.name).toBe('Koramangala');
    expect(nearestArea({ lat: 0, lng: 0 }, [])).toBeNull();
  });

  it('measures distance in km', () => {
    // Bandra West → Juhu is about 5.3 km in a straight line.
    expect(distanceKm(areas[0]!, areas[1]!)).toBeGreaterThan(5);
    expect(distanceKm(areas[0]!, areas[1]!)).toBeLessThan(6);
  });

  it('groups by city and knows the state', () => {
    expect(groupAreasByCity(areas).map((g) => [g.city, g.areas.length])).toEqual([
      ['Mumbai', 2],
      ['Bengaluru', 1],
    ]);
    expect(stateOfCity('Pune')).toBe('Maharashtra');
    expect(stateOfCity('Atlantis')).toBe('');
  });
});

describe('services grouping', () => {
  const svc = (name: string, category: ServiceDTO['category'], active = true, sortOrder = 0): ServiceDTO => ({
    id: name,
    salonId: 's',
    name,
    category,
    durationMin: 30,
    pricePaise: 100,
    gender: 'unisex',
    description: null,
    active,
    sortOrder,
  });

  it('orders categories like the app and puts hidden services last', () => {
    const groups = groupServices([svc('Facial', 'Facial'), svc('Old cut', 'Haircut', false), svc('Haircut', 'Haircut'), svc('Beard', 'Beard')]);
    expect(groups.map((g) => g.category)).toEqual(['Haircut', 'Beard', 'Facial']);
    expect(groups[0]!.services.map((s) => s.name)).toEqual(['Haircut', 'Old cut']);
  });
});

describe('who does a service', () => {
  const stylist = (id: string, serviceIds: string[], active = true) =>
    ({ id, name: id, active, serviceIds }) as Pick<StaffDTO, 'id' | 'name' | 'active' | 'serviceIds'> as StaffDTO;
  const team = [stylist('asha', ['cut']), stylist('ravi', ['cut', 'beard']), stylist('old', ['beard'], false)];

  it('lists only active stylists who do it', () => {
    expect(activeStaffDoing(team, 'beard')).toEqual(['ravi']);
    expect(activeStaffDoing(team, 'spa')).toEqual([]);
  });

  it('adds a new service only to the picked stylists', () => {
    expect(staffServiceUpdates(team, 'spa', new Set(['asha']))).toEqual([{ staffId: 'asha', name: 'asha', serviceIds: ['cut', 'spa'] }]);
  });

  it('removes and adds in one go and skips stylists that do not change', () => {
    expect(staffServiceUpdates(team, 'beard', new Set(['asha']))).toEqual([
      { staffId: 'asha', name: 'asha', serviceIds: ['cut', 'beard'] },
      { staffId: 'ravi', name: 'ravi', serviceIds: ['cut'] },
    ]);
    expect(staffServiceUpdates(team, 'cut', new Set(['asha', 'ravi']))).toEqual([]);
  });

  it('never touches inactive stylists', () => {
    expect(staffServiceUpdates(team, 'beard', new Set(['ravi', 'old']))).toEqual([]);
  });
});
