/**
 * Creating bookings: ONE code path for online bookings, walk-ins and owner bookings (same engine, same
 * collection). See design section 3.4.
 */
import { SLOT_MINUTES, utcToZoned, type AppointmentSource, type AppointmentStatus } from '@salonos/shared';
import { Types, type ClientSession } from 'mongoose';
import { clock } from '../../lib/clock';
import { isDuplicateOn, isSlotConflict, withTxn } from '../../lib/db';
import { AppError, Errors } from '../../lib/errors';
import { logger } from '../../lib/logger';
import { getQueue } from '../../lib/queue';
import { redeemCoupon } from '../business/coupons.service';
import { getSalonPlanCached, salonHasFeature } from '../business/features';
import { upsertSalonCustomer } from '../customers/salonCustomer.service';
import { notifications } from '../notifications/notifications.service';
import type { SalonDoc } from '../salons/salon.model';
import { Staff, type StaffDoc } from '../staff/staff.model';
import { blockStartsFor, computeDay } from '../scheduling/engine';
import { dayBounds, getActiveStylists, getSalonById, loadOccupied, loadServices, toEngineSalon, toEngineStylist, type PricedServices } from '../scheduling/loaders';
import { Appointment, type AppointmentDoc } from './appointment.model';
import { SlotBlock } from './slotBlock.model';

export const MAX_UPCOMING_PER_SALON = 3;

export interface BookingRequest {
  salonId: string;
  serviceIds: string[];
  /** 'any' = any available stylist */
  stylist: 'any' | string;
  startAt: Date;
  source: AppointmentSource;
  customer: { name: string; phone: string | null; userId: string | null };
  notes?: string | null;
  couponCode?: string | null;
  idempotencyKey?: string | null;
  actorUserId: string | null;
  /** owner only: allow outside hours / over a break (never over another booking) */
  overrideRules?: boolean;
}

export interface BookingResult {
  appointment: AppointmentDoc;
  /** false when an Idempotency-Key matched an earlier booking */
  created: boolean;
}

export function leadTimeFor(source: AppointmentSource, salon: SalonDoc): number {
  return source === 'online' ? (salon.settings?.minLeadTimeMin ?? 30) : 0;
}

/** Queue jobs after commit. Never throws: the sweeper recovers anything missed. */
export async function afterCommit(appt: AppointmentDoc, notificationIds: string[]): Promise<void> {
  await notifications.dispatchNotifications(notificationIds).catch((e) => logger.warn({ err: e }, 'dispatch failed'));
  if (appt.status === 'pending' && appt.pendingExpiresAt) {
    const at = appt.pendingExpiresAt.getTime();
    await getQueue()
      .add('expire-pending', { appointmentId: String(appt._id) }, { delayMs: Math.max(0, at - clock.now().getTime()), jobId: `expire__${appt._id}__${at}` })
      .catch((e) => logger.warn({ err: e }, 'could not queue pending expiry'));
  }
}

/** Stylists free for the whole booking at startAt, least-busy first (to spread the work). */
async function rankFreeStylists(salon: SalonDoc, req: BookingRequest, services: PricedServices): Promise<string[]> {
  const stylists = await getActiveStylists(String(salon._id));
  const date = utcToZoned(req.startAt, salon.timezone).date;
  const { start, end } = dayBounds(date, salon.timezone);
  const occupied = await loadOccupied(stylists.map((s) => String(s._id)), start, end);
  const day = computeDay({
    date,
    now: clock.now(),
    salon: toEngineSalon(salon),
    stylists: stylists.map(toEngineStylist),
    occupied,
    serviceIds: req.serviceIds,
    totalDurationMin: services.totalDurationMin,
    leadTimeMin: leadTimeFor(req.source, salon),
    enforceAdvanceWindow: req.source === 'online',
  });
  const order = new Map(stylists.map((s, i) => [String(s._id), i]));
  return day.stylists
    .filter((s) => s.starts.includes(req.startAt.getTime()))
    .sort((a, b) => (occupied.get(a.stylistId)?.size ?? 0) - (occupied.get(b.stylistId)?.size ?? 0) || order.get(a.stylistId)! - order.get(b.stylistId)!)
    .map((s) => s.stylistId);
}

