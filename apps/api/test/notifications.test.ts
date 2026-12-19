import { utcToZoned, type AppointmentStatus } from '@salonos/shared';
import type { Types } from 'mongoose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/modules/appointments/lifecycle', () => ({
  expirePendingAppointment: vi.fn(async () => true),
  expireOverduePending: vi.fn(async () => 2),
}));

import { withTxn } from '../src/lib/db';
import { InlineQueue, setQueue } from '../src/lib/queue';
import { Appointment, Notification, User } from '../src/models';
import { expireOverduePending, expirePendingAppointment } from '../src/modules/appointments/lifecycle';
import type { AppointmentDoc } from '../src/modules/appointments/appointment.model';
import type { AppointmentEvent } from '../src/modules/notifications/notifications.port';
import { intoSendWindow, notifications, notifyJobId } from '../src/modules/notifications/notifications.service';
import { MAX_SEND_ATTEMPTS, sweep } from '../src/modules/notifications/processor';
import { processJob } from '../src/modules/notifications/worker';
import {
  setMessagingProviders,
  type MessagingChannel,
  type MessagingProvider,
  type OutgoingMessage,
} from '../src/providers/messaging/messaging.provider';
import { bearer, freezeTime, http, ist, makeCustomer, makeOwner, makeSalonFixture, type SalonFixture } from './helpers';

class StubProvider implements MessagingProvider {
  sent: OutgoingMessage[] = [];
  failWith: Error | null = null;
  constructor(
    readonly channel: MessagingChannel,
    public enabled: boolean,
  ) {}
  async send(msg: OutgoingMessage) {
    if (this.failWith) throw this.failWith;
    this.sent.push(msg);
    return { providerMessageId: `${this.channel}-${this.sent.length}` };
  }
}

let queue: InlineQueue;
let wa: StubProvider;
let sms: StubProvider;
let con: StubProvider;
let fx: SalonFixture;

function useProviders(opts: { whatsapp?: boolean; sms?: boolean } = {}) {
  wa = new StubProvider('whatsapp', opts.whatsapp ?? false);
  sms = new StubProvider('sms', opts.sms ?? false);
  con = new StubProvider('console', true);
  setMessagingProviders({ whatsapp: wa, sms, console: con });
}

beforeEach(async () => {
  queue = new InlineQueue();
  setQueue(queue);
  useProviders({ whatsapp: true, sms: true });
  vi.mocked(expireOverduePending).mockClear();
  vi.mocked(expirePendingAppointment).mockClear();
  // one database per test file: start every test with an empty outbox so the sweeper only sees this test's rows
  await Notification.deleteMany({});
  fx = await makeSalonFixture();
});
afterEach(() => vi.restoreAllMocks());

/** Haircut 45 ₹399 + Beard trim 20 ₹199 with Rohan. Customer phone/userId from opts. */
async function makeAppt(opts: {
  startAt: string;
  status?: AppointmentStatus;
  userId?: string | null;
  phone?: string | null;
  name?: string;
  salon?: SalonFixture;
}): Promise<AppointmentDoc> {
  const startAt = new Date(opts.startAt);
  const salon = opts.salon ?? fx;
  const appt = await Appointment.create({
    salonId: salon.salonId,
    stylistId: salon.stylists.rohan,
    source: opts.userId ? 'online' : 'walkin',
    status: opts.status ?? 'confirmed',
    customer: { name: opts.name ?? 'Aarav K.', userId: opts.userId ?? null, phone: opts.phone === undefined ? '+919812345678' : opts.phone },
    items: [
      { serviceId: salon.services.haircut, name: 'Haircut', durationMin: 45, pricePaise: 39900 },
      { serviceId: salon.services.beard, name: 'Beard trim', durationMin: 20, pricePaise: 19900 },
    ],
    startAt,
    endAt: new Date(startAt.getTime() + 65 * 60_000),
    blockEndAt: new Date(startAt.getTime() + 75 * 60_000),
    totalDurationMin: 65,
    subtotalPaise: 59800,
    totalPaise: 59800,
  });
  return appt.toObject() as AppointmentDoc;
}

