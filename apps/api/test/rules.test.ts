/** Rules added after the API review: action timing, staff limits, coupon give-back, sessions, plans, client names. */
import bcrypt from 'bcryptjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Coupon, Plan, Salon, SalonCustomer, User } from '../src/models';
import { bearer, freezeTime, http, ist, makeCustomer, makeOwner, makeSalonFixture, type SalonFixture } from './helpers';

const TOMORROW = '2026-12-20'; // "now" is frozen to Sat 19 Dec 2026, 10:00 IST
let fx: SalonFixture;

beforeEach(async () => {
  freezeTime(ist('2026-12-19', '10:00'));
  fx = await makeSalonFixture();
});
afterEach(() => vi.restoreAllMocks());

const apptUrl = (id: string, action = '') => `/api/v1/biz/salons/${fx.salonId}/appointments/${id}${action ? `/${action}` : ''}`;

async function bookRohan(token: string, startAt: string, extra: Record<string, unknown> = {}) {
  return http()
    .post('/api/v1/bookings')
    .set(bearer(token))
    .send({ salonId: fx.salonId, serviceIds: [fx.services.haircut], stylistId: fx.stylists.rohan, startAt, ...extra });
}

function cookieOf(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const raw = res.headers['set-cookie'] as string[] | undefined;
  return raw?.find((c) => c.startsWith(`${name}=`))?.split(';')[0];
}

describe('start / complete / no-show only around the booking time', () => {
  it('refuses them for a booking that is still days away, allows them once it is time', async () => {
    const c = await makeCustomer();
    const b = await bookRohan(c.token, ist(TOMORROW, '11:00'));
    expect(b.status).toBe(201);
    const id = b.body.id as string;

    for (const action of ['no-show', 'complete', 'start']) {
      const r = await http().post(apptUrl(id, action)).set(bearer(fx.staffToken));
      expect(r.status, action).toBe(409);
    }

    freezeTime(ist(TOMORROW, '10:40')); // 20 min early: can start, can't mark no-show
    expect((await http().post(apptUrl(id, 'no-show')).set(bearer(fx.owner.token))).status).toBe(409);
    const started = await http().post(apptUrl(id, 'start')).set(bearer(fx.staffToken));
    expect(started.status).toBe(200);
    expect(started.body.status).toBe('in_progress');
    const done = await http().post(apptUrl(id, 'complete')).set(bearer(fx.staffToken));
    expect(done.body.status).toBe('completed');
  });

  it('allows no-show once the start time has passed', async () => {
    const c = await makeCustomer();
    const id = (await bookRohan(c.token, ist(TOMORROW, '12:00'))).body.id as string;
    freezeTime(ist(TOMORROW, '12:10'));
    const r = await http().post(apptUrl(id, 'no-show')).set(bearer(fx.staffToken));
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('no_show');
  });
});

describe('reschedule is owner-only', () => {
  it('staff get 403, even for their own booking; the owner can move it', async () => {
    const c = await makeCustomer();
    const id = (await bookRohan(c.token, ist(TOMORROW, '11:00'))).body.id as string;
    const body = { startAt: ist(TOMORROW, '15:00') };
    expect((await http().post(apptUrl(id, 'reschedule')).set(bearer(fx.staffToken)).send({ ...body, overrideRules: true })).status).toBe(403);
    const moved = await http().post(apptUrl(id, 'reschedule')).set(bearer(fx.owner.token)).send(body);
    expect(moved.status).toBe(200);
    expect(moved.body.startAt).toBe(ist(TOMORROW, '15:00'));
  });
});

describe('coupons', () => {
  it('a cancelled booking gives its coupon use back', async () => {
    await Coupon.create({ code: 'ONCE50', type: 'percent', valueBps: 5000, usageLimit: 1, validFrom: '2026-01-01', validTo: '2027-12-31' });
    const c = await makeCustomer();
    const b = await bookRohan(c.token, ist(TOMORROW, '15:00'), { couponCode: 'ONCE50' });
    expect(b.status).toBe(201);
    expect((await Coupon.findOne({ code: 'ONCE50' }).lean())!.usedCount).toBe(1);
    expect((await http().post(`/api/v1/me/bookings/${b.body.id}/cancel`).set(bearer(c.token)).send({})).status).toBe(200);
    expect((await Coupon.findOne({ code: 'ONCE50' }).lean())!.usedCount).toBe(0);
  });
});

