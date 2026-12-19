import { addMinutes, type AppointmentStatus } from '@salonos/shared';
import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Appointment, Plan, Salon, Staff, User } from '../src/models';
import { bearer, freezeTime, http, ist, makeCustomer, makeSalonFixture, uniquePhone, type SalonFixture } from './helpers';

afterEach(() => vi.restoreAllMocks());

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];
const fullWeek = () => ALL_WEEK.map((day) => ({ day, start: '10:00', end: '21:00', off: false }));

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

describe('staff access', () => {
  it('401 without a token, 403 for customers and other owners; staff can’t change anything', async () => {
    const a = await makeSalonFixture();
    const b = await makeSalonFixture();
    const customer = await makeCustomer();
    const url = `/api/v1/biz/salons/${a.salonId}/staff`;
    const rohan = `${url}/${a.stylists.rohan}`;
    expect((await http().get(url)).status).toBe(401);
    expect((await http().get(url).set(bearer(customer.token))).status).toBe(403);
    expect((await http().get(url).set(bearer(b.owner.token))).status).toBe(403);
    expect((await http().get(rohan).set(bearer(b.staffToken))).status).toBe(403);
    expect((await http().post(url).set(bearer(b.owner.token)).send({ name: 'X' })).status).toBe(403);
    // Rohan's own staff login can't edit, even himself
    expect((await http().post(url).set(bearer(a.staffToken)).send({ name: 'X' })).status).toBe(403);
    expect((await http().patch(rohan).set(bearer(a.staffToken)).send({ title: 'Boss' })).status).toBe(403);
    expect((await http().put(`${rohan}/schedule`).set(bearer(a.staffToken)).send({ workingHours: fullWeek(), breaks: [] })).status).toBe(403);
    expect((await http().post(`${rohan}/time-off`).set(bearer(a.staffToken)).send({ from: '2027-01-02', to: '2027-01-02' })).status).toBe(403);
    expect((await http().post(`${rohan}/login`).set(bearer(a.staffToken)).send({ phone: uniquePhone(), tempPassword: 'temp-pass-1' })).status).toBe(403);
    expect((await http().delete(rohan).set(bearer(a.staffToken))).status).toBe(403);
    // another salon's stylist id under my salon → 404
    expect((await http().get(`${url}/${b.stylists.meera}`).set(bearer(a.owner.token))).status).toBe(404);
  });

  it('a staff login only ever sees its own stylist record', async () => {
    const f = await makeSalonFixture();
    const url = `/api/v1/biz/salons/${f.salonId}/staff`;
    const list = await http().get(url).set(bearer(f.staffToken));
    expect(list.status).toBe(200);
    expect(list.body.map((s: { id: string }) => s.id)).toEqual([f.stylists.rohan]);
    expect((await http().get(`${url}/${f.stylists.rohan}`).set(bearer(f.staffToken))).body.name).toBe('Rohan');
    expect((await http().get(`${url}/${f.stylists.meera}`).set(bearer(f.staffToken))).status).toBe(403);

    const owner = await http().get(url).set(bearer(f.owner.token));
    expect(owner.body.map((s: { name: string }) => s.name)).toEqual(['Rohan', 'Meera', 'Imran']);
    expect(owner.body[0]).toEqual({
      id: f.stylists.rohan,
      name: 'Rohan',
      initials: 'R',
      title: null,
      serviceIds: [f.services.haircut, f.services.beard],
      salonId: f.salonId,
      userId: f.staffUserId,
      phone: null,
      workingHours: fullWeek(),
      breaks: [],
      timeOff: [],
      active: true,
      displayOrder: 1,
      hasLogin: true,
    });
  });
});