async function record(appt: AppointmentDoc, event: AppointmentEvent): Promise<string[]> {
  return withTxn((session) => notifications.recordAppointmentEvent(session, appt, event));
}

async function rowsOf(apptId: Types.ObjectId | string) {
  return Notification.find({ appointmentId: apptId }).sort({ sendAfter: 1, _id: 1 }).lean();
}

async function customerWith(consent: { whatsapp?: boolean; sms?: boolean } | null) {
  const c = await makeCustomer({ consent: false });
  if (consent) {
    await User.updateOne(
      { _id: c.user._id },
      { $set: { 'consent.whatsapp.granted': !!consent.whatsapp, 'consent.sms.granted': !!consent.sms } },
    );
  }
  return c;
}

// Dates in 2027 so they are always after the real clock (mongoose writes real-time updatedAt).
const NOW = ist('2027-01-14', '10:00'); // Thu
const START = ist('2027-01-15', '11:45'); // Fri

describe('recordAppointmentEvent', () => {
  it('confirmed: writes the confirmation now plus 24 h and 2 h reminders, with full params; dispatch adds delayed jobs', async () => {
    freezeTime(NOW);
    const c = await makeCustomer({ consent: true });
    const appt = await makeAppt({ startAt: START, userId: c.id, phone: c.user.phone });
    const ids = await record(appt, 'confirmed');
    expect(ids).toHaveLength(3);

    const rows = await rowsOf(appt._id);
    expect(rows.map((r) => [r.type, r.sendAfter.toISOString(), r.status])).toEqual([
      ['booking_confirmed', NOW, 'queued'],
      ['reminder_24h', ist('2027-01-14', '11:45'), 'queued'],
      ['reminder_2h', ist('2027-01-15', '09:45'), 'queued'],
    ]);
    const r0 = rows[0]!;
    expect(String(r0.userId)).toBe(c.id);
    expect(r0.to).toBe(c.user.phone);
    expect(r0.templateKey).toBe('booking_confirmed');
    expect(r0.params).toMatchObject({
      customerName: 'Aarav K.',
      salonName: 'Luxe & Co. Studio',
      stylistName: 'Rohan',
      services: 'Haircut + Beard trim',
      date: 'Fri, 15 Jan',
      time: '11:45 AM',
      total: '₹598',
      forStartAt: START,
      salonPhone: '+912226000000',
    });

    await notifications.dispatchNotifications(ids);
    expect(queue.jobs.map((j) => [j.name, j.opts.jobId, j.opts.delayMs])).toEqual([
      ['notify', notifyJobId(ids[0]!), 0],
      ['notify', notifyJobId(ids[1]!), 105 * 60_000],
      ['notify', notifyJobId(ids[2]!), (23 * 60 + 45) * 60_000],
    ]);
    expect(queue.jobs.every((j) => !String(j.opts.jobId).includes(':'))).toBe(true);
  });

  it('does not write a reminder whose time is past or less than 5 minutes away', async () => {
    freezeTime(ist('2027-01-15', '09:42')); // 2 h reminder would be at 09:45 → 3 min away
    const appt = await makeAppt({ startAt: START });
    const ids = await record(appt, 'confirmed');
    expect(ids).toHaveLength(1);
    expect((await rowsOf(appt._id)).map((r) => r.type)).toEqual(['booking_confirmed']);

    freezeTime(ist('2027-01-15', '09:40')); // exactly 5 min away → still written
    const appt2 = await makeAppt({ startAt: START });
    await record(appt2, 'confirmed');
    expect((await rowsOf(appt2._id)).map((r) => r.type)).toEqual(['booking_confirmed', 'reminder_2h']);
  });

  it('requested: only the "request received" message', async () => {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START, status: 'pending' });
    const ids = await record(appt, 'requested');
    const rows = await rowsOf(appt._id);
    expect(rows.map((r) => r.type)).toEqual(['booking_requested']);
    expect(ids).toEqual([String(rows[0]!._id)]);
  });

  it('walk-in without a userId still gets rows (worker skips them for no consent)', async () => {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START, userId: null, phone: null });
    const ids = await record(appt, 'confirmed');
    expect(ids).toHaveLength(3);
    const rows = await rowsOf(appt._id);
    expect(rows.every((r) => r.userId === null && r.to === null)).toBe(true);
  });

  it('rescheduled: old reminders skipped in the same transaction, new message + reminders; a stale old job is skipped even if its row were still queued', async () => {
    freezeTime(NOW);
    const c = await makeCustomer({ consent: true });
    const appt = await makeAppt({ startAt: START, userId: c.id, phone: c.user.phone });
    const firstIds = await record(appt, 'confirmed');
    const old24 = firstIds[1]!;

    const NEW_START = ist('2027-01-16', '15:00');
    await Appointment.updateOne({ _id: appt._id }, { $set: { startAt: new Date(NEW_START), endAt: new Date(new Date(NEW_START).getTime() + 65 * 60_000) } });
    const moved = (await Appointment.findById(appt._id).lean()) as AppointmentDoc;
    const newIds = await record(moved, 'rescheduled');
    expect(newIds).toHaveLength(3);

    const rows = await rowsOf(appt._id);
    const oldReminders = rows.filter((r) => r.type.startsWith('reminder') && r.params.forStartAt === START);
    expect(oldReminders).toHaveLength(2);
    expect(oldReminders.every((r) => r.status === 'skipped' && r.error === 'rescheduled')).toBe(true);
    const fresh = rows.filter((r) => newIds.includes(String(r._id)));
    expect(fresh.map((r) => [r.type, r.sendAfter.toISOString()])).toEqual([
      ['booking_rescheduled', NOW],
      ['reminder_24h', ist('2027-01-15', '15:00')],
      ['reminder_2h', ist('2027-01-16', '13:00')],
    ]);
    expect(fresh[0]!.params).toMatchObject({ date: 'Sat, 16 Jan', time: '3:00 PM', forStartAt: NEW_START });

    // Simulate the race: the old row is somehow still queued when its old job fires.
    await Notification.updateOne({ _id: old24 }, { $set: { status: 'queued', error: null } });
    freezeTime(ist('2027-01-14', '11:45'));
    await processJob('notify', { notificationId: old24 });
    const after = await Notification.findById(old24).lean();
    expect(after).toMatchObject({ status: 'skipped', error: 'stale' });
    expect(wa.sent).toHaveLength(0);
  });

  it('rescheduled while pending (needs approval again): no new reminders until confirmed', async () => {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START });
    await record(appt, 'confirmed');
    const pending = { ...appt, status: 'pending' } as AppointmentDoc;
    const ids = await record(pending, 'rescheduled');
    expect(ids).toHaveLength(1);
    const queued = (await rowsOf(appt._id)).filter((r) => r.status === 'queued').map((r) => r.type);
    expect(queued.sort()).toEqual(['booking_confirmed', 'booking_rescheduled']);
  });

  it('cancelled: cancellation message now, queued reminders skipped; the worker also skips a reminder of a cancelled booking', async () => {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START });
    const [, r24] = await record(appt, 'confirmed');
    await Appointment.updateOne({ _id: appt._id }, { $set: { status: 'cancelled' } });
    const ids = await record({ ...appt, status: 'cancelled' } as AppointmentDoc, 'cancelled');
    expect(ids).toHaveLength(1);
    const rows = await rowsOf(appt._id);
    const byType = Object.fromEntries(rows.map((r) => [r.type, r]));
    expect(byType.booking_cancelled).toMatchObject({ status: 'queued' });
    expect(byType.reminder_24h).toMatchObject({ status: 'skipped', error: 'cancelled' });
    expect(byType.reminder_2h).toMatchObject({ status: 'skipped', error: 'cancelled' });

    await Notification.updateOne({ _id: r24 }, { $set: { status: 'queued' } });
    freezeTime(ist('2027-01-14', '11:45'));
    await processJob('notify', { notificationId: r24! });
    expect(await Notification.findById(r24).lean()).toMatchObject({ status: 'skipped', error: 'stale' });
  });

  it('rejected / expired write their own message and skip reminders', async () => {
    freezeTime(NOW);
    for (const event of ['rejected', 'expired'] as const) {
      const appt = await makeAppt({ startAt: START });
      await record(appt, 'confirmed');
      await record(appt, event);
      const rows = await rowsOf(appt._id);
      expect(rows.some((r) => r.type === `booking_${event}` && r.status === 'queued')).toBe(true);
      expect(rows.filter((r) => r.type.startsWith('reminder')).every((r) => r.status === 'skipped' && r.error === event)).toBe(true);
    }
  });

  it('completed: feedback 2 h after the end, follow-up 21 days later moved into 10:00–20:00 IST, reminders skipped', async () => {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: ist('2027-01-15', '19:00') });
    await record(appt, 'confirmed'); // reminders at 14 Jan 19:00 and 15 Jan 17:00
    // Completed late in the evening → +21 days is 21:30 → moved to 10:00 the next day.
    const completedAt = ist('2027-01-15', '21:30');
    freezeTime(completedAt);
    const ids = await record({ ...appt, status: 'completed', completedAt: new Date(completedAt) } as AppointmentDoc, 'completed');
    expect(ids).toHaveLength(2);
    const rows = await rowsOf(appt._id);
    const byType = Object.fromEntries(rows.map((r) => [r.type, r]));
    expect(byType.reminder_24h).toMatchObject({ status: 'skipped', error: 'completed' });
    expect(byType.reminder_2h).toMatchObject({ status: 'skipped', error: 'completed' });
    expect(byType.feedback_request!.sendAfter.toISOString()).toBe(ist('2027-01-15', '22:05')); // end 20:05 + 2 h
    const fu = byType.follow_up!.sendAfter;
    expect(fu.toISOString()).toBe(ist('2027-02-06', '10:00'));
    const local = utcToZoned(fu, 'Asia/Kolkata');
    expect(local.minutes).toBeGreaterThanOrEqual(600);
    expect(local.minutes).toBeLessThanOrEqual(1200);
  });

  it('follow-up window helper: early morning → 10:00 same day, inside → unchanged, late → 10:00 next day', () => {
    expect(intoSendWindow(new Date(ist('2027-02-05', '08:00'))).toISOString()).toBe(ist('2027-02-05', '10:00'));
    expect(intoSendWindow(new Date(ist('2027-02-05', '15:10'))).toISOString()).toBe(ist('2027-02-05', '15:10'));
    expect(intoSendWindow(new Date(ist('2027-02-05', '20:00'))).toISOString()).toBe(ist('2027-02-05', '20:00'));
    expect(intoSendWindow(new Date(ist('2027-02-05', '20:01'))).toISOString()).toBe(ist('2027-02-06', '10:00'));
    expect(intoSendWindow(new Date(ist('2027-02-05', '23:59'))).toISOString()).toBe(ist('2027-02-06', '10:00'));
  });
});

