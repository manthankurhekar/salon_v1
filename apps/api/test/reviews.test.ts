import type { AppointmentStatus } from '@salonos/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Appointment, Review, Salon, User } from '../src/models';
import { bearer, freezeTime, http, ist, makeCustomer, makeSalonFixture, type SalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

async function makeVisit(fx: SalonFixture, userId: string | null, status: AppointmentStatus = 'completed') {
  const startAt = new Date(ist('2026-12-18', '11:00'));
  return Appointment.create({
    salonId: fx.salonId,
    stylistId: fx.stylists.meera,
    source: 'online',
    status,
    customer: { name: 'Aarav K.', phone: '+919876500001', userId },
    items: [{ serviceId: fx.services.facial, name: 'Facial', durationMin: 50, pricePaise: 79900 }],
    startAt,
    endAt: new Date(startAt.getTime() + 50 * 60_000),
    blockEndAt: new Date(startAt.getTime() + 60 * 60_000),
    totalDurationMin: 50,
    subtotalPaise: 79900,
    totalPaise: 79900,
  });
}

const review = (token: string, appointmentId: unknown, body: object) =>
  http().post(`/api/v1/me/bookings/${String(appointmentId)}/review`).set(bearer(token)).send(body);

let fx: SalonFixture;
let me: Awaited<ReturnType<typeof makeCustomer>>;

beforeAll(async () => {
  fx = await makeSalonFixture();
  me = await makeCustomer({ name: 'Aarav K.' });
});

describe('POST /me/bookings/:id/review', () => {
  it('reviews a completed visit once and updates the salon rating', async () => {
    freezeTime('2026-12-19T10:00:00Z');
    const visit = await makeVisit(fx, me.id);
    const r = await review(me.token, visit._id, { rating: 4, text: '  Lovely facial  ' });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({ id: expect.any(String), rating: 4, text: 'Lovely facial', authorName: 'Aarav K.', createdAt: '2026-12-19T10:00:00.000Z' });
    expect((await Appointment.findById(visit._id).lean())!.reviewed).toBe(true);
    expect(await Salon.findById(fx.salonId).select('ratingAvg ratingCount').lean()).toMatchObject({ ratingAvg: 4, ratingCount: 1 });
    const saved = (await Review.findById(r.body.id).lean())!;
    expect(String(saved.salonId)).toBe(fx.salonId);
    expect(String(saved.userId)).toBe(me.id);

    const again = await review(me.token, visit._id, { rating: 5 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CONFLICT');
    expect(await Review.countDocuments({ appointmentId: visit._id })).toBe(1);
  });

  it('keeps the average to one decimal across reviews', async () => {
    await review(me.token, (await makeVisit(fx, me.id))._id, { rating: 5 }); // (4 + 5) / 2 = 4.5
    expect(await Salon.findById(fx.salonId).select('ratingAvg ratingCount').lean()).toMatchObject({ ratingAvg: 4.5, ratingCount: 2 });
    const r = await review(me.token, (await makeVisit(fx, me.id))._id, { rating: 4 }); // 13 / 3 = 4.333…
    expect(r.body.text).toBeNull();
    expect(await Salon.findById(fx.salonId).select('ratingAvg ratingCount').lean()).toMatchObject({ ratingAvg: 4.3, ratingCount: 3 });
  });

  it('only one of two parallel taps wins', async () => {
    const s = await makeSalonFixture();
    const visit = await makeVisit(s, me.id);
    const results = await Promise.all([review(me.token, visit._id, { rating: 5 }), review(me.token, visit._id, { rating: 1 })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await Review.countDocuments({ appointmentId: visit._id })).toBe(1);
    expect(await Salon.findById(s.salonId).select('ratingCount').lean()).toMatchObject({ ratingCount: 1 });
  });

  it('needs a completed visit (409) that belongs to you (404)', async () => {
    const upcoming = await makeVisit(fx, me.id, 'confirmed');
    const r = await review(me.token, upcoming._id, { rating: 5 });
    expect(r.status).toBe(409);
    expect((await Appointment.findById(upcoming._id).lean())!.reviewed).toBe(false);

    const someoneElse = await makeCustomer();
    const theirs = await makeVisit(fx, someoneElse.id);
    expect((await review(me.token, theirs._id, { rating: 5 })).status).toBe(404);
    const walkin = await makeVisit(fx, null);
    expect((await review(me.token, walkin._id, { rating: 5 })).status).toBe(404);
    expect((await review(me.token, '0123456789abcdef01234567', { rating: 5 })).status).toBe(404);
  });

  it('uses "Customer" when the user has no name', async () => {
    const nameless = await makeCustomer();
    await User.updateOne({ _id: nameless.id }, { $set: { name: '' } });
    const r = await review(nameless.token, (await makeVisit(fx, nameless.id))._id, { rating: 3 });
    expect(r.status).toBe(201);
    expect(r.body.authorName).toBe('Customer');
  });

  it('validates the body', async () => {
    const visit = await makeVisit(fx, me.id);
    for (const body of [{ rating: 6 }, { rating: 0 }, { rating: 4.5 }, {}, { rating: 5, salonId: fx.salonId }, { rating: 5, text: 'x'.repeat(1001) }]) {
      const r = await review(me.token, visit._id, body);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect((await review(me.token, 'abc', { rating: 5 })).status).toBe(400);
  });

  it('is for customers only: 401 without a token, 403 for owners and staff', async () => {
    const visit = await makeVisit(fx, me.id);
    expect((await http().post(`/api/v1/me/bookings/${String(visit._id)}/review`).send({ rating: 5 })).status).toBe(401);
    expect((await review(fx.owner.token, visit._id, { rating: 5 })).status).toBe(403);
    expect((await review(fx.staffToken, visit._id, { rating: 5 })).status).toBe(403);
    expect(await Review.countDocuments({ appointmentId: visit._id })).toBe(0);
  });
});
