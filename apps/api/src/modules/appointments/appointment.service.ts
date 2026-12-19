/** Status changes, reschedules and reads for appointments. Every change is one transaction. */
import { END_STATUSES, SLOT_MINUTES, utcToZoned, type AppointmentStatus } from '@salonos/shared';
import { Types, type ClientSession } from 'mongoose';
import { clock } from '../../lib/clock';
import { isSlotConflict, withTxn } from '../../lib/db';
import { AppError, Errors } from '../../lib/errors';
import { Coupon } from '../business/business.models';
import { accrueCommission } from '../business/commission.service';
import { recordVisit } from '../customers/salonCustomer.service';
import { notifications } from '../notifications/notifications.service';
import type { AppointmentEvent } from '../notifications/notifications.port';
import { Staff, type StaffDoc } from '../staff/staff.model';
import { blockStartsFor, computeDay } from '../scheduling/engine';
import { dayBounds, getActiveStylists, getSalonById, loadOccupied, toEngineSalon, toEngineStylist } from '../scheduling/loaders';
import { Appointment, type AppointmentDoc } from './appointment.model';
import { afterCommit, leadTimeFor } from './booking.service';
import { SlotBlock } from './slotBlock.model';

export interface Actor {
  userId: string | null;
  role: 'customer' | 'owner' | 'staff' | 'admin' | 'system';
}

/** Limits which appointments an actor can touch. */
export interface Scope {
  salonId?: string;
  customerUserId?: string;
  /** staff: only their own */
  stylistId?: string;
}

function scopeFilter(scope: Scope): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  if (scope.salonId) f.salonId = new Types.ObjectId(scope.salonId);
  if (scope.customerUserId) f['customer.userId'] = new Types.ObjectId(scope.customerUserId);
  if (scope.stylistId) f.stylistId = new Types.ObjectId(scope.stylistId);
  return f;
}

export async function getAppointment(id: string, scope: Scope): Promise<AppointmentDoc> {
  if (!Types.ObjectId.isValid(id)) throw Errors.notFound('Booking');
  const a = (await Appointment.findOne({ _id: id, ...scopeFilter(scope) }).lean()) as AppointmentDoc | null;
  if (!a) throw Errors.notFound('Booking');
  return a;
}

const STATUS_WORDS: Record<AppointmentStatus, string> = {
  pending: 'waiting for approval',
  confirmed: 'confirmed',
  in_progress: 'in progress',
  completed: 'completed',
  cancelled: 'cancelled',
  rejected: 'rejected',
  expired: 'expired',
  no_show: 'marked as no-show',
};

interface TransitionOpts {
  from: AppointmentStatus[];
  to: AppointmentStatus;
  actor: Actor;
  scope: Scope;
  event: AppointmentEvent | null;
  /** extra conditions for an atomic check (e.g. cancellation deadline) */
  extraFilter?: Record<string, unknown>;
  set?: Record<string, unknown>;
  cancellation?: { by: 'customer' | 'salon' | 'system'; reason?: string | null };
  /** message when extraFilter is what failed */
  extraFailMessage?: string;
}

/**
 * Moves a booking from one of `from` to `to` with a conditional update, so two people acting at the same
 * moment (e.g. Accept vs auto-expiry) can't both win. Ending statuses free the blocks that start from now on.
 */
export async function transition(id: string, o: TransitionOpts): Promise<AppointmentDoc> {
  if (!Types.ObjectId.isValid(id)) throw Errors.notFound('Booking');
  const { appointment, ids } = await withTxn(async (session) => {
    const now = clock.now();
    const set: Record<string, unknown> = { status: o.to, ...(o.set ?? {}) };
    if (o.cancellation) set.cancellation = { by: o.cancellation.by, reason: o.cancellation.reason ?? null, at: now };
    if (o.to !== 'pending') set.pendingExpiresAt = null;
    if (o.to === 'completed') set.completedAt = now;
    const updated = (await Appointment.findOneAndUpdate(
      { _id: id, ...scopeFilter(o.scope), status: { $in: o.from }, ...(o.extraFilter ?? {}) },
      { $set: set, $push: { history: { at: now, byUserId: o.actor.userId ? new Types.ObjectId(o.actor.userId) : null, action: o.to } } },
      { session, returnDocument: 'after' },
    ).lean()) as AppointmentDoc | null;
    if (!updated) {
      const current = (await Appointment.findOne({ _id: id, ...scopeFilter(o.scope) }).session(session).lean()) as AppointmentDoc | null;
      if (!current) throw Errors.notFound('Booking');
      if (o.from.includes(current.status) && o.extraFailMessage) throw Errors.conflict(o.extraFailMessage);
      throw Errors.conflict(`This booking is already ${STATUS_WORDS[current.status]}`);
    }
    if (END_STATUSES.includes(o.to)) {
      await SlotBlock.deleteMany({ appointmentId: updated._id, slotStart: { $gte: now } }, { session });
    }
    if (updated.couponCode && ['cancelled', 'rejected', 'expired'].includes(o.to)) {
      // the visit never happened, so the coupon use is given back
      await Coupon.updateOne({ code: updated.couponCode, usedCount: { $gt: 0 } }, { $inc: { usedCount: -1 } }, { session });
    }
    if (o.to === 'completed') {
      if (updated.customer?.salonCustomerId) await recordVisit(session, String(updated.customer.salonCustomerId), now, updated.totalPaise);
      await accrueCommission(session, updated);
    }
    const ids = o.event ? await notifications.recordAppointmentEvent(session, updated, o.event) : [];
    return { appointment: updated, ids };
  });
  await afterCommit(appointment, ids);
  return appointment;
}

