import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth';
import { CommissionRule, Plan, Salon, SalonListing, User } from '../src/models';
import { bearer, freezeTime, http, makeCustomer, makeSalonFixture, uniquePhone, type SalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

let admin: string;
let fx: SalonFixture;

beforeAll(async () => {
  const user = await User.create({ accountType: 'business', role: 'admin', name: 'Platform Admin', phone: uniquePhone(), email: `admin${Date.now()}@example.com` });
  admin = signAccessToken({ userId: String(user._id), role: 'admin', accountType: 'business', salonId: null, staffId: null });
  fx = await makeSalonFixture();
});

const api = (path: string) => `/api/v1/admin${path}`;
const post = (path: string, body: object) => http().post(api(path)).set(bearer(admin)).send(body);
const patch = (path: string, body: object) => http().patch(api(path)).set(bearer(admin)).send(body);
const get = (path: string) => http().get(api(path)).set(bearer(admin));

const features = { maxStaff: 5, maxServices: 50, onlineBooking: true, whatsappReminders: false, premiumAnalytics: false, featuredSlots: 0 };
const plan = (code: string, extra: object = {}) => ({ code, name: `Plan ${code}`, pricePaise: 49900, period: 'monthly', features, ...extra });

describe('plans', () => {
  it('creates, lists and patches plans; PATCH never resets fields it was not sent', async () => {
    const r = await post('/plans', plan('starter', { active: false, sortOrder: 2 }));
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: expect.any(String), code: 'starter', name: 'Plan starter', pricePaise: 49900, period: 'monthly', trialDays: 0, features, active: false, sortOrder: 2 });
    await post('/plans', plan('basic', { sortOrder: 1 }));
    const list = await get('/plans');
    expect(list.status).toBe(200);
    expect(list.body.map((p: { code: string }) => p.code)).toEqual(['basic', 'starter']);

    const renamed = await patch(`/plans/${r.body.id}`, { name: 'Starter', features: { premiumAnalytics: true } });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: 'Starter', active: false, sortOrder: 2, trialDays: 0, features: { ...features, premiumAnalytics: true } });
  });

  it('rejects duplicate codes (409), empty or unknown PATCH fields (400), unknown ids (404)', async () => {
    const dup = await post('/plans', plan('starter'));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('CONFLICT');
    const basic = (await get('/plans')).body.find((p: { code: string }) => p.code === 'basic');
    expect((await patch(`/plans/${basic.id}`, { code: 'starter' })).status).toBe(409);
    expect((await patch(`/plans/${basic.id}`, {})).status).toBe(400);
    expect((await patch(`/plans/${basic.id}`, { price: 1 })).status).toBe(400);
    expect((await patch(`/plans/${basic.id}`, { features: { maxStaff: 0 } })).status).toBe(400);
    expect((await patch('/plans/0123456789abcdef01234567', { name: 'Ghost' })).status).toBe(404);
    expect((await post('/plans', { ...plan('x1'), features: { ...features, extra: 1 } })).status).toBe(400);
  });
});

describe('listing products and salon listings', () => {
  it('creates, lists and patches listing products', async () => {
    const r = await post('/listing-products', { code: 'feat-7', name: 'Featured 7 days', kind: 'featured', placement: 'home_popular', pricePaise: 29900, durationDays: 7 });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: expect.any(String), code: 'feat-7', name: 'Featured 7 days', kind: 'featured', placement: 'home_popular', pricePaise: 29900, durationDays: 7, active: true });
    expect((await post('/listing-products', { code: 'feat-7', name: 'Again', kind: 'featured', placement: 'home_popular', pricePaise: 1, durationDays: 1 })).status).toBe(409);
    const p = await patch(`/listing-products/${r.body.id}`, { pricePaise: 34900 });
    expect(p.body).toMatchObject({ pricePaise: 34900, active: true, durationDays: 7 });
    expect((await get('/listing-products')).body).toHaveLength(1);
  });

  it('gives a salon a listing and keeps the LATER end date', async () => {
    await post('/listing-products', { code: 'prem-30', name: 'Premium 30 days', kind: 'premium', placement: 'search_top', pricePaise: 99900, durationDays: 30 });
    const now = freezeTime('2026-12-20T06:00:00Z');
    const first = await patch(`/salons/${fx.salonId}/listing`, { productCode: 'feat-7' });
    expect(first.status).toBe(200);
    const in7 = new Date(now.getTime() + 7 * 86_400_000).toISOString();
    expect(first.body).toEqual({ salonId: fx.salonId, featuredUntil: in7, premiumUntil: null });

    // an older listing that ends sooner does not shorten it
    const older = await patch(`/salons/${fx.salonId}/listing`, { productCode: 'feat-7', startsAt: '2026-12-01T00:00:00Z' });
    expect(older.body.featuredUntil).toBe(in7);
    const later = await patch(`/salons/${fx.salonId}/listing`, { productCode: 'feat-7', startsAt: '2026-12-25T00:00:00+05:30' });
    expect(later.body.featuredUntil).toBe(new Date(Date.parse('2026-12-25T00:00:00+05:30') + 7 * 86_400_000).toISOString());

    const prem = await patch(`/salons/${fx.salonId}/listing`, { productCode: 'prem-30' });
    expect(prem.body.premiumUntil).toBe(new Date(now.getTime() + 30 * 86_400_000).toISOString());
    expect(await SalonListing.countDocuments({ salonId: fx.salonId })).toBe(4);
    expect((await Salon.findById(fx.salonId).lean())!.listing).toMatchObject({ premiumUntil: new Date(now.getTime() + 30 * 86_400_000) });

    expect((await patch(`/salons/${fx.salonId}/listing`, { productCode: 'nope-1' })).status).toBe(404);
    expect((await patch('/salons/0123456789abcdef01234567/listing', { productCode: 'feat-7' })).status).toBe(404);
    expect((await patch(`/salons/${fx.salonId}/listing`, { productCode: 'feat-7', startsAt: 'tomorrow' })).status).toBe(400);
  });
});