describe('create and edit staff', () => {
  it('sets initials, copies salon hours (closed day → off) and checks services belong to this salon', async () => {
    const f = await makeSalonFixture();
    const other = await makeSalonFixture();
    await Salon.updateOne({ _id: f.salonId }, { $set: { 'openingHours.2': { day: 2, open: '10:00', close: '21:00', closed: true }, 'openingHours.0.close': '18:00' } });
    const url = `/api/v1/biz/salons/${f.salonId}/staff`;

    const r = await http()
      .post(url)
      .set(bearer(f.owner.token))
      .send({ name: 'Kavya Nair', title: 'Senior stylist', phone: '98765 43210', serviceIds: [f.services.haircut, f.services.facial, f.services.haircut] });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({
      name: 'Kavya Nair',
      initials: 'KN',
      title: 'Senior stylist',
      phone: '+919876543210',
      serviceIds: [f.services.haircut, f.services.facial],
      userId: null,
      hasLogin: false,
      active: true,
      displayOrder: 4,
      breaks: [],
      timeOff: [],
    });
    expect(r.body.workingHours[0]).toEqual({ day: 0, start: '10:00', end: '18:00', off: false });
    expect(r.body.workingHours[2]).toMatchObject({ day: 2, off: true });
    expect(r.body.workingHours.filter((d: { off: boolean }) => d.off)).toHaveLength(1);

    const wrong = await http().post(url).set(bearer(f.owner.token)).send({ name: 'Zed', serviceIds: [other.services.haircut] });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('VALIDATION_ERROR');
    expect((await http().post(url).set(bearer(f.owner.token)).send({ name: 'Zed', serviceIds: [String(new Types.ObjectId())] })).status).toBe(400);
    expect((await http().patch(`${url}/${r.body.id}`).set(bearer(f.owner.token)).send({ serviceIds: [other.services.beard] })).status).toBe(400);
    expect((await http().post(url).set(bearer(f.owner.token)).send({ name: 'Zed', phone: '12345' })).status).toBe(400);

    const edited = await http().patch(`${url}/${r.body.id}`).set(bearer(f.owner.token)).send({ name: 'Kavya Rao', serviceIds: [f.services.hairSpa], displayOrder: 0 });
    expect(edited.status).toBe(200);
    expect(edited.body).toMatchObject({ name: 'Kavya Rao', initials: 'KR', serviceIds: [f.services.hairSpa], displayOrder: 0 });
  });

  it('linkToMe links the owner as a stylist, only once', async () => {
    const f = await makeSalonFixture();
    const url = `/api/v1/biz/salons/${f.salonId}/staff`;
    const r = await http().post(url).set(bearer(f.owner.token)).send({ name: 'Priya Sharma', linkToMe: true, serviceIds: [f.services.facial] });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ userId: f.owner.id, hasLogin: true, phone: f.owner.user.phone, initials: 'PS' });
    const again = await http().post(url).set(bearer(f.owner.token)).send({ name: 'Priya again', linkToMe: true });
    expect(again.status).toBe(409);
  });

  it('refuses to deactivate a stylist with upcoming bookings (409 with the list), then allows it', async () => {
    const f = await makeSalonFixture();
    freezeTime(ist('2026-12-19', '12:00'));
    const url = `/api/v1/biz/salons/${f.salonId}/staff/${f.stylists.meera}`;
    const appt = await appointment(f, f.stylists.meera, ist('2026-12-22', '11:00'), { name: 'Tara' });
    await appointment(f, f.stylists.meera, ist('2026-12-18', '11:00'), { status: 'completed' });

    const r = await http().patch(url).set(bearer(f.owner.token)).send({ active: false });
    expect(r.status).toBe(409);
    expect(r.body.error.details).toEqual({
      appointments: [{ appointmentId: String(appt._id), startAt: ist('2026-12-22', '11:00'), customerName: 'Tara', stylistName: 'Meera' }],
    });
    expect((await http().delete(url).set(bearer(f.owner.token))).status).toBe(409);
    expect((await Staff.findById(f.stylists.meera).lean())!.active).toBe(true);

    await Appointment.updateOne({ _id: appt._id }, { $set: { status: 'cancelled' } });
    expect((await http().delete(url).set(bearer(f.owner.token))).status).toBe(204);
    expect((await http().get(url).set(bearer(f.owner.token))).body.active).toBe(false);
    const pub = await http().get(`/api/v1/salons/${f.slug}/staff`);
    expect(pub.body.map((s: { name: string }) => s.name)).toEqual(['Rohan', 'Imran']);
  });
});

