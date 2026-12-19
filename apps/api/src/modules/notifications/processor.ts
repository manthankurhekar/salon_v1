import { maskPhone } from '@salonos/shared';
import { Types } from 'mongoose';
import { env, isProd } from '../../config/env';
import { clock } from '../../lib/clock';
import { logger } from '../../lib/logger';
import { getQueue } from '../../lib/queue';
import { getMessagingProviders, type MessagingProvider } from '../../providers/messaging/messaging.provider';
import { Appointment } from '../appointments/appointment.model';
import { expireOverduePending, expirePendingAppointment } from '../appointments/lifecycle';
import { User } from '../users/user.model';
import { Notification } from './notification.model';
import { isReminderType, notifyJobId } from './notifications.service';
import { renderTemplate } from './templates';

/** Same as the queue's default job attempts, so the row turns 'failed' when BullMQ gives up. */
export const MAX_SEND_ATTEMPTS = 5;
/** The sweeper re-queues a due 'queued' row only if nothing touched it for this long. */
export const SWEEP_STUCK_AFTER_MS = 2 * 60_000;
export const SWEEP_BATCH = 500;
/** A job that runs this much before the row's sendAfter does nothing (the sweeper sends it when due). */
const EARLY_TOLERANCE_MS = 60_000;
/** A reminder is only still valid while the booking is one of these. */
const REMINDER_LIVE_STATUSES = ['pending', 'confirmed'];

type Channel = 'whatsapp' | 'sms' | 'console';

function errMessage(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}

/** Marks a row final only if it is still 'queued' (a second run never overwrites a result). */
async function finish(id: Types.ObjectId, set: Record<string, unknown>): Promise<void> {
  await Notification.updateOne({ _id: id, status: 'queued' }, { $set: set });
}

/**
 * WhatsApp if the customer opted in and it is switched on; else SMS the same way; else, outside production,
 * the console provider (dev: prints the message). Returns the reason when nothing can be sent.
 */
async function chooseChannel(userId: Types.ObjectId | null | undefined): Promise<{ channel: Channel; provider: MessagingProvider } | { skip: string }> {
  const user = userId ? await User.findById(userId).select('consent').lean() : null;
  const wa = !!user?.consent?.whatsapp?.granted;
  const sms = !!user?.consent?.sms?.granted;
  if (!wa && !sms) return { skip: 'no consent' };
  const p = getMessagingProviders();
  if (wa && p.whatsapp.enabled) return { channel: 'whatsapp', provider: p.whatsapp };
  if (sms && p.sms.enabled) return { channel: 'sms', provider: p.sms };
  if ((!isProd || env.DEMO_MODE) && p.console.enabled) return { channel: 'console', provider: p.console };
  return { skip: 'no provider' };
}