describe("the owner's client notes and names", () => {
  it('an online booking does not overwrite the name the owner gave the client', async () => {
    const c = await makeCustomer({ name: 'Anita' });
    const first = await bookRohan(c.token, ist(TOMORROW, '11:00'));
    const client = await SalonCustomer.findOne({ salonId: fx.salonId, phone: c.user.phone }).lean();
    expect(client).toBeTruthy();
    await http()
      .patch(`/api/v1/biz/salons/${fx.salonId}/customers/${client!._id}`)
      .set(bearer(fx.owner.token))
      .send({ name: 'Anita (VIP, prefers Rohan)' });
    expect((await bookRohan(c.token, ist(TOMORROW, '16:00'))).status).toBe(201);
    expect(first.status).toBe(201);
    expect((await SalonCustomer.findById(client!._id).lean())!.name).toBe('Anita (VIP, prefers Rohan)');
  });
});

describe('sessions', () => {
  it('changing the password signs out other devices and gives this one a fresh session', async () => {
    const owner = await makeOwner();
    await User.updateOne({ _id: owner.id }, { $set: { passwordHash: bcrypt.hashSync('first-pass-123', 4) } });
    const login = () => http().post('/api/v1/auth/login').send({ identifier: owner.user.email, password: 'first-pass-123' });
    const deviceA = await login();
    const deviceB = await login();
    const cookieB = cookieOf(deviceB, 'sos_rt_business')!;

    const changed = await http()
      .post('/api/v1/auth/password')
      .set(bearer(deviceA.body.accessToken))
      .send({ currentPassword: 'first-pass-123', newPassword: 'second-pass-456' });
    expect(changed.status).toBe(200);
    const cookieA2 = cookieOf(changed, 'sos_rt_business')!;
    expect(cookieA2).toBeTruthy();

    expect((await http().post('/api/v1/auth/refresh').set('Cookie', cookieB).send({ realm: 'business' })).status).toBe(401);
    expect((await http().post('/api/v1/auth/refresh').set('Cookie', cookieA2).send({ realm: 'business' })).status).toBe(200);
  });
});

describe('plans', () => {
  it('a new salon starts on the Free plan', async () => {
    const free = await Plan.findOneAndUpdate(
      { code: 'free' },
      { $setOnInsert: { code: 'free', name: 'Free', pricePaise: 0, period: 'monthly', features: { maxStaff: 3, maxServices: 20, onlineBooking: true, whatsappReminders: false, premiumAnalytics: false, featuredSlots: 0 } } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    const owner = await makeOwner();
    const r = await http()
      .post('/api/v1/biz/salons')
      .set(bearer(owner.token))
      .send({ name: 'Plan Test Salon', phone: '+912226002222', address: { line1: '1 SV Road', area: 'Khar West', city: 'Mumbai', state: 'Maharashtra', pincode: '400052' } });
    expect(r.status).toBe(201);
    const salon = await Salon.findById(r.body.salon.id).lean();
    expect(String(salon!.subscription!.planId)).toBe(String(free!._id));
  });
});

describe('bad requests', () => {
  it('a badly encoded URL is a 400, not a 500', async () => {
    const r = await http().get('/api/v1/salons/%E0%A4%A');
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('availability while rescheduling', () => {
  it("counts the customer's own booking as free, but only for that customer", async () => {
    const c = await makeCustomer();
    const other = await makeCustomer();
    const id = (await bookRohan(c.token, ist(TOMORROW, '11:00'))).body.id as string;
    const grid = (token?: string) => {
      const req = http()
        .get(`/api/v1/salons/${fx.slug}/availability`)
        .query({ date: TOMORROW, serviceIds: fx.services.haircut, stylistId: fx.stylists.rohan, excludeAppointmentId: id });
      if (token) req.set(bearer(token));
      return req;
    };
    const at = (body: { slots: Array<{ time: string; available: boolean }> }, time: string) => body.slots.find((s) => s.time === time)?.available;
    expect(at((await grid(c.token)).body, '11:00')).toBe(true);
    expect(at((await grid(c.token)).body, '11:15')).toBe(true);
    expect(at((await grid(other.token)).body, '11:00')).toBe(false);
    expect(at((await grid()).body, '11:00')).toBe(false);
  });
});
