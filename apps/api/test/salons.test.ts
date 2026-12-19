import { addMinutes, type AppointmentStatus } from '@salonos/shared';
import jwt from 'jsonwebtoken';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Appointment, Salon, User } from '../src/models';
import { bearer, freezeTime, http, ist, makeCustomer, makeOwner, makeSalonFixture, type SalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];
const address = (area: string) => ({ line1: '12 Linking Road', area, city: 'Mumbai', state: 'Maharashtra', pincode: '400052' });
const allOpen = () => ALL_WEEK.map((day) => ({ day, open: '10:00', close: '21:00', closed: false }));

async function createSalon(token: string, body: Record<string, unknown>) {
  return http().post('/api/v1/biz/salons').set(bearer(token)).send(body);
}

/** A booking written straight to the DB (the booking module is not needed for clash checks). */
async function appointment(f: SalonFixture, stylistId: string, startIso: string, opts: { minutes?: number; status?: AppointmentStatus; name?: string } = {}) {
  const minutes = opts.minutes ?? 45;
  const startAt = new Date(startIso);
  return Appointment.create({
    salonId: f.salonId,
    stylistId,
    source: 'online',
    status: opts.status ?? 'confirmed',
    customer: { name: opts.name ?? 'Aarav K.', phone: null },
    items: [{ serviceId: f.services.haircut, name: 'Haircut', durationMin: minutes, pricePaise: 39900 }],
    startAt,
    endAt: addMinutes(startAt, minutes),
    blockEndAt: addMinutes(startAt, Math.ceil(minutes / 15) * 15),
    totalDurationMin: minutes,
    subtotalPaise: 39900,
    totalPaise: 39900,
  });
}

describe('POST /biz/salons', () => {
  it('needs an owner login', async () => {
    const f = await makeSalonFixture();
    const customer = await makeCustomer();
    const body = { name: 'Nope Salon', phone: '+912226001111', address: address('Khar West') };
    expect((await http().post('/api/v1/biz/salons').send(body)).status).toBe(401);
    expect((await createSalon(customer.token, body)).status).toBe(403);
    expect((await createSalon(f.staffToken, body)).status).toBe(403);
  });

  it('creates a draft with default hours, slug, invoice prefix and keywords, and returns a fresh token', async () => {
    const owner = await makeOwner();
    const r = await createSalon(owner.token, {
      name: 'Glow Unisex Salon',
      phone: '+912226001111',
      address: address('Khar West'),
      categories: ['Facial', 'Haircut'],
    });
    expect(r.status).toBe(201);
    expect(r.body.salon).toMatchObject({
      name: 'Glow Unisex Salon',
      slug: 'glow-unisex-salon-khar-west',
      status: 'draft',
      ownerId: owner.id,
      location: null,
      categories: ['Haircut', 'Facial'],
      openingHours: allOpen(),
      holidays: [],
      priceFromPaise: null,
      settings: { bufferAfterMin: 0, minLeadTimeMin: 30, maxAdvanceDays: 30, autoConfirmOnline: true, approvalTimeoutMin: 60, cancellationWindowMin: 120, gstRateBps: 0 },
      publishChecklist: { hours: true, location: false, services: false, staff: false },
    });
    expect(r.body.expiresIn).toBe(900);
    const claims = jwt.decode(r.body.accessToken) as { sid: string; sub: string; role: string };
    expect(claims).toMatchObject({ sid: r.body.salon.id, sub: owner.id, role: 'owner' });

    const salon = await Salon.findById(r.body.salon.id).lean();
    expect(salon!.invoicePrefix).toBe('GLO');
    expect(salon!.searchKeywords).toEqual(['glow', 'unisex', 'salon', 'haircut', 'facial']);
    expect(String((await User.findById(owner.id).lean())!.salonId)).toBe(r.body.salon.id);

    // the new token works straight away
    expect((await http().get(`/api/v1/biz/salons/${r.body.salon.id}`).set(bearer(r.body.accessToken))).status).toBe(200);
  });

  it('allows one salon per owner (409), also when two requests arrive together', async () => {
    const owner = await makeOwner();
    const body = { name: 'Twin Salon', phone: '+912226001111', address: address('Juhu') };
    const both = await Promise.all([createSalon(owner.token, body), createSalon(owner.token, body)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await createSalon(owner.token, { ...body, name: 'Another One' })).status).toBe(409);
    expect(await Salon.countDocuments({ ownerId: owner.user._id })).toBe(1);
  });

  it('adds a numeric suffix when the slug is taken', async () => {
    const slugs: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const owner = await makeOwner();
      const r = await createSalon(owner.token, { name: 'The Barber Room', phone: '+912226001111', address: address('Colaba') });
      expect(r.status).toBe(201);
      slugs.push(r.body.salon.slug);
    }
    expect(slugs).toEqual(['the-barber-room-colaba', 'the-barber-room-colaba-2', 'the-barber-room-colaba-3']);
  });

  it('rejects unknown fields and bad input', async () => {
    const owner = await makeOwner();
    const r = await createSalon(owner.token, { name: 'X Salon', phone: '+912226001111', address: address('Juhu'), status: 'active' });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
    expect((await createSalon(owner.token, { name: 'X Salon', phone: '+912226001111', address: { ...address('Juhu'), pincode: '12' } })).status).toBe(400);
  });
});