describe('schedule and time off report clashes, never cancel', () => {
  it('PUT schedule lists bookings on a new day off, outside hours, or over a new break', async () => {
    const f = await makeSalonFixture();
    freezeTime(ist('2026-12-19', '12:00')); // Saturday
    const sunday = await appointment(f, f.stylists.rohan, ist('2026-12-20', '11:00'), { name: 'Neha' });
    const lunch = await appointment(f, f.stylists.rohan, ist('2026-12-21', '13:45'), { minutes: 30, name: 'Kabir' });
    const evening = await appointment(f, f.stylists.rohan, ist('2026-12-22', '18:30'), { name: 'Dev' });
    await appointment(f, f.stylists.rohan, ist('2026-12-21', '11:00')); // fine
    await appointment(f, f.stylists.meera, ist('2026-12-20', '11:00')); // other stylist
    const url = `/api/v1/biz/salons/${f.salonId}/staff/${f.stylists.rohan}/schedule`;

    const workingHours = fullWeek().map((d) => (d.day === 0 ? { ...d, off: true } : d.day === 2 ? { ...d, end: '19:00' } : d));
    const breaks = [{ days: [1, 2, 3, 4, 5, 6], start: '14:00', end: '14:30', label: 'Lunch' }];
    const r = await http().put(url).set(bearer(f.owner.token)).send({ workingHours, breaks });
    expect(r.status).toBe(200);
    expect(r.body.staff).toMatchObject({ id: f.stylists.rohan, workingHours, breaks });
    expect(r.body.clashes).toEqual([
      { appointmentId: String(sunday._id), startAt: ist('2026-12-20', '11:00'), customerName: 'Neha', stylistName: 'Rohan' },
      { appointmentId: String(lunch._id), startAt: ist('2026-12-21', '13:45'), customerName: 'Kabir', stylistName: 'Rohan' },
      { appointmentId: String(evening._id), startAt: ist('2026-12-22', '18:30'), customerName: 'Dev', stylistName: 'Rohan' },
    ]);
    expect((await Appointment.findById(sunday._id).lean())!.status).toBe('confirmed');

    const breakLabelDefault = await http()
      .put(url)
      .set(bearer(f.owner.token))
      .send({ workingHours: fullWeek(), breaks: [{ days: [3], start: '16:00', end: '16:15' }] });
    expect(breakLabelDefault.body.clashes).toEqual([]);
    expect(breakLabelDefault.body.staff.breaks).toEqual([{ days: [3], start: '16:00', end: '16:15', label: 'Break' }]);

    expect((await http().put(url).set(bearer(f.owner.token)).send({ workingHours: fullWeek().slice(1), breaks: [] })).status).toBe(400);
    expect((await http().put(url).set(bearer(f.owner.token)).send({ workingHours: fullWeek(), breaks: [{ days: [1], start: '15:00', end: '14:00' }] })).status).toBe(400);
  });

  it('time off: add (with clashes), list, remove', async () => {
    const f = await makeSalonFixture();
    freezeTime(ist('2026-12-19', '12:00'));
    const appt = await appointment(f, f.stylists.imran, ist('2026-12-24', '16:00'), { status: 'pending', name: 'Ria' });
    const base = `/api/v1/biz/salons/${f.salonId}/staff/${f.stylists.imran}/time-off`;

    const r = await http().post(base).set(bearer(f.owner.token)).send({ from: '2026-12-23', to: '2026-12-25', reason: 'Wedding' });
    expect(r.status).toBe(200);
    expect(r.body.staff.timeOff).toEqual([{ id: expect.any(String), from: '2026-12-23', to: '2026-12-25', reason: 'Wedding' }]);
    expect(r.body.clashes).toEqual([{ appointmentId: String(appt._id), startAt: ist('2026-12-24', '16:00'), customerName: 'Ria', stylistName: 'Imran' }]);

    expect((await http().post(base).set(bearer(f.owner.token)).send({ from: '2026-12-25', to: '2026-12-23' })).status).toBe(400);
    expect((await http().post(base).set(bearer(f.owner.token)).send({ from: '2026-12-10', to: '2026-12-12' })).status).toBe(400);

    const id = r.body.staff.timeOff[0].id as string;
    const del = await http().delete(`${base}/${id}`).set(bearer(f.owner.token));
    expect(del.status).toBe(200);
    expect(del.body.timeOff).toEqual([]);
    expect((await http().delete(`${base}/${id}`).set(bearer(f.owner.token))).status).toBe(404);
  });
});