// ---------------- the named actions ----------------

export function acceptBooking(id: string, actor: Actor, scope: Scope) {
  return transition(id, { from: ['pending'], to: 'confirmed', actor, scope, event: 'confirmed' });
}

export function rejectBooking(id: string, actor: Actor, scope: Scope, reason?: string) {
  return transition(id, { from: ['pending'], to: 'rejected', actor, scope, event: 'rejected', cancellation: { by: 'salon', reason } });
}

/** A booking can be started (or completed straight away) up to this long before its start time. */
export const EARLY_START_MIN = 30;
const earliestStartCutoff = () => new Date(clock.now().getTime() + EARLY_START_MIN * 60_000);

export function startBooking(id: string, actor: Actor, scope: Scope) {
  return transition(id, {
    from: ['confirmed'], to: 'in_progress', actor, scope, event: null,
    extraFilter: { startAt: { $lte: earliestStartCutoff() } },
    extraFailMessage: `You can start a booking at most ${EARLY_START_MIN} minutes before its time`,
  });
}

export function completeBooking(id: string, actor: Actor, scope: Scope) {
  return transition(id, {
    from: ['confirmed', 'in_progress'], to: 'completed', actor, scope, event: 'completed',
    extraFilter: { $or: [{ status: 'in_progress' }, { startAt: { $lte: earliestStartCutoff() } }] },
    extraFailMessage: 'This booking has not started yet',
  });
}

export function noShowBooking(id: string, actor: Actor, scope: Scope) {
  return transition(id, {
    from: ['confirmed'], to: 'no_show', actor, scope, event: null,
    extraFilter: { startAt: { $lte: clock.now() } },
    extraFailMessage: 'You can mark a no-show only after the booking time has started',
  });
}

export function salonCancelBooking(id: string, actor: Actor, scope: Scope, reason?: string) {
  return transition(id, { from: ['pending', 'confirmed', 'in_progress'], to: 'cancelled', actor, scope, event: 'cancelled', cancellation: { by: 'salon', reason } });
}

/** Customer cancel: only up to startAt − cancellationWindowMin (checked atomically in the update). */
export async function customerCancelBooking(id: string, actor: Actor, userId: string, reason?: string) {
  const appt = await getAppointment(id, { customerUserId: userId });
  const salon = await getSalonById(String(appt.salonId));
  const windowMin = salon.settings?.cancellationWindowMin ?? 120;
  const latestStart = new Date(clock.now().getTime() + windowMin * 60_000);
  return transition(id, {
    from: ['pending', 'confirmed'],
    to: 'cancelled',
    actor,
    scope: { customerUserId: userId },
    event: 'cancelled',
    cancellation: { by: 'customer', reason },
    extraFilter: { startAt: { $gte: latestStart } },
    extraFailMessage: `Free cancellation ends ${windowMin >= 60 ? `${windowMin / 60} hours` : `${windowMin} minutes`} before the appointment. Please call the salon.`,
  });
}

/** Used by the worker and the sweeper. */
export async function expireIfOverdue(id: string): Promise<boolean> {
  try {
    await transition(id, {
      from: ['pending'],
      to: 'expired',
      actor: { userId: null, role: 'system' },
      scope: {},
      event: 'expired',
      cancellation: { by: 'system', reason: 'Not approved in time' },
      extraFilter: { pendingExpiresAt: { $lte: clock.now() } },
    });
    return true;
  } catch (e) {
    if (e instanceof AppError && (e.code === 'CONFLICT' || e.code === 'NOT_FOUND')) return false;
    throw e;
  }
}