describe('owner salon access', () => {
  it('401 without a token, 403 for customers, other owners and other salons’ staff; staff may read their own salon', async () => {
    const a = await makeSalonFixture();
    const b = await makeSalonFixture();
    const customer = await makeCustomer();
    const url = `/api/v1/biz/salons/${a.salonId}`;
    expect((await http().get(url)).status).toBe(401);
    expect((await http().get(url).set(bearer(customer.token))).status).toBe(403);
    expect((await http().get(url).set(bearer(b.owner.token))).status).toBe(403);
    expect((await http().get(url).set(bearer(b.staffToken))).status).toBe(403);
    expect((await http().patch(url).set(bearer(b.owner.token)).send({ name: 'Hijack' })).status).toBe(403);
    expect((await http().post(`${url}/publish`).set(bearer(b.owner.token))).status).toBe(403);

    const asStaff = await http().get(url).set(bearer(a.staffToken));
    expect(asStaff.status).toBe(200);
    expect(asStaff.body.id).toBe(a.salonId);
    // staff can read but not change
    expect((await http().patch(url).set(bearer(a.staffToken)).send({ name: 'Mine now' })).status).toBe(403);
    expect((await http().put(`${url}/hours`).set(bearer(a.staffToken)).send({ openingHours: allOpen() })).status).toBe(403);
    expect((await http().post(`${url}/holidays`).set(bearer(a.staffToken)).send({ date: '2027-01-26' })).status).toBe(403);
  });
});

describe('PATCH /biz/salons/:salonId', () => {
  it('merges settings key by key and refreshes keywords on a name change (slug stays)', async () => {
    const f = await makeSalonFixture();
    const r = await http()
      .patch(`/api/v1/biz/salons/${f.salonId}`)
      .set(bearer(f.owner.token))
      .send({ name: 'Luxe Prime Studio', description: 'Since 2010', settings: { bufferAfterMin: 15, autoConfirmOnline: false } });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ name: 'Luxe Prime Studio', slug: f.slug, description: 'Since 2010', autoConfirmOnline: false });
    expect(r.body.settings).toEqual({ bufferAfterMin: 15, minLeadTimeMin: 30, maxAdvanceDays: 30, autoConfirmOnline: false, approvalTimeoutMin: 60, cancellationWindowMin: 120, gstRateBps: 0 });
    const salon = await Salon.findById(f.salonId).lean();
    expect(salon!.searchKeywords).toEqual(expect.arrayContaining(['luxe', 'prime', 'studio', 'haircut', 'beard', 'trim', 'spa']));
    expect(salon!.searchKeywords).not.toContain('co');

    const loc = await http().patch(`/api/v1/biz/salons/${f.salonId}`).set(bearer(f.owner.token)).send({ location: { lat: 19.06, lng: 72.83 } });
    expect(loc.body.location).toEqual({ lat: 19.06, lng: 72.83 });
  });

  it('refuses fields an owner may not set', async () => {
    const f = await makeSalonFixture({ status: 'draft' });
    for (const body of [{ status: 'active' }, { ratingAvg: 5 }, { settings: { bufferAfterMin: 7, foo: 1 } }]) {
      const r = await http().patch(`/api/v1/biz/salons/${f.salonId}`).set(bearer(f.owner.token)).send(body);
      expect(r.status).toBe(400);
    }
    expect((await Salon.findById(f.salonId).lean())!.status).toBe('draft');
  });
});

describe('publish', () => {
  it('lists what is missing, then goes live once hours, location, a service and a stylist exist', async () => {
    const owner = await makeOwner();
    const created = await createSalon(owner.token, { name: 'Fresh Fade', phone: '+912226001111', address: address('Powai') });
    const id = created.body.salon.id as string;
    const token = created.body.accessToken as string;
    const base = `/api/v1/biz/salons/${id}`;

    await http().put(`${base}/hours`).set(bearer(token)).send({ openingHours: ALL_WEEK.map((day) => ({ day, open: '10:00', close: '21:00', closed: true })) });
    const notReady = await http().post(`${base}/publish`).set(bearer(token));
    expect(notReady.status).toBe(400);
    expect(notReady.body.error.code).toBe('VALIDATION_ERROR');
    expect(notReady.body.error.details).toEqual(['hours', 'location', 'services', 'staff']);

    await http().put(`${base}/hours`).set(bearer(token)).send({ openingHours: allOpen() });
    await http().patch(base).set(bearer(token)).send({ location: { lat: 19.1176, lng: 72.906 } });
    const svc = await http().post(`${base}/services`).set(bearer(token)).send({ name: 'Skin fade', category: 'Haircut', durationMin: 40, pricePaise: 34900 });
    expect(svc.status).toBe(201);
    expect((await http().post(`${base}/publish`).set(bearer(token))).body.error.details).toEqual(['staff']);
    const st = await http().post(`${base}/staff`).set(bearer(token)).send({ name: 'Arjun', serviceIds: [svc.body.id] });
    expect(st.status).toBe(201);

    const live = await http().post(`${base}/publish`).set(bearer(token));
    expect(live.status).toBe(200);
    expect(live.body).toMatchObject({ status: 'active', publishChecklist: { hours: true, location: true, services: true, staff: true } });
    expect((await http().get(`/api/v1/salons/${live.body.slug}`)).status).toBe(200);
  });
});