describe('staff login', () => {
  it('creates a staff login with a temporary password; logging in works and must change the password', async () => {
    const f = await makeSalonFixture();
    const phone = uniquePhone();
    const created = await http().post(`/api/v1/biz/salons/${f.salonId}/staff`).set(bearer(f.owner.token)).send({ name: 'Meher', phone, serviceIds: [f.services.haircut] });
    const url = `/api/v1/biz/salons/${f.salonId}/staff/${created.body.id}/login`;

    // only an email in the body: the login uses the stylist record's phone
    const email = `meher${Date.now()}@example.com`;
    const r = await http().post(url).set(bearer(f.owner.token)).send({ email, tempPassword: 'temp-pass-123' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ id: created.body.id, hasLogin: true, userId: expect.any(String) });
    const user = await User.findById(r.body.userId).lean();
    expect(user).toMatchObject({ accountType: 'business', role: 'staff', phone, email, name: 'Meher', mustChangePassword: true });
    expect(String(user!.salonId)).toBe(f.salonId);
    expect(String(user!.staffId)).toBe(created.body.id);

    const login = await http().post('/api/v1/auth/login').send({ identifier: phone, password: 'temp-pass-123' });
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ role: 'staff', mustChangePassword: true, staffId: created.body.id, salonId: f.salonId });
    // still on the temporary password: salon data is locked until it is changed
    const locked = await http().get(`/api/v1/biz/salons/${f.salonId}/staff`).set(bearer(login.body.accessToken));
    expect(locked.status).toBe(403);
    const changed = await http()
      .post('/api/v1/auth/password')
      .set(bearer(login.body.accessToken))
      .send({ currentPassword: 'temp-pass-123', newPassword: 'my-own-pass-456' });
    expect(changed.status).toBe(200);
    expect(changed.body.user).toMatchObject({ mustChangePassword: false });
    const mine = await http().get(`/api/v1/biz/salons/${f.salonId}/staff`).set(bearer(changed.body.accessToken));
    expect(mine.body.map((s: { id: string }) => s.id)).toEqual([created.body.id]);

    expect((await http().post(url).set(bearer(f.owner.token)).send({ phone: uniquePhone(), tempPassword: 'temp-pass-123' })).status).toBe(409);
    expect((await http().post(url).set(bearer(f.owner.token)).send({ tempPassword: 'temp-pass-123' })).status).toBe(400);
  });

  it('needs a phone; refuses a phone or email that already has a business account', async () => {
    const f = await makeSalonFixture();
    const staffUrl = `/api/v1/biz/salons/${f.salonId}/staff`;
    const noPhone = await http().post(staffUrl).set(bearer(f.owner.token)).send({ name: 'Sana' });
    const url = `${staffUrl}/${noPhone.body.id}/login`;

    const missing = await http().post(url).set(bearer(f.owner.token)).send({ email: 'sana@example.com', tempPassword: 'temp-pass-123' });
    expect(missing.status).toBe(400);
    expect((await http().post(url).set(bearer(f.owner.token)).send({ phone: f.owner.user.phone, tempPassword: 'temp-pass-123' })).status).toBe(409);
    expect((await http().post(url).set(bearer(f.owner.token)).send({ phone: uniquePhone(), email: f.owner.user.email, tempPassword: 'temp-pass-123' })).status).toBe(409);
    expect((await http().post(url).set(bearer(f.owner.token)).send({ phone: uniquePhone(), tempPassword: 'short' })).status).toBe(400);

    const phone = uniquePhone();
    const email = `sana${Date.now()}@example.com`;
    const ok = await http().post(url).set(bearer(f.owner.token)).send({ phone, email: email.toUpperCase(), tempPassword: 'temp-pass-123' });
    expect(ok.status).toBe(201);
    expect(ok.body.phone).toBe(phone); // copied to the stylist record, which had none
    const byEmail = await http().post('/api/v1/auth/login').send({ identifier: email, password: 'temp-pass-123' });
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.user.mustChangePassword).toBe(true);
  });
});

describe('plan limits', () => {
  it('refuses a stylist over the plan limit', async () => {
    const f = await makeSalonFixture();
    const plan = await Plan.create({ code: `staff-${Date.now()}`, name: 'Solo', pricePaise: 0, period: 'monthly', features: { maxStaff: 3, maxServices: 50 } });
    await Salon.updateOne({ _id: f.salonId }, { $set: { 'subscription.planId': plan._id } });
    const r = await http().post(`/api/v1/biz/salons/${f.salonId}/staff`).set(bearer(f.owner.token)).send({ name: 'Fourth' });
    expect(r.status).toBe(403);
    expect(r.body.error.message).toMatch(/up to 3/);
    await Plan.updateOne({ _id: plan._id }, { $set: { 'features.maxStaff': 4 } });
    expect((await http().post(`/api/v1/biz/salons/${f.salonId}/staff`).set(bearer(f.owner.token)).send({ name: 'Fourth' })).status).toBe(201);
  });
});