describe('worker: notify', () => {
  async function confirmedRowFor(userId: string | null, phone: string | null = '+919812345678') {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START, userId, phone });
    const [id] = await record(appt, 'confirmed');
    return id!;
  }

  it('WhatsApp when the customer opted in and it is enabled: marks sent with channel, sentAt, attempts', async () => {
    const c = await customerWith({ whatsapp: true, sms: true });
    const id = await confirmedRowFor(c.id, c.user.phone);
    await processJob('notify', { notificationId: id });
    const row = await Notification.findById(id).lean();
    expect(row).toMatchObject({ status: 'sent', channel: 'whatsapp', attempts: 1, error: null });
    expect(row!.sentAt!.toISOString()).toBe(NOW);
    expect(wa.sent).toHaveLength(1);
    expect(wa.sent[0]).toMatchObject({ to: c.user.phone, templateKey: 'booking_confirmed' });
    expect(wa.sent[0]!.text).toBe('Hi Aarav K., your booking at Luxe & Co. Studio on Fri, 15 Jan at 11:45 AM with Rohan is confirmed. Total ₹598.');
    expect(sms.sent).toHaveLength(0);
  });

  it('SMS when only SMS consent is given; console when consent exists but providers are off (dev)', async () => {
    const c = await customerWith({ sms: true });
    const id = await confirmedRowFor(c.id, c.user.phone);
    await processJob('notify', { notificationId: id });
    expect(await Notification.findById(id).lean()).toMatchObject({ status: 'sent', channel: 'sms' });

    useProviders({ whatsapp: false, sms: false });
    const c2 = await customerWith({ whatsapp: true });
    const id2 = await confirmedRowFor(c2.id, c2.user.phone);
    await processJob('notify', { notificationId: id2 });
    expect(await Notification.findById(id2).lean()).toMatchObject({ status: 'sent', channel: 'console' });
    expect(con.sent).toHaveLength(1);
  });

  it('no consent → skipped "no consent"; walk-in without userId → skipped; nothing is sent', async () => {
    const c = await customerWith(null);
    const id = await confirmedRowFor(c.id, c.user.phone);
    await processJob('notify', { notificationId: id });
    expect(await Notification.findById(id).lean()).toMatchObject({ status: 'skipped', error: 'no consent', channel: 'none' });

    const walkIn = await confirmedRowFor(null);
    await processJob('notify', { notificationId: walkIn });
    expect(await Notification.findById(walkIn).lean()).toMatchObject({ status: 'skipped', error: 'no consent' });
    expect(wa.sent.length + sms.sent.length + con.sent.length).toBe(0);
  });

  it('no phone on the booking → skipped "no phone"', async () => {
    const c = await customerWith({ whatsapp: true });
    const id = await confirmedRowFor(c.id, null);
    await processJob('notify', { notificationId: id });
    expect(await Notification.findById(id).lean()).toMatchObject({ status: 'skipped', error: 'no phone' });
  });

  it('a provider error adds an attempt and rethrows (BullMQ retries); the 5th failure marks it failed', async () => {
    const c = await customerWith({ whatsapp: true });
    const id = await confirmedRowFor(c.id, c.user.phone);
    wa.failWith = new Error('Meta is down');
    for (let i = 1; i < MAX_SEND_ATTEMPTS; i++) {
      await expect(processJob('notify', { notificationId: id })).rejects.toThrow('Meta is down');
      expect(await Notification.findById(id).lean()).toMatchObject({ status: 'queued', attempts: i, error: 'Meta is down' });
    }
    await expect(processJob('notify', { notificationId: id })).resolves.toBeUndefined();
    expect(await Notification.findById(id).lean()).toMatchObject({ status: 'failed', attempts: 5, error: 'Meta is down', channel: 'whatsapp' });
    // a failed row is final: another run does not try again
    wa.failWith = null;
    await processJob('notify', { notificationId: id });
    expect(wa.sent).toHaveLength(0);
  });

  it('running the same notify job twice sends once', async () => {
    const c = await customerWith({ whatsapp: true });
    const id = await confirmedRowFor(c.id, c.user.phone);
    await processJob('notify', { notificationId: id });
    await processJob('notify', { notificationId: id });
    expect(wa.sent).toHaveLength(1);
    expect(await Notification.findById(id).lean()).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('a reminder job that runs early leaves the row queued; it sends once due', async () => {
    const c = await customerWith({ whatsapp: true });
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START, userId: c.id, phone: c.user.phone });
    const [, r24] = await record(appt, 'confirmed');
    await processJob('notify', { notificationId: r24! });
    expect(await Notification.findById(r24).lean()).toMatchObject({ status: 'queued', attempts: 0 });
    freezeTime(ist('2027-01-14', '11:45'));
    await processJob('notify', { notificationId: r24! });
    expect(await Notification.findById(r24).lean()).toMatchObject({ status: 'sent', channel: 'whatsapp' });
    expect(wa.sent[0]!.text).toContain('tomorrow, Fri, 15 Jan at 11:45 AM');
  });

  it('ignores junk job data and unknown job names', async () => {
    await expect(processJob('notify', { notificationId: 'nope' })).resolves.toBeUndefined();
    await expect(processJob('notify', {})).resolves.toBeUndefined();
    await expect(processJob('something-else', {})).resolves.toBeUndefined();
  });
});