describe('hours and holidays report clashes, never cancel', () => {
  it('PUT hours lists upcoming bookings on a now-closed day or outside the new hours', async () => {
    const f = await makeSalonFixture();
    freezeTime(ist('2026-12-19', '12:00')); // Saturday
    const sunday = await appointment(f, f.stylists.rohan, ist('2026-12-20', '11:00'), { name: 'Neha' });
    const lateMonday = await appointment(f, f.stylists.meera, ist('2026-12-21', '19:45'), { status: 'pending', name: 'Kabir' });
    await appointment(f, f.stylists.imran, ist('2026-12-21', '19:45'), { status: 'cancelled' });
    await appointment(f, f.stylists.imran, ist('2026-12-21', '12:00')); // still inside the new hours
    await appointment(f, f.stylists.imran, ist('2026-12-19', '10:30')); // already in the past

    const hours = allOpen().map((d) => (d.day === 0 ? { ...d, closed: true } : d.day === 1 ? { ...d, close: '20:00' } : d));
    const r = await http().put(`/api/v1/biz/salons/${f.salonId}/hours`).set(bearer(f.owner.token)).send({ openingHours: hours });
    expect(r.status).toBe(200);
    expect(r.body.salon.openingHours).toEqual(hours);
    expect(r.body.clashes).toEqual([
      { appointmentId: String(sunday._id), startAt: ist('2026-12-20', '11:00'), customerName: 'Neha', stylistName: 'Rohan' },
      { appointmentId: String(lateMonday._id), startAt: ist('2026-12-21', '19:45'), customerName: 'Kabir', stylistName: 'Meera' },
    ]);
    expect((await Appointment.findById(sunday._id).lean())!.status).toBe('confirmed');

    const back = await http().put(`/api/v1/biz/salons/${f.salonId}/hours`).set(bearer(f.owner.token)).send({ openingHours: allOpen() });
    expect(back.body.clashes).toEqual([]);
  });

  it('rejects bad hours', async () => {
    const f = await makeSalonFixture();
    const url = `/api/v1/biz/salons/${f.salonId}/hours`;
    const bad = [
      allOpen().slice(0, 6),
      allOpen().map((d) => ({ ...d, day: 1 })),
      allOpen().map((d) => (d.day === 2 ? { ...d, open: '10:10' } : d)),
      allOpen().map((d) => (d.day === 2 ? { ...d, open: '22:00' } : d)),
    ];
    for (const openingHours of bad) expect((await http().put(url).set(bearer(f.owner.token)).send({ openingHours })).status).toBe(400);
  });

  it('holidays: add with clashes, no duplicates, no past dates, then remove', async () => {
    const f = await makeSalonFixture();
    freezeTime(ist('2026-12-19', '12:00'));
    const xmas = await appointment(f, f.stylists.meera, ist('2026-12-25', '15:00'), { name: 'Isha' });
    await appointment(f, f.stylists.meera, ist('2026-12-26', '15:00'));
    const url = `/api/v1/biz/salons/${f.salonId}/holidays`;

    const r = await http().post(url).set(bearer(f.owner.token)).send({ date: '2026-12-25', reason: 'Christmas' });
    expect(r.status).toBe(200);
    expect(r.body.salon.holidays).toEqual([{ date: '2026-12-25', reason: 'Christmas' }]);
    expect(r.body.clashes).toEqual([{ appointmentId: String(xmas._id), startAt: ist('2026-12-25', '15:00'), customerName: 'Isha', stylistName: 'Meera' }]);

    const early = await http().post(url).set(bearer(f.owner.token)).send({ date: '2026-12-21' });
    expect(early.body.salon.holidays.map((h: { date: string }) => h.date)).toEqual(['2026-12-21', '2026-12-25']);
    // clashes always cover the whole new state: the Christmas booking is still listed
    expect(early.body.clashes.map((c: { appointmentId: string }) => c.appointmentId)).toEqual([String(xmas._id)]);

    expect((await http().post(url).set(bearer(f.owner.token)).send({ date: '2026-12-25' })).status).toBe(409);
    expect((await http().post(url).set(bearer(f.owner.token)).send({ date: '2026-12-18' })).status).toBe(400);
    expect((await http().post(url).set(bearer(f.owner.token)).send({ date: '2026-02-30' })).status).toBe(400);

    const del = await http().delete(`${url}/2026-12-25`).set(bearer(f.owner.token));
    expect(del.status).toBe(200);
    expect(del.body.holidays).toEqual([{ date: '2026-12-21', reason: null }]);
    expect((await http().delete(`${url}/2026-12-25`).set(bearer(f.owner.token))).status).toBe(404);
    expect((await Appointment.findById(xmas._id).lean())!.status).toBe('confirmed');
  });
});
