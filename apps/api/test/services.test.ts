import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Plan, Salon, Service } from '../src/models';
import { bearer, http, makeCustomer, makeSalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

const derived = async (salonId: string) => {
  const s = await Salon.findById(salonId).select('priceFromPaise categories searchKeywords').lean();
  return { priceFromPaise: s!.priceFromPaise, categories: s!.categories, searchKeywords: s!.searchKeywords };
};

describe('services access', () => {
  it('401 without a token, 403 for customers and other owners; staff may only read', async () => {
    const a = await makeSalonFixture();
    const b = await makeSalonFixture();
    const customer = await makeCustomer();
    const url = `/api/v1/biz/salons/${a.salonId}/services`;
    const body = { name: 'Kids cut', category: 'Haircut', durationMin: 30, pricePaise: 9900 };
    expect((await http().get(url)).status).toBe(401);
    expect((await http().post(url).send(body)).status).toBe(401);
    expect((await http().get(url).set(bearer(customer.token))).status).toBe(403);
    expect((await http().get(url).set(bearer(b.owner.token))).status).toBe(403);
    expect((await http().get(url).set(bearer(b.staffToken))).status).toBe(403);
    expect((await http().post(url).set(bearer(b.owner.token)).send(body)).status).toBe(403);
    expect((await http().post(url).set(bearer(a.staffToken)).send(body)).status).toBe(403);
    expect((await http().patch(`${url}/${a.services.haircut}`).set(bearer(a.staffToken)).send({ pricePaise: 1 })).status).toBe(403);
    expect((await http().delete(`${url}/${a.services.haircut}`).set(bearer(a.staffToken))).status).toBe(403);
    expect((await http().get(url).set(bearer(a.staffToken))).status).toBe(200);
    // another salon's service id under my salon → 404
    expect((await http().patch(`${url}/${b.services.haircut}`).set(bearer(a.owner.token)).send({ pricePaise: 1 })).status).toBe(404);
  });
});

describe('services CRUD keeps the salon’s derived fields up to date', () => {
  it('create → 201, cheaper "From ₹", new keywords and categories; searchable straight away', async () => {
    const f = await makeSalonFixture();
    const r = await http()
      .post(`/api/v1/biz/salons/${f.salonId}/services`)
      .set(bearer(f.owner.token))
      .send({ name: 'Kids Cut', category: 'Grooming', durationMin: 30, pricePaise: 9900, gender: 'men', description: 'Under 12' });
    expect(r.status).toBe(201);
    expect(r.body).toEqual({
      id: expect.any(String),
      salonId: f.salonId,
      name: 'Kids Cut',
      category: 'Grooming',
      durationMin: 30,
      pricePaise: 9900,
      gender: 'men',
      description: 'Under 12',
      active: true,
      sortOrder: 5,
    });
    const d = await derived(f.salonId);
    expect(d.priceFromPaise).toBe(9900);
    expect(d.categories).toEqual(['Haircut', 'Beard', 'Facial', 'Hair Spa', 'Grooming']);
    expect(d.searchKeywords).toEqual(expect.arrayContaining(['luxe', 'co', 'studio', 'kids', 'cut', 'grooming']));
    const search = await http().get('/api/v1/salons').query({ q: 'kids' });
    expect(search.body.items.map((s: { id: string }) => s.id)).toContain(f.salonId);
  });

  it('update → price and name changes flow through; a PATCH without gender keeps the gender', async () => {
    const f = await makeSalonFixture();
    const url = `/api/v1/biz/salons/${f.salonId}/services`;
    const cheaper = await http().patch(`${url}/${f.services.beard}`).set(bearer(f.owner.token)).send({ pricePaise: 14900, name: 'Beard sculpt' });
    expect(cheaper.status).toBe(200);
    expect(cheaper.body).toMatchObject({ id: f.services.beard, name: 'Beard sculpt', pricePaise: 14900, gender: 'unisex' });
    const d = await derived(f.salonId);
    expect(d.priceFromPaise).toBe(14900);
    expect(d.searchKeywords).toContain('sculpt');
    expect(d.searchKeywords).not.toContain('trim');

    const women = await http().post(url).set(bearer(f.owner.token)).send({ name: 'Blow dry', category: 'Hair Styling', durationMin: 30, pricePaise: 49900, gender: 'women' });
    const patched = await http().patch(`${url}/${women.body.id}`).set(bearer(f.owner.token)).send({ pricePaise: 45900 });
    expect(patched.body).toMatchObject({ gender: 'women', pricePaise: 45900, category: 'Hair Styling' });
    expect((await http().patch(`${url}/${women.body.id}`).set(bearer(f.owner.token)).send({ gender: 'unisex' })).body.gender).toBe('unisex');
  });

  it('delete hides the service: owner still sees it, staff and customers don’t, derived fields drop it', async () => {
    const f = await makeSalonFixture();
    const url = `/api/v1/biz/salons/${f.salonId}/services`;
    expect((await http().delete(`${url}/${f.services.facial}`).set(bearer(f.owner.token))).status).toBe(204);
    let d = await derived(f.salonId);
    expect(d.categories).toEqual(['Haircut', 'Beard', 'Hair Spa']);
    expect(d.searchKeywords).not.toContain('facial');
    expect(d.priceFromPaise).toBe(19900);

    expect((await http().delete(`${url}/${f.services.beard}`).set(bearer(f.owner.token))).status).toBe(204);
    d = await derived(f.salonId);
    expect(d.priceFromPaise).toBe(39900);
    expect(d.categories).toEqual(['Haircut', 'Hair Spa']);
    expect((await Service.findById(f.services.beard).lean())!.active).toBe(false);

    const owner = await http().get(url).set(bearer(f.owner.token));
    expect(owner.body.map((s: { name: string; active: boolean }) => [s.name, s.active])).toEqual([
      ['Haircut', true],
      ['Beard trim', false],
      ['Facial', false],
      ['Hair spa', true],
    ]);
    const staff = await http().get(url).set(bearer(f.staffToken));
    expect(staff.body.map((s: { name: string }) => s.name)).toEqual(['Haircut', 'Hair spa']);
    const pub = await http().get(`/api/v1/salons/${f.slug}/services`);
    expect(pub.body.map((s: { name: string }) => s.name)).toEqual(['Haircut', 'Hair spa']);

    // turning it back on restores the derived fields
    await http().patch(`${url}/${f.services.beard}`).set(bearer(f.owner.token)).send({ active: true });
    expect((await derived(f.salonId)).priceFromPaise).toBe(19900);

    // hide all → no "From ₹", no categories
    for (const id of [f.services.haircut, f.services.beard, f.services.hairSpa]) await http().delete(`${url}/${id}`).set(bearer(f.owner.token));
    d = await derived(f.salonId);
    expect(d).toMatchObject({ priceFromPaise: null, categories: [] });
    expect(d.searchKeywords).toEqual(['luxe', 'co', 'studio']);
    expect((await http().delete(`${url}/${new Types.ObjectId()}`).set(bearer(f.owner.token))).status).toBe(404);
  });

  it('validates input', async () => {
    const f = await makeSalonFixture();
    const url = `/api/v1/biz/salons/${f.salonId}/services`;
    const ok = { name: 'Head massage', category: 'Grooming', durationMin: 20, pricePaise: 29900 };
    for (const body of [
      { ...ok, durationMin: 7 },
      { ...ok, pricePaise: 99.5 },
      { ...ok, category: 'Nails' },
      { ...ok, salonId: f.salonId },
      { ...ok, name: '' },
    ]) {
      expect((await http().post(url).set(bearer(f.owner.token)).send(body)).status).toBe(400);
    }
    expect((await http().patch(`${url}/${f.services.haircut}`).set(bearer(f.owner.token)).send({ pricePaise: -1 })).status).toBe(400);
  });
});

describe('plan limits', () => {
  it('refuses the service that would go over the plan, counting only active ones', async () => {
    const f = await makeSalonFixture();
    const plan = await Plan.create({ code: `svc-${Date.now()}`, name: 'Starter', pricePaise: 0, period: 'monthly', features: { maxStaff: 10, maxServices: 4 } });
    await Salon.updateOne({ _id: f.salonId }, { $set: { 'subscription.planId': plan._id } });
    const url = `/api/v1/biz/salons/${f.salonId}/services`;
    const body = { name: 'Head massage', category: 'Grooming', durationMin: 20, pricePaise: 29900 };

    const over = await http().post(url).set(bearer(f.owner.token)).send(body);
    expect(over.status).toBe(403);
    expect(over.body.error.message).toMatch(/up to 4/);

    await http().delete(`${url}/${f.services.facial}`).set(bearer(f.owner.token));
    expect((await http().post(url).set(bearer(f.owner.token)).send(body)).status).toBe(201);
    // re-activating the hidden one would make 5
    expect((await http().patch(`${url}/${f.services.facial}`).set(bearer(f.owner.token)).send({ active: true })).status).toBe(403);
  });
});