describe('salon subscriptions', () => {
  it('starts a trial, or an active month/year, and unlocks premium analytics at once', async () => {
    await post('/plans', plan('trial-pro', { trialDays: 14, features: { ...features, premiumAnalytics: true } }));
    await post('/plans', plan('monthly-basic'));
    await post('/plans', plan('yearly-basic', { period: 'yearly' }));
    const s = await makeSalonFixture();
    const analytics = () => http().get(`/api/v1/biz/salons/${s.salonId}/analytics/summary`).set(bearer(s.owner.token));
    expect((await analytics()).status).toBe(403); // no plan yet (and this answer is now cached)

    freezeTime('2026-12-20T06:00:00Z');
    const trial = await patch(`/salons/${s.salonId}/subscription`, { planCode: 'trial-pro' });
    expect(trial.status).toBe(200);
    expect(trial.body).toEqual({ salonId: s.salonId, planCode: 'trial-pro', status: 'trial', currentPeriodEnd: '2027-01-03T06:00:00.000Z' });
    expect((await analytics()).status).toBe(200); // cache cleared by the change

    const monthly = await patch(`/salons/${s.salonId}/subscription`, { planCode: 'monthly-basic' });
    expect(monthly.body).toMatchObject({ status: 'active', currentPeriodEnd: '2027-01-20T06:00:00.000Z' });
    expect((await analytics()).status).toBe(403);
    const yearly = await patch(`/salons/${s.salonId}/subscription`, { planCode: 'yearly-basic' });
    expect(yearly.body).toMatchObject({ status: 'active', currentPeriodEnd: '2027-12-20T06:00:00.000Z' });
    const saved = (await Salon.findById(s.salonId).lean())!.subscription!;
    expect(saved.status).toBe('active');
    expect(String(saved.planId)).toBe(String((await Plan.findOne({ code: 'yearly-basic' }).lean())!._id));

    expect((await patch(`/salons/${s.salonId}/subscription`, { planCode: 'missing' })).status).toBe(404);
    expect((await patch('/salons/0123456789abcdef01234567/subscription', { planCode: 'monthly-basic' })).status).toBe(404);
  });

  it('turning premiumAnalytics off on a plan takes effect at once', async () => {
    const s = await makeSalonFixture();
    const created = await post('/plans', plan('pro-flip', { features: { ...features, premiumAnalytics: true } }));
    await patch(`/salons/${s.salonId}/subscription`, { planCode: 'pro-flip' });
    const analytics = () => http().get(`/api/v1/biz/salons/${s.salonId}/analytics/summary`).set(bearer(s.owner.token));
    expect((await analytics()).status).toBe(200);
    await patch(`/plans/${created.body.id}`, { features: { premiumAnalytics: false } });
    expect((await analytics()).status).toBe(403);
  });
});

describe('commission rules', () => {
  it('creates rules, checks scope ids and value fields, and patches them', async () => {
    const r = await post('/commission-rules', { scope: 'salon', salonId: fx.salonId, type: 'percent', valueBps: 500, capPaise: 10000, effectiveFrom: '2026-01-01T00:00:00Z' });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id: expect.any(String),
      scope: 'salon',
      planId: null,
      salonId: fx.salonId,
      source: 'online',
      type: 'percent',
      valueBps: 500,
      valuePaise: null,
      capPaise: 10000,
      effectiveFrom: '2026-01-01T00:00:00.000Z',
      effectiveTo: null,
      active: true,
    });
    expect((await post('/commission-rules', { scope: 'global', type: 'percent', effectiveFrom: '2026-01-01T00:00:00Z' })).status).toBe(400);
    expect((await post('/commission-rules', { scope: 'plan', type: 'flat', valuePaise: 100, effectiveFrom: '2026-01-01T00:00:00Z' })).status).toBe(400);
    expect((await post('/commission-rules', { scope: 'plan', planId: '0123456789abcdef01234567', type: 'flat', valuePaise: 100, effectiveFrom: '2026-01-01T00:00:00Z' })).status).toBe(404);
    expect(
      (await post('/commission-rules', { scope: 'global', type: 'flat', valuePaise: 100, effectiveFrom: '2026-02-01T00:00:00Z', effectiveTo: '2026-01-01T00:00:00Z' })).status,
    ).toBe(400);

    expect((await patch(`/commission-rules/${r.body.id}`, { type: 'flat' })).status).toBe(400); // flat needs valuePaise
    const flat = await patch(`/commission-rules/${r.body.id}`, { type: 'flat', valuePaise: 2500 });
    expect(flat.status).toBe(200);
    expect(flat.body).toMatchObject({ type: 'flat', valuePaise: 2500, valueBps: null, capPaise: 10000, salonId: fx.salonId });
    const global = await patch(`/commission-rules/${r.body.id}`, { scope: 'global', active: false });
    expect(global.body).toMatchObject({ scope: 'global', salonId: null, planId: null, active: false });
    expect((await get('/commission-rules')).body.map((x: { id: string }) => x.id)).toContain(r.body.id);
    expect(await CommissionRule.countDocuments({})).toBe(1);
  });
});

