import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expireOverduePending } from '../src/modules/appointments/lifecycle';
import { Appointment, Coupon, Salon, SalonCustomer, SlotBlock } from '../src/models';
import { bearer, freezeTime, http, ist, makeCustomer, makeSalonFixture, type SalonFixture } from './helpers';

const TOMORROW = '2026-12-20'; // Sunday; "now" is frozen to Sat 19 Dec 2026, 10:00 IST
let fx: SalonFixture;

beforeEach(async () => {
  freezeTime(ist('2026-12-19', '10:00'));
  fx = await makeSalonFixture();
});
afterEach(() => vi.restoreAllMocks());

async function book(token: string, body: Record<string, unknown>, key?: string) {
  const req = http().post('/api/v1/bookings').set(bearer(token));
  if (key) req.set('Idempotency-Key', key);
  return req.send(body);
}

const haircutBeard = () => [fx.services.haircut, fx.services.beard];

describe('availability', () => {
  it('shows the 65-minute grid with Rohan, and strikes out taken times', async () => {
    const c = await makeCustomer();
    expect((await book(c.token, { salonId: fx.salonId, serviceIds: haircutBeard(), stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '11:00') })).status).toBe(201);
    const r = await http()
      .get(`/api/v1/salons/${fx.slug}/availability`)
      .query({ date: TOMORROW, serviceIds: haircutBeard().join(','), stylistId: fx.stylists.rohan });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ totalDurationMin: 65, blocksNeeded: 5, totalPaise: 59800, closedReason: null });
    const byTime = Object.fromEntries(r.body.slots.map((s: { time: string; available: boolean }) => [s.time, s.available]));
    expect(byTime['10:00']).toBe(false); // would run into Aarav at 11:00
    expect(byTime['11:00']).toBe(false);
    expect(byTime['12:00']).toBe(false); // Aarav holds until 12:15 (rounded)
    expect(byTime['12:15']).toBe(true);
    expect(r.body.slots.at(-1).time).toBe('19:45');
  });

  it('marks closed days in the date strip', async () => {
    await Salon.updateOne({ _id: fx.salonId }, { $push: { holidays: { date: '2026-12-25', reason: 'Christmas' } } });
    const r = await http()
      .get(`/api/v1/salons/${fx.slug}/availability/dates`)
      .query({ from: '2026-12-19', days: 7, serviceIds: fx.services.haircut });
    expect(r.status).toBe(200);
    expect(r.body).toHaveLength(7);
    expect(r.body.find((d: { date: string }) => d.date === '2026-12-25')).toMatchObject({ closed: true, available: false });
    expect(r.body.find((d: { date: string }) => d.date === TOMORROW)).toMatchObject({ closed: false, available: true });
  });
});

describe('double booking is impossible', () => {
  it('20 customers booking Rohan at the same moment → exactly 1 succeeds, 19 get SLOT_TAKEN', async () => {
    const customers = await Promise.all(Array.from({ length: 20 }, (_, i) => makeCustomer({ name: `C${i}` })));
    const results = await Promise.all(
      customers.map((c) => book(c.token, { salonId: fx.salonId, serviceIds: haircutBeard(), stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:00') })),
    );
    const ok = results.filter((r) => r.status === 201);
    const taken = results.filter((r) => r.status === 409 && r.body.error.code === 'SLOT_TAKEN');
    expect(ok).toHaveLength(1);
    expect(taken).toHaveLength(19);
    expect(await SlotBlock.countDocuments({ stylistId: fx.stylists.rohan })).toBe(5);
    expect(await Appointment.countDocuments({ salonId: fx.salonId })).toBe(1);
  });

  it('20 "any stylist" haircuts at the same moment → exactly 3 succeed (one per stylist)', async () => {
    const customers = await Promise.all(Array.from({ length: 20 }, () => makeCustomer()));
    const results = await Promise.all(
      customers.map((c) => book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: 'any', startAt: ist(TOMORROW, '15:00') })),
    );
    const ok = results.filter((r) => r.status === 201);
    expect(ok).toHaveLength(3);
    expect(new Set(ok.map((r) => r.body.stylistId)).size).toBe(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(17);
  });

  it('a double tap with the same Idempotency-Key returns the same booking', async () => {
    const c = await makeCustomer();
    const body = { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: 'any', startAt: ist(TOMORROW, '16:00') };
    const [a, b] = await Promise.all([book(c.token, body, 'key-123456789'), book(c.token, body, 'key-123456789')]);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
    expect(a.body.id).toBe(b.body.id);
    const again = await book(c.token, body, 'key-123456789');
    expect(again.status).toBe(200);
    expect(await Appointment.countDocuments({ salonId: fx.salonId })).toBe(1);
  });

  it('refuses a stylist who does not do a selected service', async () => {
    const c = await makeCustomer();
    const r = await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.facial], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:00') });
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/Rohan doesn't do Facial/);
  });

  it('refuses times inside the lead time and off the 15-minute grid', async () => {
    const c = await makeCustomer();
    const soon = await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist('2026-12-19', '10:15') });
    expect(soon.status).toBe(409);
    const odd = await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:10') });
    expect(odd.status).toBe(400);
  });
});

