import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { slugify } from '../src/lib/ids';
import { Appointment, Area, Promotion, Review, Salon, Service } from '../src/models';
import { buildSearchKeywords } from '../src/modules/salons/salon.derived';
import { bearer, freezeTime, http, ist, makeCustomer, makeOwner, makeSalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

/** Degrees of latitude per km (MongoDB's spherical Earth radius is 6378.1 km). */
const KM = 1 / ((6378.1 * Math.PI) / 180);
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];
let seq = 0;

/** An active salon at a point. Each test uses its own far-apart base point so geo queries don't mix. */
async function salonAt(o: {
  name: string;
  lat: number;
  lng: number;
  status?: 'draft' | 'active' | 'suspended';
  ratingAvg?: number;
  ratingCount?: number;
  categories?: string[];
  serviceNames?: string[];
  featuredUntil?: Date | null;
  priceFromPaise?: number | null;
  photos?: string[];
}) {
  seq += 1;
  const categories = o.categories ?? ['Haircut'];
  return Salon.create({
    ownerId: new Types.ObjectId(),
    name: o.name,
    slug: `${slugify(o.name)}-${seq}-${Math.random().toString(36).slice(2, 6)}`,
    phone: '+912226000000',
    address: { line1: 'Main Road', area: `Area ${seq}`, city: 'Pune', state: 'Maharashtra', pincode: '411001' },
    location: { type: 'Point', coordinates: [o.lng, o.lat] },
    openingHours: ALL_WEEK.map((day) => ({ day, open: '10:00', close: '21:00', closed: false })),
    status: o.status ?? 'active',
    categories,
    searchKeywords: buildSearchKeywords(o.name, o.serviceNames ?? [], categories),
    ratingAvg: o.ratingAvg ?? 4,
    ratingCount: o.ratingCount ?? 10,
    priceFromPaise: o.priceFromPaise === undefined ? 19900 : o.priceFromPaise,
    photos: o.photos ?? [],
    listing: { featuredUntil: o.featuredUntil ?? null },
  });
}

const names = (r: { body: { items?: Array<{ name: string }> } | Array<{ name: string }> }) =>
  (Array.isArray(r.body) ? r.body : r.body.items!).map((s) => s.name);

describe('lookup', () => {
  it('lists areas sorted by city, then sortOrder', async () => {
    await Area.insertMany([
      { name: 'Bandra West', city: 'Mumbai', location: { type: 'Point', coordinates: [72.8296, 19.0544] }, sortOrder: 2 },
      { name: 'Andheri West', city: 'Mumbai', location: { type: 'Point', coordinates: [72.8362, 19.1364] }, sortOrder: 1 },
      { name: 'Saket', city: 'Delhi', location: { type: 'Point', coordinates: [77.2167, 28.5245] }, sortOrder: 1 },
    ]);
    const r = await http().get('/api/v1/areas');
    expect(r.status).toBe(200);
    expect(r.body.map((a: { name: string }) => a.name)).toEqual(['Saket', 'Andheri West', 'Bandra West']);
    expect(r.body[2]).toEqual({ id: expect.any(String), name: 'Bandra West', city: 'Mumbai', lat: 19.0544, lng: 72.8296 });
  });

  it('shows only active home banners valid today in IST', async () => {
    await Promotion.insertMany([
      { label: 'Special offer', title: '20% off your first booking', subtitle: 'Use FIRST20', couponCode: 'FIRST20', validFrom: '2026-12-01', validTo: '2026-12-31' },
      { title: 'Old offer', validFrom: '2026-11-01', validTo: '2026-11-30' },
      { title: 'Switched off', validFrom: '2026-12-01', validTo: '2026-12-31', active: false },
      { title: 'New year', validFrom: '2027-01-01', validTo: '2027-01-31' },
    ]);
    freezeTime(ist('2026-12-19', '12:00'));
    const r = await http().get('/api/v1/promotions/active');
    expect(r.status).toBe(200);
    expect(r.body).toEqual([
      { id: expect.any(String), label: 'Special offer', title: '20% off your first booking', subtitle: 'Use FIRST20', couponCode: 'FIRST20' },
    ]);
    // 00:30 IST on 1 Jan is still 31 Dec in UTC: the IST date decides
    freezeTime(ist('2027-01-01', '00:30'));
    const later = await http().get('/api/v1/promotions/active');
    expect(later.body.map((p: { title: string }) => p.title)).toEqual(['New year']);
  });
});

