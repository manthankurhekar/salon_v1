import {
  addDaysToDate,
  DEFAULT_TIMEZONE,
  formatDateShort,
  formatINR,
  formatTime12,
  utcToZoned,
  zonedToUtc,
  type NotificationDTO,
  type NotificationType,
} from '@salonos/shared';
import { Types, type ClientSession } from 'mongoose';
import { clock } from '../../lib/clock';
import { Errors } from '../../lib/errors';
import { iso } from '../../lib/ids';
import { logger } from '../../lib/logger';
import { getQueue } from '../../lib/queue';
import { Appointment, type AppointmentDoc } from '../appointments/appointment.model';
import { Salon } from '../salons/salon.model';
import { Staff } from '../staff/staff.model';
import { Notification, type NotificationDoc } from './notification.model';
import type { AppointmentEvent, NotificationsPort } from './notifications.port';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const REMINDER_TYPES = ['reminder_24h', 'reminder_2h'] as const satisfies readonly NotificationType[];
/** A reminder whose send time is in the past or closer than this is not created. */
export const REMINDER_MIN_LEAD_MS = 5 * MINUTE;
export const FEEDBACK_DELAY_MS = 2 * HOUR;
export const FOLLOW_UP_DELAY_MS = 21 * DAY;
/** Follow-ups are sent only between these local times (minutes from midnight, salon timezone = IST). */
export const FOLLOW_UP_WINDOW = { startMin: 10 * 60, endMin: 20 * 60 } as const;

export function isReminderType(type: string): boolean {
  return (REMINDER_TYPES as readonly string[]).includes(type);
}

/** BullMQ job ids may not contain ':'. */
export function notifyJobId(notificationId: string): string {
  return `notify__${notificationId}`;
}

/**
 * Moves an instant into the send window in the given timezone:
 * before 10:00 → 10:00 the same day; after 20:00 → 10:00 the next day; otherwise unchanged.
 */
export function intoSendWindow(at: Date, tz: string = DEFAULT_TIMEZONE): Date {
  const local = utcToZoned(at, tz);
  if (local.minutes < FOLLOW_UP_WINDOW.startMin) return zonedToUtc(local.date, FOLLOW_UP_WINDOW.startMin, tz);
  if (local.minutes > FOLLOW_UP_WINDOW.endMin) return zonedToUtc(addDaysToDate(local.date, 1), FOLLOW_UP_WINDOW.startMin, tz);
  return at;
}

/** Message params saved on each row. Every value is a string so templates and providers can use them as is. */
async function buildParams(session: ClientSession, appt: AppointmentDoc): Promise<{ params: Record<string, string>; tz: string }> {
  // One after the other: MongoDB does not allow parallel operations inside one transaction session.
  const salon = await Salon.findById(appt.salonId).select('name timezone phone').session(session).lean();
  const stylist = await Staff.findById(appt.stylistId).select('name').session(session).lean();
  const tz = salon?.timezone || DEFAULT_TIMEZONE;
  const startAt = new Date(appt.startAt);
  const params: Record<string, string> = {
    customerName: appt.customer?.name ?? '',
    salonName: salon?.name ?? '',
    stylistName: stylist?.name ?? 'your stylist',
    services: (appt.items ?? [])
      .map((i) => i.name)
      .filter(Boolean)
      .join(' + '),
    date: formatDateShort(utcToZoned(startAt, tz).date),
    time: formatTime12(startAt, tz),
    total: formatINR(appt.totalPaise ?? 0),
    forStartAt: startAt.toISOString(),
    salonPhone: salon?.phone ?? '',
  };
  return { params, tz };
}

/** Marks this appointment's reminder rows that are still waiting as 'skipped' (same transaction). */
async function skipQueuedReminders(session: ClientSession, appointmentId: Types.ObjectId, reason: string): Promise<void> {
  await Notification.updateMany(
    { appointmentId, type: { $in: REMINDER_TYPES }, status: 'queued' },
    { $set: { status: 'skipped', error: reason } },
    { session },
  );
}

