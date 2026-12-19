import type { AppointmentStatus } from '@salonos/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Appointment, SalonCustomer } from '../src/models';
import { bearer, http, ist, makeCustomer, makeSalonFixture, type SalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

async function makeAppointment(fx: SalonFixture, o: { salonCustomerId: string; name: string; startAt: string; status?: AppointmentStatus }) {
  const startAt = new Date(o.startAt);
  return Appointment.create({
    salonId: fx.salonId,
    stylistId: fx.stylists.rohan,
    source: 'walkin',
    status: o.status ?? 'completed',
    customer: { salonCustomerId: o.salonCustomerId, name: o.name, phone: null },
    items: [{ serviceId: fx.services.haircut, name: 'Haircut', durationMin: 45, pricePaise: 39900 }],
    startAt,
    endAt: new Date(startAt.getTime() + 45 * 60_000),
    blockEndAt: new Date(startAt.getTime() + 45 * 60_000),
    totalDurationMin: 45,
    subtotalPaise: 39900,
    totalPaise: 39900,
  });
}

const url = (fx: SalonFixture, rest = '') => `/api/v1/biz/salons/${fx.salonId}/customers${rest}`;

let fx: SalonFixture;
let other: SalonFixture;
const ids = { aarav: '', neha: '', ravi: '', otherClient: '' };

beforeAll(async () => {
  fx = await makeSalonFixture();
  other = await makeSalonFixture();
  const docs = await SalonCustomer.create([
    { salonId: fx.salonId, name: 'Aarav K.', phone: '+919876500001', visits: 3, lastVisitAt: new Date(ist('2026-12-10', '11:00')), totalSpentPaise: 119700 },
    { salonId: fx.salonId, name: 'Neha R.', phone: '+919812300002', visits: 1, lastVisitAt: new Date(ist('2026-12-15', '12:00')), totalSpentPaise: 39900 },
    { salonId: fx.salonId, name: 'Ravi (walk-in)', visits: 0 },
    { salonId: other.salonId, name: 'Other Salon Client', phone: '+919876500001', visits: 1 },
  ]);
  const [aarav, neha, ravi, otherClient] = docs.map((d) => String(d._id));
  Object.assign(ids, { aarav, neha, ravi, otherClient });
});

describe('GET /biz/salons/:salonId/customers', () => {
  it('lists the salon clients newest visit first, never-visited last, and only this salon', async () => {
    const r = await http().get(url(fx)).set(bearer(fx.owner.token));
    expect(r.status).toBe(200);
    expect(r.body.items.map((c: { name: string }) => c.name)).toEqual(['Neha R.', 'Aarav K.', 'Ravi (walk-in)']);
    expect(r.body.nextCursor).toBeNull();
    expect(r.body.items[1]).toEqual({
      id: ids.aarav,
      name: 'Aarav K.',
      phone: '+919876500001',
      userId: null,
      visits: 3,
      lastVisitAt: ist('2026-12-10', '11:00'),
      totalSpentPaise: 119700,
      notes: null,
    });
    expect(r.body.items[2]).toMatchObject({ phone: null, lastVisitAt: null });
  });

  it('pages with limit and cursor', async () => {
    const p1 = await http().get(url(fx, '?limit=2')).set(bearer(fx.owner.token));
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body.nextCursor).toBe(2);
    const p2 = await http().get(url(fx, '?limit=2&cursor=2')).set(bearer(fx.owner.token));
    expect(p2.body.items.map((c: { name: string }) => c.name)).toEqual(['Ravi (walk-in)']);
    expect(p2.body.nextCursor).toBeNull();
  });

  it('searches the name (any case) and the phone digits', async () => {
    const byName = await http().get(url(fx, '?q=AARAV')).set(bearer(fx.owner.token));
    expect(byName.body.items.map((c: { id: string }) => c.id)).toEqual([ids.aarav]);
    const byPhone = await http().get(url(fx, `?q=${encodeURIComponent('98123')}`)).set(bearer(fx.owner.token));
    expect(byPhone.body.items.map((c: { id: string }) => c.id)).toEqual([ids.neha]);
    const byFullPhone = await http().get(url(fx, `?q=${encodeURIComponent('+91 98765 00001')}`)).set(bearer(fx.owner.token));
    expect(byFullPhone.body.items.map((c: { id: string }) => c.id)).toEqual([ids.aarav]);
  });

  it('treats regex characters in q as plain text ("a.*" does not match everything)', async () => {
    const r = await http().get(url(fx, `?q=${encodeURIComponent('a.*')}`)).set(bearer(fx.owner.token));
    expect(r.status).toBe(200);
    expect(r.body.items).toEqual([]);
    const bad = await http().get(url(fx, `?q=${encodeURIComponent('[')}`)).set(bearer(fx.owner.token)); // invalid regex if not escaped
    expect(bad.status).toBe(200);
    expect(bad.body.items).toEqual([]);
    const literal = await http().get(url(fx, `?q=${encodeURIComponent('(walk')}`)).set(bearer(fx.owner.token));
    expect(literal.body.items.map((c: { id: string }) => c.id)).toEqual([ids.ravi]);
  });

  it('validates the query', async () => {
    const r = await http().get(url(fx, '?limit=0')).set(bearer(fx.owner.token));
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /biz/salons/:salonId/customers/:id', () => {
  it('returns the client with their visits at this salon, newest first', async () => {
    await makeAppointment(fx, { salonCustomerId: ids.aarav, name: 'Aarav K.', startAt: ist('2026-12-01', '11:00') });
    await makeAppointment(fx, { salonCustomerId: ids.aarav, name: 'Aarav K.', startAt: ist('2026-12-10', '11:00') });
    await makeAppointment(fx, { salonCustomerId: ids.neha, name: 'Neha R.', startAt: ist('2026-12-15', '12:00') });
    const r = await http().get(url(fx, `/${ids.aarav}`)).set(bearer(fx.owner.token));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: ids.aarav, name: 'Aarav K.', visits: 3 });
    expect(r.body.appointments.map((a: { startAt: string }) => a.startAt)).toEqual([ist('2026-12-10', '11:00'), ist('2026-12-01', '11:00')]);
    expect(r.body.appointments[0]).toMatchObject({ stylistName: 'Rohan', salonName: 'Luxe & Co. Studio', customer: { salonCustomerId: ids.aarav } });
  });

  it("gives 404 for another salon's client and for unknown ids", async () => {
    const r = await http().get(url(fx, `/${ids.otherClient}`)).set(bearer(fx.owner.token));
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('NOT_FOUND');
    expect((await http().get(url(fx, '/0123456789abcdef01234567')).set(bearer(fx.owner.token))).status).toBe(404);
    expect((await http().get(url(fx, '/not-an-id')).set(bearer(fx.owner.token))).status).toBe(400);
  });
});