async function attemptWithStylist(
  session: ClientSession,
  req: BookingRequest,
  services: PricedServices,
  stylistId: string,
): Promise<{ appointment: AppointmentDoc; notificationIds: string[] }> {
  const now = clock.now();
  const salon = await getSalonById(req.salonId, session);
  const stylist = (await Staff.findOne({ _id: stylistId, salonId: req.salonId, active: true }).session(session).lean()) as StaffDoc | null;
  if (!stylist) throw Errors.notFound('Stylist');

  // (b) business rules, re-checked inside the transaction
  const date = utcToZoned(req.startAt, salon.timezone).date;
  const { start, end } = dayBounds(date, salon.timezone);
  const occupied = await loadOccupied([stylistId], start, end, { session });
  const day = computeDay({
    date,
    now,
    salon: toEngineSalon(salon),
    stylists: [toEngineStylist(stylist)],
    occupied,
    serviceIds: req.serviceIds,
    totalDurationMin: services.totalDurationMin,
    leadTimeMin: leadTimeFor(req.source, salon),
    enforceAdvanceWindow: req.source === 'online',
    ignoreRules: req.source === 'owner' && !!req.overrideRules,
  });
  const sd = day.stylists[0]!;
  if (!sd.eligible) {
    const missing = services.items.filter((i) => !stylist.serviceIds.map(String).includes(String(i.serviceId))).map((i) => i.name);
    throw Errors.badRequest(`${stylist.name} doesn't do ${missing.join(', ')}`);
  }
  if (!sd.starts.includes(req.startAt.getTime())) {
    if (day.closedReason === 'out_of_range') throw Errors.badRequest('That date can’t be booked online');
    throw Errors.slotTaken({ reason: sd.working ? 'not_free' : 'not_working' });
  }

  // status
  let status: AppointmentStatus = 'confirmed';
  let pendingExpiresAt: Date | null = null;
  if (req.source === 'online' && salon.settings?.autoConfirmOnline === false) {
    status = 'pending';
    const timeoutMs = (salon.settings?.approvalTimeoutMin ?? 60) * 60_000;
    pendingExpiresAt = new Date(Math.min(now.getTime() + timeoutMs, req.startAt.getTime()));
  }

  // coupon (online only)
  let discountPaise = 0;
  let couponCode: string | null = null;
  if (req.couponCode && req.source === 'online') {
    const r = await redeemCoupon(session, req.couponCode, services.subtotalPaise, req.customer.userId, salon.timezone);
    discountPaise = r.discountPaise;
    couponCode = r.coupon.code;
  }

  // (e) the salon's client record
  const salonCustomerId = await upsertSalonCustomer(session, {
    salonId: req.salonId,
    name: req.customer.name,
    phone: req.customer.phone,
    userId: req.customer.userId,
    // a name the owner typed wins; an online booking never renames an existing client
    overwriteName: req.source !== 'online',
  });

  // (c) appointment
  const need = day.need;
  const [created] = await Appointment.create(
    [
      {
        salonId: req.salonId,
        stylistId,
        source: req.source,
        status,
        anyStylistRequested: req.stylist === 'any',
        overrideRules: req.source === 'owner' && !!req.overrideRules,
        customer: { salonCustomerId, userId: req.customer.userId, name: req.customer.name, phone: req.customer.phone },
        items: services.items,
        startAt: req.startAt,
        endAt: new Date(req.startAt.getTime() + services.totalDurationMin * 60_000),
        blockEndAt: new Date(req.startAt.getTime() + need * SLOT_MINUTES * 60_000),
        totalDurationMin: services.totalDurationMin,
        subtotalPaise: services.subtotalPaise,
        discountPaise,
        totalPaise: services.subtotalPaise - discountPaise,
        couponCode,
        notes: req.notes ?? null,
        pendingExpiresAt,
        idempotencyKey: req.idempotencyKey ?? null,
        history: [{ at: now, byUserId: req.actorUserId ? new Types.ObjectId(req.actorUserId) : null, action: `created:${status}` }],
      },
    ],
    { session },
  );
  const appointment = created!.toObject() as AppointmentDoc;

  // (d) THE guard: one row per 15-min block; the unique index refuses any block already held.
  await SlotBlock.insertMany(
    blockStartsFor(req.startAt, need).map((slotStart) => ({ salonId: req.salonId, stylistId, slotStart, appointmentId: appointment._id })),
    { session, ordered: true },
  );

  // (f) outbox rows, same transaction
  const notificationIds = await notifications.recordAppointmentEvent(session, appointment, status === 'pending' ? 'requested' : 'confirmed');
  return { appointment, notificationIds };
}

export async function createAppointment(req: BookingRequest): Promise<BookingResult> {
  // 0. idempotency: a retry after a lost answer gets the booking it already made
  if (req.idempotencyKey && req.customer.userId) {
    const existing = (await Appointment.findOne({ 'customer.userId': req.customer.userId, idempotencyKey: req.idempotencyKey }).lean()) as AppointmentDoc | null;
    if (existing) return { appointment: existing, created: false };
  }
  const salon = await getSalonById(req.salonId);
  if (req.source === 'online' && salon.status !== 'active') throw Errors.notFound('Salon');
  if (req.source === 'online' && (await getSalonPlanCached(req.salonId)) && !(await salonHasFeature(req.salonId, 'onlineBooking'))) {
    throw Errors.forbidden('This salon is not taking online bookings right now');
  }
  if (req.startAt.getTime() % (SLOT_MINUTES * 60_000) !== 0) throw Errors.badRequest('Start time must be on a 15-minute boundary');
  const services = await loadServices(req.salonId, req.serviceIds);

  if (req.source === 'online' && req.customer.userId) {
    const upcoming = await Appointment.countDocuments({
      salonId: req.salonId,
      'customer.userId': req.customer.userId,
      status: { $in: ['pending', 'confirmed'] },
      startAt: { $gt: clock.now() },
    });
    if (upcoming >= MAX_UPCOMING_PER_SALON) {
      throw Errors.conflict(`You already have ${MAX_UPCOMING_PER_SALON} upcoming bookings at this salon`);
    }
  }

  const candidates = req.stylist === 'any' ? await rankFreeStylists(salon, req, services) : [req.stylist];
  if (!candidates.length) throw Errors.slotTaken({ reason: 'no_stylist_free' });

  for (const stylistId of candidates) {
    try {
      // one fresh transaction per stylist: MongoDB ends a transaction after a write error
      const { appointment, notificationIds } = await withTxn((session) => attemptWithStylist(session, req, services, stylistId));
      await afterCommit(appointment, notificationIds);
      return { appointment, created: true };
    } catch (e) {
      if (req.idempotencyKey && req.customer.userId && isDuplicateOn(e, 'uniq_idempotency')) {
        const existing = (await Appointment.findOne({ 'customer.userId': req.customer.userId, idempotencyKey: req.idempotencyKey }).lean()) as AppointmentDoc;
        return { appointment: existing, created: false };
      }
      const taken = isSlotConflict(e) || (e instanceof AppError && e.code === 'SLOT_TAKEN');
      if (!taken) throw e;
      // someone else took this stylist at this time a moment ago; try the next free one
    }
  }
  throw Errors.slotTaken({ reason: 'taken' });
}