async function recordAppointmentEvent(session: ClientSession, appointment: AppointmentDoc, event: AppointmentEvent): Promise<string[]> {
  const now = clock.now();
  const { params, tz } = await buildParams(session, appointment);
  const rows: Array<Record<string, unknown>> = [];
  const add = (type: NotificationType, sendAfter: Date) => {
    rows.push({
      salonId: appointment.salonId,
      appointmentId: appointment._id,
      userId: appointment.customer?.userId ?? null,
      type,
      channel: 'none',
      to: appointment.customer?.phone ?? null,
      templateKey: type,
      params,
      status: 'queued',
      attempts: 0,
      sendAfter,
    });
  };
  const addReminders = () => {
    const start = new Date(appointment.startAt).getTime();
    for (const [type, before] of [
      ['reminder_24h', 24 * HOUR],
      ['reminder_2h', 2 * HOUR],
    ] as const) {
      const at = start - before;
      if (at - now.getTime() >= REMINDER_MIN_LEAD_MS) add(type, new Date(at));
    }
  };

  switch (event) {
    case 'requested':
      add('booking_requested', now);
      break;
    case 'confirmed':
      // A second "confirmed" for the same booking must not leave two sets of reminders.
      await skipQueuedReminders(session, appointment._id, 'replaced');
      add('booking_confirmed', now);
      addReminders();
      break;
    case 'rescheduled':
      await skipQueuedReminders(session, appointment._id, 'rescheduled');
      add('booking_rescheduled', now);
      // A customer reschedule at an approval salon goes back to pending: reminders come with the next "confirmed".
      if (appointment.status === 'confirmed') addReminders();
      break;
    case 'cancelled':
    case 'rejected':
    case 'expired':
      await skipQueuedReminders(session, appointment._id, event);
      add(`booking_${event}`, now);
      break;
    case 'completed': {
      await skipQueuedReminders(session, appointment._id, 'completed');
      add('feedback_request', new Date(new Date(appointment.endAt).getTime() + FEEDBACK_DELAY_MS));
      const completedAt = appointment.completedAt ? new Date(appointment.completedAt) : now;
      add('follow_up', intoSendWindow(new Date(completedAt.getTime() + FOLLOW_UP_DELAY_MS), tz));
      break;
    }
    default:
      logger.warn({ event, appointmentId: String(appointment._id) }, 'Unknown appointment event, no notification written');
      return [];
  }

  if (!rows.length) return [];
  const docs = await Notification.insertMany(rows, { session });
  return docs.map((d) => String(d._id));
}

async function dispatchNotifications(ids: string[]): Promise<void> {
  try {
    const valid = (Array.isArray(ids) ? ids : []).filter((id) => Types.ObjectId.isValid(id));
    if (!valid.length) return;
    const rows = await Notification.find({ _id: { $in: valid }, status: 'queued' }).select('_id sendAfter').lean();
    const now = clock.now().getTime();
    const queue = getQueue();
    const results = await Promise.allSettled(
      rows.map((r) => {
        const id = String(r._id);
        return queue.add('notify', { notificationId: id }, { jobId: notifyJobId(id), delayMs: Math.max(0, r.sendAfter.getTime() - now) });
      }),
    );
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length) {
      logger.error(
        { failed: failed.length, total: rows.length, err: String((failed[0] as PromiseRejectedResult).reason) },
        'Could not add some notification jobs; the sweeper will re-queue them',
      );
    }
  } catch (e) {
    logger.error({ err: e instanceof Error ? e.message : String(e), count: ids?.length ?? 0 }, 'dispatchNotifications failed; the sweeper will re-queue');
  }
}

/** The ONLY implementation of the port the booking module codes against. */
export const notifications: NotificationsPort = { recordAppointmentEvent, dispatchNotifications };

export function toNotificationDTO(n: Pick<NotificationDoc, '_id' | 'type' | 'channel' | 'status' | 'to' | 'sendAfter' | 'sentAt' | 'error'>): NotificationDTO {
  return {
    id: String(n._id),
    type: n.type,
    channel: n.channel,
    status: n.status,
    to: n.to ?? null,
    sendAfter: n.sendAfter.toISOString(),
    sentAt: iso(n.sentAt),
    error: n.error ?? null,
  };
}

/** Owner view: every message written for one booking of this salon, oldest send time first. */
export async function listAppointmentNotifications(salonId: string, appointmentId: string): Promise<NotificationDTO[]> {
  const appt = await Appointment.exists({ _id: appointmentId, salonId });
  if (!appt) throw Errors.notFound('Appointment');
  const rows = await Notification.find({ appointmentId, salonId }).sort({ sendAfter: 1, _id: 1 }).lean();
  return rows.map(toNotificationDTO);
}