describe('changing a booking', () => {
  it('cancel frees the slot; cancelling too late is refused', async () => {
    const c = await makeCustomer();
    const b = await book(c.token, { salonId: fx.salonId, serviceIds: haircutBeard(), stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:00') });
    const cancel = await http().post(`/api/v1/me/bookings/${b.body.id}/cancel`).set(bearer(c.token)).send({ reason: 'Busy' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe('cancelled');
    expect(await SlotBlock.countDocuments({ appointmentId: b.body.id })).toBe(0);

    const d = await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist('2026-12-19', '11:00') });
    expect(d.status).toBe(201);
    const late = await http().post(`/api/v1/me/bookings/${d.body.id}/cancel`).set(bearer(c.token)).send({});
    expect(late.status).toBe(409);
    expect(late.body.error.message).toMatch(/call the salon/i);
  });

  it('moving a booking 15 minutes later with the same stylist works (own blocks don’t block it)', async () => {
    const c = await makeCustomer();
    const b = await book(c.token, { salonId: fx.salonId, serviceIds: haircutBeard(), stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:00') });
    const r = await http().post(`/api/v1/me/bookings/${b.body.id}/reschedule`).set(bearer(c.token)).send({ startAt: ist(TOMORROW, '12:15') });
    expect(r.status).toBe(200);
    expect(r.body.startAt).toBe(ist(TOMORROW, '12:15'));
    const blocks = await SlotBlock.find({ appointmentId: b.body.id }).sort({ slotStart: 1 }).lean();
    expect(blocks).toHaveLength(5);
    expect(blocks[0]!.slotStart.toISOString()).toBe(ist(TOMORROW, '12:15'));
  });

  it('a failed reschedule leaves the old booking exactly as it was', async () => {
    const [a, b] = await Promise.all([makeCustomer(), makeCustomer()]);
    const first = await book(a.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:00') });
    await book(b.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '14:00') });
    const r = await http().post(`/api/v1/me/bookings/${first.body.id}/reschedule`).set(bearer(a.token)).send({ startAt: ist(TOMORROW, '13:30') });
    expect(r.status).toBe(409);
    const blocks = await SlotBlock.find({ appointmentId: first.body.id }).sort({ slotStart: 1 }).lean();
    expect(blocks.map((x) => x.slotStart.toISOString())).toEqual([ist(TOMORROW, '12:00'), ist(TOMORROW, '12:15'), ist(TOMORROW, '12:30')]);
  });
});

describe('approval flow (pending holds the slot)', () => {
  beforeEach(async () => {
    await Salon.updateOne({ _id: fx.salonId }, { $set: { 'settings.autoConfirmOnline': false, 'settings.approvalTimeoutMin': 60 } });
  });

  it('pending holds the slot; reject frees it', async () => {
    const [a, b] = await Promise.all([makeCustomer(), makeCustomer()]);
    const p = await book(a.token, { salonId: fx.salonId, serviceIds: [fx.services.facial], stylistId: fx.stylists.meera, startAt: ist(TOMORROW, '12:00') });
    expect(p.body.status).toBe('pending');
    expect(p.body.pendingExpiresAt).toBe(ist('2026-12-19', '11:00'));
    const clash = await book(b.token, { salonId: fx.salonId, serviceIds: [fx.services.facial], stylistId: fx.stylists.meera, startAt: ist(TOMORROW, '12:00') });
    expect(clash.status).toBe(409);
    const rej = await http().post(`/api/v1/biz/salons/${fx.salonId}/appointments/${p.body.id}/reject`).set(bearer(fx.owner.token)).send({});
    expect(rej.body.status).toBe('rejected');
    const again = await book(b.token, { salonId: fx.salonId, serviceIds: [fx.services.facial], stylistId: fx.stylists.meera, startAt: ist(TOMORROW, '12:00') });
    expect(again.status).toBe(201);
  });

  it('the sweeper expires an overdue request and frees the slot; Accept vs expiry → exactly one wins', async () => {
    const [a, b] = await Promise.all([makeCustomer(), makeCustomer()]);
    const p1 = await book(a.token, { salonId: fx.salonId, serviceIds: [fx.services.facial], stylistId: fx.stylists.meera, startAt: ist(TOMORROW, '12:00') });
    const p2 = await book(b.token, { salonId: fx.salonId, serviceIds: [fx.services.facial], stylistId: fx.stylists.meera, startAt: ist(TOMORROW, '15:00') });
    vi.restoreAllMocks();
    freezeTime(ist('2026-12-19', '11:01'));
    const [accept, expired] = await Promise.all([
      http().post(`/api/v1/biz/salons/${fx.salonId}/appointments/${p1.body.id}/accept`).set(bearer(fx.owner.token)).send(),
      expireOverduePending(),
    ]);
    const p1Final = await Appointment.findById(p1.body.id).lean();
    if (accept.status === 200) expect(p1Final!.status).toBe('confirmed');
    else expect(p1Final!.status).toBe('expired');
    expect((await Appointment.findById(p2.body.id).lean())!.status).toBe('expired');
    expect(await SlotBlock.countDocuments({ appointmentId: p2.body.id })).toBe(0);
    expect(expired).toBeGreaterThanOrEqual(1);
  });
});

describe('walk-ins', () => {
  it('shows who fits and reserves immediately; two walk-ins without a phone both succeed', async () => {
    vi.restoreAllMocks();
    freezeTime(ist('2026-12-19', '11:40'));
    const c = await makeCustomer();
    // Rohan busy 11:45–12:00 → next gap 12:00 but Sameer at 13:00 → only 60 min
    await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.beard], stylistId: fx.stylists.rohan, startAt: ist('2026-12-19', '13:00') });
    await http().post(`/api/v1/biz/salons/${fx.salonId}/walkins`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'Karan' }, serviceIds: [fx.services.beard], stylistId: fx.stylists.rohan, startAt: ist('2026-12-19', '11:45') });

    const opts = await http().get(`/api/v1/biz/salons/${fx.salonId}/walkins/options`).set(bearer(fx.owner.token)).query({ serviceIds: haircutBeard().join(',') });
    expect(opts.status).toBe(200);
    expect(opts.body).toMatchObject({ totalDurationMin: 65, blocksNeeded: 5, totalPaise: 59800, earliest: ist('2026-12-19', '11:45') });
    const byName = Object.fromEntries(opts.body.options.map((o: { name: string }) => [o.name, o]));
    expect(byName.Imran).toMatchObject({ state: 'fits', freeFrom: ist('2026-12-19', '11:45') });
    expect(byName.Rohan).toMatchObject({ state: 'short', freeFrom: ist('2026-12-19', '12:15'), gapMin: 45 });
    expect(byName.Meera).toMatchObject({ state: 'ineligible', missingServiceNames: ['Beard trim'] });
    expect(opts.body.options[0].name).toBe('Imran');

    const w1 = await http().post(`/api/v1/biz/salons/${fx.salonId}/walkins`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'Vikram S.' }, serviceIds: haircutBeard(), stylistId: fx.stylists.imran });
    expect(w1.status).toBe(201);
    expect(w1.body).toMatchObject({ source: 'walkin', status: 'confirmed', startAt: ist('2026-12-19', '11:45'), endAt: ist('2026-12-19', '12:50'), blockEndAt: ist('2026-12-19', '13:00') });
    const w2 = await http().post(`/api/v1/biz/salons/${fx.salonId}/walkins`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'No Phone 2' }, serviceIds: [fx.services.haircut], stylistId: fx.stylists.meera });
    expect(w2.status).toBe(201);
    expect(await SalonCustomer.countDocuments({ salonId: fx.salonId, phone: { $exists: false } })).toBeGreaterThanOrEqual(2);
  });

  it('completing early frees the rest of the stylist’s time', async () => {
    vi.restoreAllMocks();
    freezeTime(ist('2026-12-19', '11:40'));
    const w = await http().post(`/api/v1/biz/salons/${fx.salonId}/walkins`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'Aarav' }, serviceIds: haircutBeard(), stylistId: fx.stylists.imran });
    vi.restoreAllMocks();
    freezeTime(ist('2026-12-19', '12:20'));
    const done = await http().post(`/api/v1/biz/salons/${fx.salonId}/appointments/${w.body.id}/complete`).set(bearer(fx.owner.token)).send();
    expect(done.body.status).toBe('completed');
    const left = await SlotBlock.find({ appointmentId: w.body.id }).lean();
    expect(left.every((b) => b.slotStart.getTime() < new Date(ist('2026-12-19', '12:20')).getTime())).toBe(true);
    expect(left).toHaveLength(3); // 11:45, 12:00, 12:15 kept; 12:30, 12:45 freed
  });
});