describe('coupons and promotions', () => {
  it('creates coupons with upper-case codes, refuses duplicates and bad values, patches them', async () => {
    const r = await post('/coupons', { code: 'first20', type: 'percent', valueBps: 2000, maxDiscountPaise: 20000, firstBookingOnly: true, validFrom: '2026-12-01', validTo: '2027-03-31' });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id: expect.any(String),
      code: 'FIRST20',
      type: 'percent',
      valueBps: 2000,
      valuePaise: null,
      maxDiscountPaise: 20000,
      minOrderPaise: null,
      firstBookingOnly: true,
      validFrom: '2026-12-01',
      validTo: '2027-03-31',
      usageLimit: null,
      usedCount: 0,
      active: true,
    });
    expect((await post('/coupons', { code: 'FIRST20', type: 'flat', valuePaise: 5000, validFrom: '2026-12-01', validTo: '2027-01-01' })).status).toBe(409);
    expect((await post('/coupons', { code: 'FLAT50', type: 'flat', validFrom: '2026-12-01', validTo: '2027-01-01' })).status).toBe(400);
    expect((await post('/coupons', { code: 'BACKWARDS', type: 'flat', valuePaise: 5000, validFrom: '2027-01-02', validTo: '2027-01-01' })).status).toBe(400);
    const off = await patch(`/coupons/${r.body.id}`, { active: false, validTo: '2027-01-31' });
    expect(off.body).toMatchObject({ active: false, validTo: '2027-01-31', firstBookingOnly: true, code: 'FIRST20' });
    expect((await patch(`/coupons/${r.body.id}`, { validTo: '2026-11-01' })).status).toBe(400);
    expect((await get('/coupons')).body).toHaveLength(1);
  });

  it('creates and patches promotions', async () => {
    const r = await post('/promotions', { title: '20% off your first booking', subtitle: 'Use code FIRST20', couponCode: 'first20', validFrom: '2026-12-01', validTo: '2027-03-31' });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: expect.any(String), label: 'Special offer', title: '20% off your first booking', subtitle: 'Use code FIRST20', couponCode: 'FIRST20' });
    const p = await patch(`/promotions/${r.body.id}`, { title: 'New year offer' });
    expect(p.body).toMatchObject({ title: 'New year offer', label: 'Special offer', couponCode: 'FIRST20' });
    expect((await get('/promotions')).body).toHaveLength(1);
    expect((await post('/promotions', { title: 'x', validFrom: '2026-12-01', validTo: '2027-01-01' })).status).toBe(400);
  });
});

describe('admin access control', () => {
  it('401 without a token; 403 for owners, staff and customers', async () => {
    const customer = await makeCustomer();
    const id = '0123456789abcdef01234567';
    const routes: Array<[method: 'get' | 'post' | 'patch', path: string]> = [
      ['get', '/plans'],
      ['post', '/plans'],
      ['patch', `/plans/${id}`],
      ['get', '/listing-products'],
      ['post', '/listing-products'],
      ['patch', `/listing-products/${id}`],
      ['get', '/commission-rules'],
      ['post', '/commission-rules'],
      ['patch', `/commission-rules/${id}`],
      ['get', '/coupons'],
      ['post', '/coupons'],
      ['patch', `/coupons/${id}`],
      ['get', '/promotions'],
      ['post', '/promotions'],
      ['patch', `/promotions/${id}`],
      ['patch', `/salons/${fx.salonId}/listing`],
      ['patch', `/salons/${fx.salonId}/subscription`],
    ];
    for (const [method, path] of routes) {
      expect((await http()[method](api(path)).send(plan('hack'))).status).toBe(401);
      for (const token of [fx.owner.token, fx.staffToken, customer.token]) {
        const r = await http()[method](api(path)).set(bearer(token)).send({ planCode: 'starter' });
        expect(r.status).toBe(403);
        expect(r.body.error.code).toBe('FORBIDDEN');
      }
    }
    expect(await Plan.countDocuments({ code: 'hack' })).toBe(0);
  });
});