// ---------------- reschedule ----------------

export interface RescheduleInput {
  startAt: Date;
  /** undefined = keep the stylist; 'any' = any free stylist */
  stylist?: 'any' | string;
  overrideRules?: boolean;
  asCustomer: boolean;
}

async function rescheduleAttempt(
  session: ClientSession,
  id: string,
  scope: Scope,
  input: RescheduleInput,
  stylistId: string,
  actor: Actor,
): Promise<{ appointment: AppointmentDoc; ids: string[] }> {
  const now = clock.now();
  const appt = (await Appointment.findOne({ _id: id, ...scopeFilter(scope), status: { $in: ['pending', 'confirmed'] } }).session(session).lean()) as AppointmentDoc | null;
  if (!appt) throw Errors.conflict('This booking can no longer be moved');
  const salon = await getSalonById(String(appt.salonId), session);
  const stylist = (await Staff.findOne({ _id: stylistId, salonId: appt.salonId, active: true }).session(session).lean()) as StaffDoc | null;
  if (!stylist) throw Errors.notFound('Stylist');
  const need = Math.round((appt.blockEndAt.getTime() - appt.startAt.getTime()) / (SLOT_MINUTES * 60_000));

  // free the old blocks first (same transaction: if the new time fails, they come back on rollback)
  await SlotBlock.deleteMany({ appointmentId: appt._id }, { session });

  const date = utcToZoned(input.startAt, salon.timezone).date;
  const { start, end } = dayBounds(date, salon.timezone);
  const occupied = await loadOccupied([stylistId], start, end, { session });
  const source = input.asCustomer ? 'online' : 'owner';
  const day = computeDay({
    date,
    now,
    salon: toEngineSalon(salon),
    stylists: [toEngineStylist(stylist)],
    occupied,
    serviceIds: appt.items.map((i) => String(i.serviceId)),
    totalDurationMin: appt.totalDurationMin,
    leadTimeMin: leadTimeFor(source, salon),
    enforceAdvanceWindow: input.asCustomer,
    ignoreRules: !input.asCustomer && !!input.overrideRules,
    needOverride: need,
  });
  const sd = day.stylists[0]!;
  if (!sd.eligible) throw Errors.badRequest(`${stylist.name} doesn't do all of these services`);
  if (!sd.starts.includes(input.startAt.getTime())) throw Errors.slotTaken({ reason: sd.working ? 'not_free' : 'not_working' });

  const set: Record<string, unknown> = {
    stylistId: stylist._id,
    startAt: input.startAt,
    endAt: new Date(input.startAt.getTime() + appt.totalDurationMin * 60_000),
    blockEndAt: new Date(input.startAt.getTime() + need * SLOT_MINUTES * 60_000),
    rescheduledFrom: appt.startAt,
    anyStylistRequested: input.stylist === 'any' ? true : appt.anyStylistRequested,
  };
  if (!input.asCustomer && input.overrideRules) set.overrideRules = true;
  if (input.asCustomer && appt.source === 'online' && salon.settings?.autoConfirmOnline === false) {
    set.status = 'pending';
    set.pendingExpiresAt = new Date(Math.min(now.getTime() + (salon.settings?.approvalTimeoutMin ?? 60) * 60_000, input.startAt.getTime()));
  }
  const updated = (await Appointment.findOneAndUpdate(
    { _id: appt._id },
    { $set: set, $push: { history: { at: now, byUserId: actor.userId ? new Types.ObjectId(actor.userId) : null, action: 'rescheduled', note: appt.startAt.toISOString() } } },
    { session, returnDocument: 'after' },
  ).lean()) as AppointmentDoc;
  await SlotBlock.insertMany(
    blockStartsFor(input.startAt, need).map((slotStart) => ({ salonId: appt.salonId, stylistId: stylist._id, slotStart, appointmentId: appt._id })),
    { session, ordered: true },
  );
  const ids = await notifications.recordAppointmentEvent(session, updated, 'rescheduled');
  return { appointment: updated, ids };
}