describe('GET /salons search', () => {
  it('near me: nearest first with distanceKm (1 decimal), radius respected, rating sort, cursor paging', async () => {
    const base = { lat: 12, lng: 77 };
    await salonAt({ name: 'Near Cuts', lat: base.lat + 0.52 * KM, lng: base.lng, ratingAvg: 4.1, photos: ['/p/near.jpg'] });
    await salonAt({ name: 'Mid Cuts', lat: base.lat + 3.04 * KM, lng: base.lng, ratingAvg: 4.9 });
    await salonAt({ name: 'Far Cuts', lat: base.lat + 15 * KM, lng: base.lng, ratingAvg: 3.5 });

    const r = await http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng });
    expect(r.status).toBe(200);
    expect(names(r)).toEqual(['Near Cuts', 'Mid Cuts']);
    expect(r.body.nextCursor).toBeNull();
    expect(r.body.items[0]).toEqual({
      id: expect.any(String),
      slug: expect.stringMatching(/^near-cuts-/),
      name: 'Near Cuts',
      area: expect.any(String),
      city: 'Pune',
      ratingAvg: 4.1,
      ratingCount: 10,
      distanceKm: 0.5,
      priceFromPaise: 19900,
      photoUrl: '/p/near.jpg',
      categories: ['Haircut'],
      featured: false,
    });
    expect(r.body.items[1].distanceKm).toBe(3);
    expect(r.body.items[1].photoUrl).toBeNull();

    const wide = await http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng, radiusKm: 20 });
    expect(names(wide)).toEqual(['Near Cuts', 'Mid Cuts', 'Far Cuts']);

    const byRating = await http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng, radiusKm: 20, sort: 'rating' });
    expect(names(byRating)).toEqual(['Mid Cuts', 'Near Cuts', 'Far Cuts']);

    const p1 = await http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng, radiusKm: 20, limit: 2 });
    expect(names(p1)).toEqual(['Near Cuts', 'Mid Cuts']);
    expect(p1.body.nextCursor).toBe(2);
    const p2 = await http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng, radiusKm: 20, limit: 2, cursor: 2 });
    expect(names(p2)).toEqual(['Far Cuts']);
    expect(p2.body.nextCursor).toBeNull();
  });

  it('q matches word prefixes ("bea" finds beard), every word must match, regex characters are harmless', async () => {
    const base = { lat: 14, lng: 77 };
    await salonAt({ name: 'Razor Room', lat: base.lat, lng: base.lng, categories: ['Beard', 'Haircut'], serviceNames: ['Beard trim', 'Haircut'] });
    await salonAt({ name: 'Calm Spa', lat: base.lat + 1 * KM, lng: base.lng, categories: ['Facial'], serviceNames: ['Glow facial'] });
    const q = (query: Record<string, unknown>) => http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng, ...query });

    expect(names(await q({ q: 'beard' }))).toEqual(['Razor Room']);
    expect(names(await q({ q: 'bea' }))).toEqual(['Razor Room']);
    expect(names(await q({ q: 'BEARD Trim' }))).toEqual(['Razor Room']);
    expect(names(await q({ q: 'beard facial' }))).toEqual([]);
    expect(names(await q({ q: 'ear' }))).toEqual([]); // prefix only, not "contains"
    expect(names(await q({ q: 'glow' }))).toEqual(['Calm Spa']);
    const weird = await q({ q: 'a+(b[*' });
    expect(weird.status).toBe(200);
    expect(names(weird)).toEqual([]);
  });

  it('without a location: same filters, distanceKm null, sorted by rating', async () => {
    await salonAt({ name: 'Quokka Hair One', lat: 40, lng: 10, ratingAvg: 3.2 });
    await salonAt({ name: 'Quokka Hair Two', lat: -20, lng: 120, ratingAvg: 4.7 });
    const r = await http().get('/api/v1/salons').query({ q: 'quokka' });
    expect(r.status).toBe(200);
    expect(names(r)).toEqual(['Quokka Hair Two', 'Quokka Hair One']);
    expect(r.body.items.every((s: { distanceKm: unknown }) => s.distanceKm === null)).toBe(true);
  });

  it('filters by category', async () => {
    const base = { lat: 16, lng: 77 };
    await salonAt({ name: 'Face First', lat: base.lat, lng: base.lng, categories: ['Facial'] });
    await salonAt({ name: 'Cut Only', lat: base.lat, lng: base.lng + 1 * KM, categories: ['Haircut'] });
    const r = await http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng, category: 'Facial' });
    expect(names(r)).toEqual(['Face First']);
    expect((await http().get('/api/v1/salons').query({ category: 'Nails' })).status).toBe(400);
  });

  it('hides draft and suspended salons everywhere in public discovery', async () => {
    const base = { lat: 18, lng: 77 };
    const live = await salonAt({ name: 'Live Salon', lat: base.lat, lng: base.lng });
    const draft = await salonAt({ name: 'Draft Salon', lat: base.lat, lng: base.lng, status: 'draft' });
    await salonAt({ name: 'Suspended Salon', lat: base.lat, lng: base.lng, status: 'suspended' });
    expect(names(await http().get('/api/v1/salons').query({ lat: base.lat, lng: base.lng }))).toEqual(['Live Salon']);
    expect(names(await http().get('/api/v1/salons/popular').query({ lat: base.lat, lng: base.lng }))).toEqual(['Live Salon']);
    expect((await http().get(`/api/v1/salons/${draft.slug}`)).status).toBe(404);
    expect((await http().get(`/api/v1/salons/${draft.slug}/services`)).status).toBe(404);
    expect((await http().get(`/api/v1/salons/${live.slug}`)).status).toBe(200);
  });

  it('needs both lat and lng', async () => {
    const r = await http().get('/api/v1/salons').query({ lat: 19 });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('popular and recommended', () => {
  it('popular puts featured salons first (labelled), then by rating, within 10 km', async () => {
    const base = { lat: 20, lng: 77 };
    const day = 24 * 3600_000;
    await salonAt({ name: 'Top Rated', lat: base.lat, lng: base.lng, ratingAvg: 4.9 });
    await salonAt({ name: 'Paid Feature', lat: base.lat + 2 * KM, lng: base.lng, ratingAvg: 3.1, featuredUntil: new Date(Date.now() + day) });
    await salonAt({ name: 'Feature Expired', lat: base.lat + 3 * KM, lng: base.lng, ratingAvg: 4.0, featuredUntil: new Date(Date.now() - day) });
    await salonAt({ name: 'Too Far', lat: base.lat + 12 * KM, lng: base.lng, ratingAvg: 5 });
    const r = await http().get('/api/v1/salons/popular').query({ lat: base.lat, lng: base.lng });
    expect(r.status).toBe(200);
    expect(names(r)).toEqual(['Paid Feature', 'Top Rated', 'Feature Expired']);
    expect(r.body.map((s: { featured: boolean }) => s.featured)).toEqual([true, false, false]);
    expect(r.body[0].distanceKm).toBe(2);
  });

  it('recommended for a new visitor: top rated nearby that are NOT in Popular', async () => {
    const base = { lat: 22, lng: 77 };
    for (let i = 0; i < 12; i += 1) {
      await salonAt({ name: `Rec Salon ${i}`, lat: base.lat + i * 0.3 * KM, lng: base.lng, ratingAvg: 3 + i * 0.1 });
    }
    const popular = await http().get('/api/v1/salons/popular').query({ lat: base.lat, lng: base.lng });
    expect(popular.body).toHaveLength(10);
    const rec = await http().get('/api/v1/salons/recommended').query({ lat: base.lat, lng: base.lng });
    expect(rec.status).toBe(200);
    expect(names(rec)).toEqual(['Rec Salon 1', 'Rec Salon 0']);
    const popularIds = new Set(popular.body.map((s: { id: string }) => s.id));
    expect(rec.body.some((s: { id: string }) => popularIds.has(s.id))).toBe(false);
  });

  it('recommended for a customer: same categories as salons they booked, not those salons again', async () => {
    const base = { lat: 24, lng: 77 };
    const booked = await salonAt({ name: 'Booked Facials', lat: base.lat, lng: base.lng, categories: ['Facial'], ratingAvg: 4.8 });
    await salonAt({ name: 'Other Facials', lat: base.lat + 1 * KM, lng: base.lng, categories: ['Facial', 'Haircut'], ratingAvg: 3.9 });
    await salonAt({ name: 'Beards Only', lat: base.lat + 2 * KM, lng: base.lng, categories: ['Beard'], ratingAvg: 5 });
    const customer = await makeCustomer();
    const startAt = new Date(Date.now() - 7 * 24 * 3600_000);
    await Appointment.create({
      salonId: booked._id,
      stylistId: new Types.ObjectId(),
      source: 'online',
      status: 'completed',
      customer: { userId: customer.user._id, name: 'Aarav K.' },
      items: [{ serviceId: new Types.ObjectId(), name: 'Facial', durationMin: 50, pricePaise: 79900 }],
      startAt,
      endAt: new Date(startAt.getTime() + 50 * 60_000),
      blockEndAt: new Date(startAt.getTime() + 60 * 60_000),
      totalDurationMin: 50,
      subtotalPaise: 79900,
      totalPaise: 79900,
    });
    const r = await http().get('/api/v1/salons/recommended').set(bearer(customer.token)).query({ lat: base.lat, lng: base.lng });
    expect(r.status).toBe(200);
    expect(names(r)).toEqual(['Other Facials']);
  });

  it('recommended is never empty while any active salon exists', async () => {
    await salonAt({ name: 'Somewhere Salon', lat: 26, lng: 77, ratingAvg: 4.2 });
    const r = await http().get('/api/v1/salons/recommended').query({ lat: -45, lng: -70 });
    expect(r.status).toBe(200);
    expect(r.body.length).toBeGreaterThan(0);
    expect(r.body[0].distanceKm).toEqual(expect.any(Number));
  });
});

describe('salon details by slug', () => {
  it('computes openNow and todayHours in salon time around opening and closing', async () => {
    const f = await makeSalonFixture();
    const at = async (date: string, time: string) => {
      freezeTime(ist(date, time));
      const r = await http().get(`/api/v1/salons/${f.slug}`);
      expect(r.status).toBe(200);
      return r.body;
    };
    expect(await at('2026-12-21', '09:59')).toMatchObject({ openNow: false, todayHours: { open: '10:00', close: '21:00' } });
    expect((await at('2026-12-21', '10:00')).openNow).toBe(true);
    expect((await at('2026-12-21', '20:59')).openNow).toBe(true);
    expect((await at('2026-12-21', '21:00')).openNow).toBe(false);
  });

  it('is closed all day on a holiday and on a closed weekday', async () => {
    const f = await makeSalonFixture();
    await Salon.updateOne(
      { _id: f.salonId },
      { $set: { holidays: [{ date: '2026-12-25', reason: 'Christmas' }], 'openingHours.1.closed': true } },
    );
    freezeTime(ist('2026-12-25', '12:00'));
    const holiday = await http().get(`/api/v1/salons/${f.slug}`);
    expect(holiday.body).toMatchObject({ openNow: false, todayHours: null, holidays: [{ date: '2026-12-25', reason: 'Christmas' }] });
    freezeTime(ist('2026-12-21', '12:00')); // a Monday (day 1)
    expect((await http().get(`/api/v1/salons/${f.slug}`)).body).toMatchObject({ openNow: false, todayHours: null });
  });

  it('returns the full SalonDetail, with distance when a location is given', async () => {
    const f = await makeSalonFixture({ settings: { cancellationWindowMin: 240, autoConfirmOnline: false, maxAdvanceDays: 14 } });
    const r = await http().get(`/api/v1/salons/${f.slug}`);
    expect(r.body).toMatchObject({
      id: f.salonId,
      slug: f.slug,
      name: 'Luxe & Co. Studio',
      area: 'Bandra West',
      city: 'Mumbai',
      distanceKm: null,
      priceFromPaise: 19900,
      featured: false,
      description: null,
      phone: '+912226000000',
      address: { line1: 'Hill Road', area: 'Bandra West', city: 'Mumbai', state: 'Maharashtra', pincode: '400050' },
      location: { lat: 19.0544, lng: 72.8296 },
      timezone: 'Asia/Kolkata',
      cancellationWindowMin: 240,
      autoConfirmOnline: false,
      maxAdvanceDays: 14,
      photos: [],
    });
    expect(r.body.openingHours).toHaveLength(7);
    expect(r.body).not.toHaveProperty('settings');
    const withLoc = await http().get(`/api/v1/salons/${f.slug}`).query({ lat: 19.0544 + 1 * KM, lng: 72.8296 });
    expect(withLoc.body.distanceKm).toBe(1);
    expect((await http().get('/api/v1/salons/no-such-salon')).status).toBe(404);
  });

  it('lists active services, active stylists (public fields only) and the newest reviews', async () => {
    const f = await makeSalonFixture();
    await Service.updateOne({ _id: f.services.facial }, { $set: { active: false } });
    const services = await http().get(`/api/v1/salons/${f.slug}/services`);
    expect(services.status).toBe(200);
    expect(services.body.map((s: { name: string }) => s.name)).toEqual(['Haircut', 'Beard trim', 'Hair spa']);
    expect(services.body[0]).toEqual({
      id: f.services.haircut,
      salonId: f.salonId,
      name: 'Haircut',
      category: 'Haircut',
      durationMin: 45,
      pricePaise: 39900,
      gender: 'unisex',
      description: null,
      active: true,
      sortOrder: 1,
    });

    const staff = await http().get(`/api/v1/salons/${f.slug}/staff`);
    expect(staff.body.map((s: { name: string }) => s.name)).toEqual(['Rohan', 'Meera', 'Imran']);
    expect(staff.body[0]).toEqual({ id: f.stylists.rohan, name: 'Rohan', initials: 'R', title: null, serviceIds: [f.services.haircut, f.services.beard] });

    const salonId = new Types.ObjectId(f.salonId);
    await Review.collection.insertMany([
      { salonId, authorName: 'Old', rating: 4, text: 'Good', createdAt: new Date('2026-12-01T10:00:00Z') },
      { salonId, authorName: 'New', rating: 5, text: null, createdAt: new Date('2026-12-10T10:00:00Z') },
    ]);
    const reviews = await http().get(`/api/v1/salons/${f.slug}/reviews`);
    expect(reviews.body).toEqual([
      { id: expect.any(String), rating: 5, text: null, authorName: 'New', createdAt: '2026-12-10T10:00:00.000Z' },
      { id: expect.any(String), rating: 4, text: 'Good', authorName: 'Old', createdAt: '2026-12-01T10:00:00.000Z' },
    ]);
  });
});

describe('favourites', () => {
  it('needs a customer login', async () => {
    const owner = await makeOwner();
    expect((await http().get('/api/v1/me/favourites')).status).toBe(401);
    expect((await http().get('/api/v1/me/favourites').set(bearer(owner.token))).status).toBe(403);
    expect((await http().put(`/api/v1/me/favourites/${new Types.ObjectId()}`).set(bearer(owner.token))).status).toBe(403);
  });

  it('adds (no duplicates), lists as salon cards, and removes', async () => {
    const f = await makeSalonFixture();
    const draft = await makeSalonFixture({ status: 'draft' });
    const c = await makeCustomer();
    expect((await http().put(`/api/v1/me/favourites/${f.salonId}`).set(bearer(c.token))).status).toBe(204);
    expect((await http().put(`/api/v1/me/favourites/${f.salonId}`).set(bearer(c.token))).status).toBe(204);
    expect((await http().put(`/api/v1/me/favourites/${draft.salonId}`).set(bearer(c.token))).status).toBe(404);
    expect((await http().put(`/api/v1/me/favourites/${new Types.ObjectId()}`).set(bearer(c.token))).status).toBe(404);
    expect((await http().put('/api/v1/me/favourites/not-an-id').set(bearer(c.token))).status).toBe(400);

    const list = await http().get('/api/v1/me/favourites').set(bearer(c.token));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ id: f.salonId, slug: f.slug, name: 'Luxe & Co. Studio', distanceKm: null, featured: false });

    expect((await http().delete(`/api/v1/me/favourites/${f.salonId}`).set(bearer(c.token))).status).toBe(204);
    expect((await http().get('/api/v1/me/favourites').set(bearer(c.token))).body).toEqual([]);
  });
});