describe('owner tools and access rules', () => {
  it('owner override books outside hours but never over another booking', async () => {
    const late = await http().post(`/api/v1/biz/salons/${fx.salonId}/appointments`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'VIP' }, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '21:30'), overrideRules: true });
    expect(late.status).toBe(201);
    expect(late.body.overrideRules).toBe(true);
    const noOverride = await http().post(`/api/v1/biz/salons/${fx.salonId}/appointments`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'X' }, serviceIds: [fx.services.haircut], stylistId: fx.stylists.meera, startAt: ist(TOMORROW, '21:30') });
    expect(noOverride.status).toBe(409);
    const overlap = await http().post(`/api/v1/biz/salons/${fx.salonId}/appointments`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'Y' }, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '21:45'), overrideRules: true });
    expect(overlap.status).toBe(409);
  });

  it('staff see only their own bookings; customers and other owners are refused', async () => {
    const c = await makeCustomer();
    await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:00') });
    await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.meera, startAt: ist(TOMORROW, '12:00') });
    const mine = await http().get(`/api/v1/biz/salons/${fx.salonId}/appointments`).set(bearer(fx.staffToken)).query({ date: TOMORROW, stylistId: fx.stylists.meera });
    expect(mine.status).toBe(200);
    expect(mine.body).toHaveLength(1);
    expect(mine.body[0].stylistName).toBe('Rohan');
    expect((await http().get(`/api/v1/biz/salons/${fx.salonId}/dashboard`).set(bearer(c.token))).status).toBe(403);
    const other = await makeSalonFixture();
    expect((await http().get(`/api/v1/biz/salons/${fx.salonId}/dashboard`).set(bearer(other.owner.token))).status).toBe(403);
    expect((await http().get(`/api/v1/biz/salons/${fx.salonId}/walkins/options`).set(bearer(fx.staffToken)).query({ serviceIds: fx.services.haircut })).status).toBe(403);
    expect((await http().post('/api/v1/bookings').set(bearer(fx.owner.token)).send({})).status).toBe(403);
    expect((await http().get('/api/v1/me/bookings')).status).toBe(401);
  });

  it('dashboard counts today and lists pending requests', async () => {
    vi.restoreAllMocks();
    freezeTime(ist('2026-12-19', '09:00'));
    const c = await makeCustomer();
    await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist('2026-12-19', '11:00') });
    await http().post(`/api/v1/biz/salons/${fx.salonId}/walkins`).set(bearer(fx.owner.token))
      .send({ customer: { name: 'Walk' }, serviceIds: [fx.services.haircut], stylistId: fx.stylists.imran, startAt: ist('2026-12-19', '10:00') });
    const d = await http().get(`/api/v1/biz/salons/${fx.salonId}/dashboard`).set(bearer(fx.owner.token));
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ date: '2026-12-19', salonName: 'Luxe & Co. Studio', revenuePaise: 0, counts: { appointments: 2, walkins: 1, completed: 0, pending: 0 } });
    expect(d.body.upcoming).toHaveLength(2);
    const cal = await http().get(`/api/v1/biz/salons/${fx.salonId}/calendar`).set(bearer(fx.owner.token)).query({ date: '2026-12-19' });
    expect(cal.status).toBe(200);
    expect(cal.body.stylists.map((s: { name: string }) => s.name)).toEqual(['Rohan', 'Meera', 'Imran']);
    expect(cal.body.stylists[0].appointments).toHaveLength(1);
  });

  it('applies FIRST20 to a first booking only', async () => {
    await Coupon.create({ code: 'FIRST20', type: 'percent', valueBps: 2000, maxDiscountPaise: 20000, firstBookingOnly: true, validFrom: '2026-01-01', validTo: '2027-12-31' });
    const c = await makeCustomer();
    const check = await http().post('/api/v1/coupons/check').set(bearer(c.token)).send({ salonId: fx.salonId, code: 'first20', serviceIds: haircutBeard() });
    expect(check.body).toMatchObject({ valid: true, discountPaise: 11960, totalPaise: 47840 });
    const b = await book(c.token, { salonId: fx.salonId, serviceIds: haircutBeard(), stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '12:00'), couponCode: 'FIRST20' });
    expect(b.status).toBe(201);
    expect(b.body).toMatchObject({ subtotalPaise: 59800, discountPaise: 11960, totalPaise: 47840, couponCode: 'FIRST20' });
    const second = await book(c.token, { salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt: ist(TOMORROW, '15:00'), couponCode: 'FIRST20' });
    expect(second.status).toBe(400);
  });
});