describe('worker: expire-pending and sweep', () => {
  it('expire-pending calls the booking module', async () => {
    const id = '65a000000000000000000001';
    await processJob('expire-pending', { appointmentId: id });
    expect(expirePendingAppointment).toHaveBeenCalledWith(id);
  });

  it('sweep expires overdue pending bookings and re-queues due rows stuck in "queued", once', async () => {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START });
    const [confirmedId, r24, r2] = await record(appt, 'confirmed');
    // crash between commit and dispatch: no jobs were added
    const sentAppt = await makeAppt({ startAt: START, status: 'pending' });
    const [sentId] = await record(sentAppt, 'requested');
    await Notification.updateOne({ _id: sentId }, { $set: { status: 'sent' } });
    expect(queue.jobs).toHaveLength(0);

    freezeTime(ist('2027-01-14', '11:50')); // 24 h reminder (11:45) is now due, 2 h one is not
    await processJob('sweep', {});
    expect(expireOverduePending).toHaveBeenCalledTimes(1);
    const jobIds = queue.jobs.map((j) => j.opts.jobId).sort();
    expect(jobIds).toEqual([notifyJobId(confirmedId!), notifyJobId(r24!)].sort());
    expect(queue.jobs.every((j) => j.name === 'notify' && j.opts.delayMs === 0)).toBe(true);
    expect(jobIds).not.toContain(notifyJobId(r2!));
    expect(jobIds).not.toContain(notifyJobId(sentId!));
    expect((await Notification.findById(confirmedId).lean())!.updatedAt.toISOString()).toBe(ist('2027-01-14', '11:50'));

    // touched rows are not re-swept a minute later, only after 2 quiet minutes
    expect(await sweep()).toEqual({ expired: 2, requeued: 0 });
    freezeTime(ist('2027-01-14', '11:53'));
    expect((await sweep()).requeued).toBe(2);
  });

  it('sweep still re-queues when expireOverduePending throws', async () => {
    vi.mocked(expireOverduePending).mockRejectedValueOnce(new Error('db hiccup'));
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START });
    const [id] = await record(appt, 'requested');
    freezeTime(ist('2027-01-14', '10:05'));
    expect(await sweep()).toEqual({ expired: 0, requeued: 1 });
    expect(queue.jobs.map((j) => j.opts.jobId)).toEqual([notifyJobId(id!)]);
  });
});