async function processNotify(data: Record<string, unknown>): Promise<void> {
  const id = typeof data.notificationId === 'string' ? data.notificationId : '';
  if (!Types.ObjectId.isValid(id)) {
    logger.warn({ notificationId: id }, 'notify job without a valid notificationId, ignored');
    return;
  }
  const n = await Notification.findById(id).lean();
  // Idempotent: a row that is already sent / skipped / failed is never sent again.
  if (!n || n.status !== 'queued') return;
  const params = (n.params ?? {}) as Record<string, unknown>;

  if (isReminderType(n.type)) {
    // Re-read the booking: a leftover job must never send a wrong reminder.
    const appt = n.appointmentId ? await Appointment.findById(n.appointmentId).select('status startAt').lean() : null;
    const forStartAt = typeof params.forStartAt === 'string' ? params.forStartAt : null;
    if (!appt || !REMINDER_LIVE_STATUSES.includes(appt.status) || appt.startAt.toISOString() !== forStartAt) {
      await finish(n._id, { status: 'skipped', error: 'stale', channel: 'none' });
      return;
    }
  }

  if (n.sendAfter.getTime() - clock.now().getTime() > EARLY_TOLERANCE_MS) {
    logger.debug({ notificationId: id }, 'notify job ran before its send time; left queued for the sweeper');
    return;
  }

  const text = renderTemplate(n.templateKey, params);
  const choice = await chooseChannel(n.userId);
  if ('skip' in choice) {
    if (env.NODE_ENV === 'development' && choice.skip === 'no consent') logger.info({ type: n.type }, `[not sent: no consent] ${text}`);
    await finish(n._id, { status: 'skipped', error: choice.skip, channel: 'none' });
    return;
  }
  if (!n.to) {
    await finish(n._id, { status: 'skipped', error: 'no phone', channel: 'none' });
    return;
  }

  const stringParams = Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v == null ? '' : String(v)]));
  try {
    await choice.provider.send({ to: n.to, templateKey: n.templateKey, params: stringParams, text });
  } catch (e) {
    const attempts = (n.attempts ?? 0) + 1;
    const failed = attempts >= MAX_SEND_ATTEMPTS;
    await Notification.updateOne(
      { _id: n._id, status: 'queued' },
      { $set: { channel: choice.channel, error: errMessage(e), ...(failed ? { status: 'failed' } : {}) }, $inc: { attempts: 1 } },
    );
    logger.warn({ notificationId: id, channel: choice.channel, attempts, to: maskPhone(n.to), err: errMessage(e) }, failed ? 'Message failed for good' : 'Message failed, will retry');
    if (failed) return;
    throw e; // BullMQ retries with backoff
  }
  await Notification.updateOne(
    { _id: n._id, status: 'queued' },
    { $set: { status: 'sent', channel: choice.channel, sentAt: clock.now(), error: null }, $inc: { attempts: 1 } },
  );
}

/**
 * The one-minute safety net:
 * (a) expires pending bookings past their approval deadline (a lost 'expire-pending' job can't hold a slot forever);
 * (b) re-queues notification rows that are due but still 'queued' and untouched for 2 minutes (lost job, crash
 *     between commit and dispatch, Redis restart). Their updatedAt is touched so they are not re-swept every minute.
 */
export async function sweep(): Promise<{ expired: number; requeued: number }> {
  let expired = 0;
  try {
    expired = await expireOverduePending();
  } catch (e) {
    logger.error({ err: errMessage(e) }, 'sweep: expireOverduePending failed');
  }

  const now = clock.now();
  const rows = await Notification.find({
    status: 'queued',
    sendAfter: { $lte: now },
    updatedAt: { $lt: new Date(now.getTime() - SWEEP_STUCK_AFTER_MS) },
  })
    .sort({ sendAfter: 1 })
    .limit(SWEEP_BATCH)
    .select('_id')
    .lean();
  if (!rows.length) return { expired, requeued: 0 };

  const ids = rows.map((r) => r._id);
  await Notification.updateMany({ _id: { $in: ids }, status: 'queued' }, { $set: { updatedAt: now } }, { timestamps: false });
  const queue = getQueue();
  for (const r of rows) {
    const id = String(r._id);
    const jobId = notifyJobId(id);
    try {
      // BullMQ ignores an add whose jobId still exists (kept completed/failed jobs), so clear it first.
      // remove() does nothing for a job that is running right now; the add is then a no-op too.
      await queue.remove(jobId);
      await queue.add('notify', { notificationId: id }, { jobId, delayMs: 0 });
    } catch (e) {
      logger.error({ notificationId: id, err: errMessage(e) }, 'sweep: could not re-queue notification');
    }
  }
  if (expired || rows.length) logger.info({ expired, requeued: rows.length }, 'sweep done');
  return { expired, requeued: rows.length };
}

/** Runs one job. Used by the BullMQ worker and directly by tests. Throws to make BullMQ retry. */
export async function processJob(name: string, data: Record<string, unknown>): Promise<void> {
  switch (name) {
    case 'notify':
      return processNotify(data ?? {});
    case 'expire-pending': {
      const appointmentId = typeof data?.appointmentId === 'string' ? data.appointmentId : '';
      if (!Types.ObjectId.isValid(appointmentId)) {
        logger.warn({ appointmentId }, 'expire-pending job without a valid appointmentId, ignored');
        return;
      }
      await expirePendingAppointment(appointmentId);
      return;
    }
    case 'sweep':
      await sweep();
      return;
    default:
      logger.warn({ name }, 'Unknown job name, ignored');
  }
}