export async function rescheduleBooking(id: string, scope: Scope, input: RescheduleInput, actor: Actor): Promise<AppointmentDoc> {
  const appt = await getAppointment(id, scope);
  if (!['pending', 'confirmed'].includes(appt.status)) throw Errors.conflict(`This booking is already ${STATUS_WORDS[appt.status]}`);
  const salon = await getSalonById(String(appt.salonId));
  if (input.startAt.getTime() % (SLOT_MINUTES * 60_000) !== 0) throw Errors.badRequest('Start time must be on a 15-minute boundary');
  if (input.asCustomer) {
    const windowMin = salon.settings?.cancellationWindowMin ?? 120;
    if (appt.startAt.getTime() - clock.now().getTime() < windowMin * 60_000) {
      throw Errors.conflict('It’s too close to the appointment to change it online. Please call the salon.');
    }
  }
  if (scope.stylistId && input.stylist && input.stylist !== scope.stylistId) throw Errors.forbidden('Staff can only move bookings within their own calendar');

  let candidates: string[];
  if (input.stylist === undefined) candidates = [String(appt.stylistId)];
  else if (input.stylist !== 'any') candidates = [input.stylist];
  else {
    const stylists = await getActiveStylists(String(appt.salonId));
    const date = utcToZoned(input.startAt, salon.timezone).date;
    const { start, end } = dayBounds(date, salon.timezone);
    const occupied = await loadOccupied(stylists.map((s) => String(s._id)), start, end, { excludeAppointmentId: id });
    const need = Math.round((appt.blockEndAt.getTime() - appt.startAt.getTime()) / (SLOT_MINUTES * 60_000));
    const day = computeDay({
      date,
      now: clock.now(),
      salon: toEngineSalon(salon),
      stylists: stylists.map(toEngineStylist),
      occupied,
      serviceIds: appt.items.map((i) => String(i.serviceId)),
      totalDurationMin: appt.totalDurationMin,
      leadTimeMin: leadTimeFor(input.asCustomer ? 'online' : 'owner', salon),
      enforceAdvanceWindow: input.asCustomer,
      needOverride: need,
    });
    candidates = day.stylists
      .filter((s) => s.starts.includes(input.startAt.getTime()))
      .sort((a, b) => (a.stylistId === String(appt.stylistId) ? -1 : b.stylistId === String(appt.stylistId) ? 1 : 0))
      .map((s) => s.stylistId);
    if (!candidates.length) throw Errors.slotTaken({ reason: 'no_stylist_free' });
  }

  for (const stylistId of candidates) {
    try {
      const { appointment, ids } = await withTxn((session) => rescheduleAttempt(session, id, scope, input, stylistId, actor));
      await afterCommit(appointment, ids);
      return appointment;
    } catch (e) {
      if (!(isSlotConflict(e) || (e instanceof AppError && e.code === 'SLOT_TAKEN'))) throw e;
    }
  }
  throw Errors.slotTaken({ reason: 'taken' });
}

// ---------------- reads ----------------

export async function listForCustomer(userId: string, scope: 'upcoming' | 'past'): Promise<AppointmentDoc[]> {
  const now = clock.now();
  const filter: Record<string, unknown> = { 'customer.userId': new Types.ObjectId(userId) };
  if (scope === 'upcoming') {
    filter.status = { $in: ['pending', 'confirmed', 'in_progress'] };
    filter.blockEndAt = { $gt: now };
    return (await Appointment.find(filter).sort({ startAt: 1 }).limit(50).lean()) as AppointmentDoc[];
  }
  filter.$or = [{ status: { $in: ['completed', 'cancelled', 'rejected', 'expired', 'no_show'] } }, { blockEndAt: { $lte: now } }];
  return (await Appointment.find(filter).sort({ startAt: -1 }).limit(50).lean()) as AppointmentDoc[];
}

export async function listForSalon(
  salonId: string,
  q: { date?: string; status?: AppointmentStatus; stylistId?: string; source?: string },
  tz: string,
  staffId: string | null,
): Promise<AppointmentDoc[]> {
  const filter: Record<string, unknown> = { salonId: new Types.ObjectId(salonId) };
  if (q.date) {
    const { start, end } = dayBounds(q.date, tz);
    filter.startAt = { $gte: start, $lt: end };
  }
  if (q.status) filter.status = q.status;
  if (q.source) filter.source = q.source;
  if (staffId) filter.stylistId = new Types.ObjectId(staffId);
  else if (q.stylistId) filter.stylistId = new Types.ObjectId(q.stylistId);
  return (await Appointment.find(filter).sort({ startAt: q.date ? 1 : -1 }).limit(q.date ? 500 : 100).lean()) as AppointmentDoc[];
}