describe('GET /biz/salons/:salonId/appointments/:id/notifications', () => {
  it('owner sees the rows of their booking; staff and other owners get 403; another salon’s booking is 404', async () => {
    freezeTime(NOW);
    const appt = await makeAppt({ startAt: START });
    await record(appt, 'confirmed');
    const url = `/api/v1/biz/salons/${fx.salonId}/appointments/${appt._id}/notifications`;

    const ok = await http().get(url).set(bearer(fx.owner.token));
    expect(ok.status).toBe(200);
    expect(ok.body).toHaveLength(3);
    expect(ok.body[0]).toEqual({
      id: expect.any(String),
      type: 'booking_confirmed',
      channel: 'none',
      status: 'queued',
      to: '+919812345678',
      sendAfter: NOW,
      sentAt: null,
      error: null,
    });

    expect((await http().get(url).set(bearer(fx.staffToken))).status).toBe(403);
    const stranger = await makeOwner();
    expect((await http().get(url).set(bearer(stranger.token))).status).toBe(403);
    expect((await http().get(url)).status).toBe(401);

    const other = await makeSalonFixture();
    const otherAppt = await makeAppt({ startAt: START, salon: other });
    const wrong = await http().get(`/api/v1/biz/salons/${fx.salonId}/appointments/${otherAppt._id}/notifications`).set(bearer(fx.owner.token));
    expect(wrong.status).toBe(404);
    expect(wrong.body.error.code).toBe('NOT_FOUND');
  });
});