describe('PATCH /biz/salons/:salonId/customers/:id', () => {
  it('changes the name and notes; empty notes clears them', async () => {
    const r = await http().patch(url(fx, `/${ids.neha}`)).set(bearer(fx.owner.token)).send({ name: 'Neha Rao', notes: 'Prefers Meera' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: ids.neha, name: 'Neha Rao', notes: 'Prefers Meera', phone: '+919812300002' });
    const cleared = await http().patch(url(fx, `/${ids.neha}`)).set(bearer(fx.owner.token)).send({ notes: '' });
    expect(cleared.body).toMatchObject({ name: 'Neha Rao', notes: null });
  });

  it('rejects unknown fields and other salons', async () => {
    const bad = await http().patch(url(fx, `/${ids.neha}`)).set(bearer(fx.owner.token)).send({ visits: 100 });
    expect(bad.status).toBe(400);
    const otherSalon = await http().patch(url(fx, `/${ids.otherClient}`)).set(bearer(fx.owner.token)).send({ notes: 'x' });
    expect(otherSalon.status).toBe(404);
    expect((await SalonCustomer.findById(ids.otherClient).lean())!.notes).toBeNull();
  });
});

describe('customers access control', () => {
  it('needs a login (401) and the owner of THIS salon (403 for staff, customers and other owners)', async () => {
    const customer = await makeCustomer();
    const paths = [
      ['get', url(fx)],
      ['get', url(fx, `/${ids.aarav}`)],
      ['patch', url(fx, `/${ids.aarav}`)],
    ] as const;
    for (const [method, path] of paths) {
      expect((await http()[method](path).send({ notes: 'x' })).status).toBe(401);
      expect((await http()[method](path).set(bearer(fx.staffToken)).send({ notes: 'x' })).status).toBe(403);
      expect((await http()[method](path).set(bearer(customer.token)).send({ notes: 'x' })).status).toBe(403);
      expect((await http()[method](path).set(bearer(other.owner.token)).send({ notes: 'x' })).status).toBe(403);
    }
    expect((await SalonCustomer.findById(ids.aarav).lean())!.notes).toBeNull();
  });
});
