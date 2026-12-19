import type { AppointmentSource, AppointmentStatus } from '@salonos/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Appointment, Invoice, Plan, Salon } from '../src/models';
import { bearer, freezeTime, http, ist, makeCustomer, makeSalonFixture, type SalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

type Item = { serviceId: string; name: string; durationMin: number; pricePaise: number };

async function makeAppointment(
  fx: SalonFixture,
  o: { status?: AppointmentStatus; source?: AppointmentSource; startAt?: string; items?: Item[]; discountPaise?: number } = {},
) {
  const items = o.items ?? [
    { serviceId: fx.services.haircut, name: 'Haircut', durationMin: 45, pricePaise: 39900 },
    { serviceId: fx.services.beard, name: 'Beard trim', durationMin: 20, pricePaise: 19900 },
  ];
  const dur = items.reduce((s, i) => s + i.durationMin, 0);
  const subtotal = items.reduce((s, i) => s + i.pricePaise, 0);
  const discount = o.discountPaise ?? 0;
  const startAt = new Date(o.startAt ?? ist('2026-12-20', '11:45'));
  return Appointment.create({
    salonId: fx.salonId,
    stylistId: fx.stylists.rohan,
    source: o.source ?? 'online',
    status: o.status ?? 'confirmed',
    customer: { name: 'Aarav K.', phone: '+919876500001' },
    items,
    startAt,
    endAt: new Date(startAt.getTime() + dur * 60_000),
    blockEndAt: new Date(startAt.getTime() + Math.ceil(dur / 15) * 15 * 60_000),
    totalDurationMin: dur,
    subtotalPaise: subtotal,
    discountPaise: discount,
    totalPaise: subtotal - discount,
  });
}

const inv = (fx: SalonFixture, rest = '') => `/api/v1/biz/salons/${fx.salonId}/invoices${rest}`;

async function createInvoice(fx: SalonFixture, appointmentId: unknown) {
  return http().post(inv(fx)).set(bearer(fx.owner.token)).send({ appointmentId: String(appointmentId) });
}

async function pay(fx: SalonFixture, invoiceId: string, method: string, amountPaise: number) {
  return http().post(inv(fx, `/${invoiceId}/payments`)).set(bearer(fx.owner.token)).send({ method, amountPaise });
}

let fx: SalonFixture;
let other: SalonFixture;

beforeAll(async () => {
  fx = await makeSalonFixture();
  other = await makeSalonFixture();
});

describe('creating invoices', () => {
  it('numbers invoices per salon per IST year: LUX-2026-0001, 0002', async () => {
    freezeTime('2026-12-20T06:00:00Z');
    const a1 = await makeAppointment(fx);
    const a2 = await makeAppointment(fx, { status: 'completed' });
    const r1 = await createInvoice(fx, a1._id);
    expect(r1.status).toBe(201);
    expect(r1.body).toMatchObject({
      number: 'LUX-2026-0001',
      salonId: fx.salonId,
      appointmentId: String(a1._id),
      customer: { name: 'Aarav K.', phone: '+919876500001' },
      items: [
        { name: 'Haircut', qty: 1, unitPaise: 39900, totalPaise: 39900 },
        { name: 'Beard trim', qty: 1, unitPaise: 19900, totalPaise: 19900 },
      ],
      subtotalPaise: 59800,
      discountPaise: 0,
      taxPaise: 0,
      totalPaise: 59800,
      paidPaise: 0,
      status: 'draft',
      payments: [],
      createdAt: '2026-12-20T06:00:00.000Z',
    });
    const r2 = await createInvoice(fx, a2._id);
    expect(r2.status).toBe(201);
    expect(r2.body.number).toBe('LUX-2026-0002');
    expect(String((await Appointment.findById(a1._id).lean())!.invoiceId)).toBe(r1.body.id);
  });

  it('uses the IST year: 31 Dec 19:00 UTC is already 2027 in India', async () => {
    freezeTime('2026-12-31T19:00:00Z');
    const r = await createInvoice(fx, (await makeAppointment(fx))._id);
    expect(r.status).toBe(201);
    expect(r.body.number).toBe('LUX-2027-0001');
  });

  it('returns the existing invoice (200) when the booking already has one, even for parallel taps', async () => {
    const a = await makeAppointment(fx);
    const first = await createInvoice(fx, a._id);
    expect(first.status).toBe(201);
    const again = await createInvoice(fx, a._id);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(first.body.id);

    const b = await makeAppointment(fx);
    const both = await Promise.all([createInvoice(fx, b._id), createInvoice(fx, b._id), createInvoice(fx, b._id)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 200, 201]);
    expect(new Set(both.map((r) => r.body.id)).size).toBe(1);
    expect(await Invoice.countDocuments({ appointmentId: b._id })).toBe(1);
  });

  it('computes GST on (subtotal − discount), rounded half-up to whole paise', async () => {
    const gst = await makeSalonFixture({ settings: { gstRateBps: 1800 } });
    const a = await makeAppointment(gst, { discountPaise: 11960 });
    const r = await createInvoice(gst, a._id);
    expect(r.status).toBe(201);
    // 59800 − 11960 = 47840; 18% = 8611.2 → 8611; total 47840 + 8611 = 56451
    expect(r.body).toMatchObject({ subtotalPaise: 59800, discountPaise: 11960, taxPaise: 8611, totalPaise: 56451, number: expect.stringMatching(/^LUX-\d{4}-0001$/) });
  });

  it('refuses bookings that are not billable (409) and bookings of other salons (404)', async () => {
    const pending = await makeAppointment(fx, { status: 'pending' });
    const r = await createInvoice(fx, pending._id);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('CONFLICT');
    const foreign = await makeAppointment(other);
    expect((await createInvoice(fx, foreign._id)).status).toBe(404);
    expect((await http().post(inv(fx)).set(bearer(fx.owner.token)).send({ appointmentId: 'nope' })).status).toBe(400);
  });
});

describe('payments', () => {
  it('part payment → partially_paid; the rest online → paid; anything more → 400', async () => {
    const a = await makeAppointment(fx, { status: 'completed' });
    const invoice = (await createInvoice(fx, a._id)).body;

    const part = await pay(fx, invoice.id, 'cash', 20000);
    expect(part.status).toBe(200);
    expect(part.body).toMatchObject({ paidPaise: 20000, status: 'draft' });
    expect(part.body.payments[0]).toMatchObject({ method: 'cash', amountPaise: 20000, provider: 'manual', ref: expect.stringMatching(/^CASH-/) });
    expect((await Appointment.findById(a._id).lean())!.paymentStatus).toBe('partially_paid');

    const rest = await pay(fx, invoice.id, 'online', 39800);
    expect(rest.status).toBe(200);
    expect(rest.body).toMatchObject({ paidPaise: 59800, status: 'paid' });
    expect(rest.body.payments[1]).toMatchObject({ method: 'online', amountPaise: 39800, provider: 'dummy', ref: expect.stringMatching(/^dummy_/) });
    expect((await Appointment.findById(a._id).lean())!.paymentStatus).toBe('paid');

    const extra = await pay(fx, invoice.id, 'upi', 100);
    expect(extra.status).toBe(400);
    expect((await Invoice.findById(invoice.id).lean())!.paidPaise).toBe(59800);
  });

  it('refuses an overpayment and a zero amount', async () => {
    const invoice = (await createInvoice(fx, (await makeAppointment(fx))._id)).body;
    const over = await pay(fx, invoice.id, 'card', 59801);
    expect(over.status).toBe(400);
    expect(over.body.error.message).toMatch(/more than the amount due/);
    expect((await pay(fx, invoice.id, 'card', 0)).status).toBe(400);
    expect((await pay(fx, invoice.id, 'cheque', 100)).status).toBe(400);
  });

  it('two payments at the same moment that together overpay: exactly one succeeds', async () => {
    const invoice = (await createInvoice(fx, (await makeAppointment(fx))._id)).body;
    const results = await Promise.all([pay(fx, invoice.id, 'cash', 40000), pay(fx, invoice.id, 'upi', 40000)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    const saved = (await Invoice.findById(invoice.id).lean())!;
    expect(saved.paidPaise).toBe(40000);
    expect(saved.payments).toHaveLength(1);
  });

  it('five payments of ₹200 at once on a ₹598 invoice: exactly two succeed', async () => {
    const invoice = (await createInvoice(fx, (await makeAppointment(fx))._id)).body;
    const results = await Promise.all(Array.from({ length: 5 }, () => pay(fx, invoice.id, 'cash', 20000)));
    expect(results.filter((r) => r.status === 200)).toHaveLength(2);
    expect(results.filter((r) => r.status === 400)).toHaveLength(3);
    const saved = (await Invoice.findById(invoice.id).lean())!;
    expect(saved.paidPaise).toBe(40000);
    expect(saved.payments).toHaveLength(2);
    expect(saved.status).toBe('draft');
  });
});

describe('voiding', () => {
  it('refuses to void an invoice with a payment', async () => {
    const invoice = (await createInvoice(fx, (await makeAppointment(fx))._id)).body;
    await pay(fx, invoice.id, 'cash', 100);
    const r = await http().post(inv(fx, `/${invoice.id}/void`)).set(bearer(fx.owner.token));
    expect(r.status).toBe(400);
    expect((await Invoice.findById(invoice.id).lean())!.status).toBe('draft');
  });

  it('voids an unpaid invoice, frees the booking, refuses payments, and allows billing again', async () => {
    const a = await makeAppointment(fx);
    const invoice = (await createInvoice(fx, a._id)).body;
    const r = await http().post(inv(fx, `/${invoice.id}/void`)).set(bearer(fx.owner.token));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: invoice.id, status: 'void', appointmentId: String(a._id) });
    expect((await Appointment.findById(a._id).lean())!.invoiceId).toBeNull();
    // voiding again is harmless
    expect((await http().post(inv(fx, `/${invoice.id}/void`)).set(bearer(fx.owner.token))).body.status).toBe('void');
    expect((await pay(fx, invoice.id, 'cash', 100)).status).toBe(400);

    const again = await createInvoice(fx, a._id);
    expect(again.status).toBe(201);
    expect(again.body.id).not.toBe(invoice.id);
    expect(again.body.number).not.toBe(invoice.number);
    expect(String((await Appointment.findById(a._id).lean())!.invoiceId)).toBe(again.body.id);
  });
});

describe('reading invoices', () => {
  it('lists newest first, filtered by IST day and status; reads one; 404 for other salons', async () => {
    const s = await makeSalonFixture();
    freezeTime('2026-12-21T19:00:00Z'); // 22 Dec 00:30 IST
    const late = (await createInvoice(s, (await makeAppointment(s))._id)).body;
    freezeTime('2026-12-21T05:00:00Z'); // 21 Dec 10:30 IST
    const early = (await createInvoice(s, (await makeAppointment(s))._id)).body;
    freezeTime('2026-12-21T08:00:00Z');
    const voided = (await createInvoice(s, (await makeAppointment(s))._id)).body;
    await http().post(inv(s, `/${voided.id}/void`)).set(bearer(s.owner.token));

    const all = await http().get(inv(s)).set(bearer(s.owner.token));
    expect(all.status).toBe(200);
    expect(all.body.map((i: { id: string }) => i.id)).toEqual([late.id, voided.id, early.id]);
    const day = await http().get(inv(s, '?date=2026-12-21')).set(bearer(s.owner.token));
    expect(day.body.map((i: { id: string }) => i.id)).toEqual([voided.id, early.id]);
    const drafts = await http().get(inv(s, '?date=2026-12-21&status=draft')).set(bearer(s.owner.token));
    expect(drafts.body.map((i: { id: string }) => i.id)).toEqual([early.id]);
    expect((await http().get(inv(s, '?date=2026-13-01')).set(bearer(s.owner.token))).status).toBe(400);

    const one = await http().get(inv(s, `/${early.id}`)).set(bearer(s.owner.token));
    expect(one.status).toBe(200);
    expect(one.body).toEqual(early);
    expect((await http().get(inv(fx, `/${early.id}`)).set(bearer(fx.owner.token))).status).toBe(404);
  });
});

describe('billing access control', () => {
  it('401 without a token; 403 for staff, customers and other owners', async () => {
    const customer = await makeCustomer();
    const invoice = (await createInvoice(fx, (await makeAppointment(fx))._id)).body;
    const routes = [
      ['post', inv(fx)],
      ['get', inv(fx)],
      ['get', inv(fx, `/${invoice.id}`)],
      ['post', inv(fx, `/${invoice.id}/payments`)],
      ['post', inv(fx, `/${invoice.id}/void`)],
      ['get', `/api/v1/biz/salons/${fx.salonId}/analytics/summary`],
    ] as const;
    for (const [method, path] of routes) {
      expect((await http()[method](path)).status).toBe(401);
      for (const token of [fx.staffToken, customer.token, other.owner.token]) {
        expect((await http()[method](path).set(bearer(token)).send({ method: 'cash', amountPaise: 100 })).status).toBe(403);
      }
    }
    expect((await Invoice.findById(invoice.id).lean())!).toMatchObject({ status: 'draft', paidPaise: 0 });
  });
});

describe('premium analytics', () => {
  const summary = (s: SalonFixture, qs = '') => http().get(`/api/v1/biz/salons/${s.salonId}/analytics/summary${qs}`).set(bearer(s.owner.token));
  const features = { maxStaff: 10, maxServices: 100, onlineBooking: true, whatsappReminders: false, featuredSlots: 0 };

  it('is 403 without a plan, and 403 on a plan without premiumAnalytics', async () => {
    const noPlan = await makeSalonFixture();
    const r = await summary(noPlan);
    expect(r.status).toBe(403);
    expect(r.body.error).toEqual({ code: 'FORBIDDEN', message: 'Premium analytics is part of a paid plan' });

    const free = await Plan.create({ code: 'free-a', name: 'Free', pricePaise: 0, period: 'monthly', features: { ...features, premiumAnalytics: false } });
    const onFree = await makeSalonFixture();
    await Salon.updateOne({ _id: onFree.salonId }, { $set: { 'subscription.planId': free._id } });
    expect((await summary(onFree)).status).toBe(403);
  });

  it('summarises completed bookings over the last 30 IST days when the plan has the feature', async () => {
    const pro = await Plan.create({ code: 'pro-a', name: 'Pro', pricePaise: 99900, period: 'monthly', features: { ...features, premiumAnalytics: true } });
    const s = await makeSalonFixture();
    await Salon.updateOne({ _id: s.salonId }, { $set: { 'subscription.planId': pro._id } });
    const haircut = { serviceId: s.services.haircut, name: 'Haircut', durationMin: 45, pricePaise: 39900 };
    const facial = { serviceId: s.services.facial, name: 'Facial', durationMin: 50, pricePaise: 79900 };
    await makeAppointment(s, { status: 'completed', source: 'online', startAt: ist('2026-12-18', '11:00') }); // haircut + beard 59800
    await makeAppointment(s, { status: 'completed', source: 'walkin', startAt: ist('2026-12-18', '11:30'), items: [haircut] });
    await makeAppointment(s, { status: 'completed', source: 'online', startAt: ist('2026-12-19', '17:00'), items: [facial] });
    await makeAppointment(s, { status: 'cancelled', source: 'online', startAt: ist('2026-12-19', '18:00'), items: [facial] });
    await makeAppointment(s, { status: 'confirmed', source: 'online', startAt: ist('2026-12-20', '18:00'), items: [facial] });
    await makeAppointment(s, { status: 'completed', source: 'online', startAt: ist('2026-10-01', '12:00'), items: [haircut] });
    freezeTime('2026-12-20T12:00:00Z');

    const r = await summary(s);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      from: '2026-11-21',
      to: '2026-12-20',
      revenuePaise: 59800 + 39900 + 79900,
      completedCount: 3,
      onlineSharePct: 66.7,
      topServices: [
        { name: 'Haircut', count: 2, revenuePaise: 79800 },
        { name: 'Facial', count: 1, revenuePaise: 79900 },
        { name: 'Beard trim', count: 1, revenuePaise: 19900 },
      ],
      busiestHours: [
        { hour: 11, count: 2 },
        { hour: 17, count: 1 },
      ],
    });
    expect(r.body.revenueByDay).toHaveLength(30);
    expect(r.body.revenueByDay[0]).toEqual({ date: '2026-11-21', revenuePaise: 0, count: 0 });
    expect(r.body.revenueByDay.find((d: { date: string }) => d.date === '2026-12-18')).toEqual({ date: '2026-12-18', revenuePaise: 99700, count: 2 });
    expect(r.body.revenueByDay.find((d: { date: string }) => d.date === '2026-12-19')).toEqual({ date: '2026-12-19', revenuePaise: 79900, count: 1 });

    const oct = await summary(s, '?from=2026-10-01&to=2026-10-01');
    expect(oct.body).toMatchObject({ completedCount: 1, revenuePaise: 39900, onlineSharePct: 100, revenueByDay: [{ date: '2026-10-01', revenuePaise: 39900, count: 1 }] });
    expect((await summary(s, '?from=2026-12-10&to=2026-12-01')).status).toBe(400);
    expect((await summary(s, '?from=2025-01-01&to=2026-12-01')).status).toBe(400);
    expect((await summary(s, '?from=yesterday')).status).toBe(400);
  });
});
