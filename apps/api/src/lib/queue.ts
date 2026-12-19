import { randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { env } from '../config/env';
import { logger } from './logger';
import { getRedis } from './redis';

export const QUEUE_NAME = 'salonos';
export type JobName = 'notify' | 'expire-pending' | 'sweep' | 'complete-followups';

export interface JobOptions {
  /** run after this many ms (delayed job) */
  delayMs?: number;
  /** stable id so the job can be removed/deduplicated. Must not contain ':' (BullMQ rule). */
  jobId?: string;
}

export interface JobQueue {
  add(name: JobName, data: Record<string, unknown>, opts?: JobOptions): Promise<void>;
  remove(jobId: string): Promise<void>;
  close(): Promise<void>;
}

/** Production/dev queue backed by Redis. */
class BullQueue implements JobQueue {
  private q = new Queue(QUEUE_NAME, {
    connection: getRedis(),
    defaultJobOptions: { attempts: 5, backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: 1000, removeOnFail: 5000 },
  });
  async add(name: JobName, data: Record<string, unknown>, opts: JobOptions = {}): Promise<void> {
    await this.q.add(name, data, { delay: Math.max(0, opts.delayMs ?? 0), jobId: opts.jobId });
  }
  async remove(jobId: string): Promise<void> {
    await this.q.remove(jobId).catch(() => 0);
  }
  async close(): Promise<void> {
    await this.q.close();
  }
}

export interface RecordedJob {
  name: JobName;
  data: Record<string, unknown>;
  opts: JobOptions;
}

/** In-process queue for tests (and Redis-less runs): just records jobs; tests run them explicitly. */
export class InlineQueue implements JobQueue {
  jobs: RecordedJob[] = [];
  async add(name: JobName, data: Record<string, unknown>, opts: JobOptions = {}): Promise<void> {
    if (opts.jobId) this.jobs = this.jobs.filter((j) => j.opts.jobId !== opts.jobId);
    this.jobs.push({ name, data, opts });
  }
  async remove(jobId: string): Promise<void> {
    this.jobs = this.jobs.filter((j) => j.opts.jobId !== jobId);
  }
  async close(): Promise<void> {
    this.jobs = [];
  }
}

/** setTimeout can't wait longer than this (about 24.8 days); later jobs are left to the sweep. */
const MAX_TIMER_MS = 2_147_483_647;
type JobRunner = (name: JobName, data: Record<string, unknown>) => Promise<void>;
let localRunner: JobRunner | null = null;

/** The local queue needs the job runner (the notifications processor); registered at startup to avoid an import cycle. */
export function setLocalJobRunner(run: JobRunner): void {
  localRunner = run;
}

/**
 * One-server queue without Redis (for free hosting): jobs run in this process on timers. Timers are lost when the
 * process stops, but every job's real state is in MongoDB and the one-minute sweep re-queues due messages and
 * expires overdue requests, so a restart only delays things.
 */
export class LocalQueue implements JobQueue {
  private timers = new Map<string, NodeJS.Timeout>();
  async add(name: JobName, data: Record<string, unknown>, opts: JobOptions = {}): Promise<void> {
    const delay = Math.max(0, opts.delayMs ?? 0);
    if (delay > MAX_TIMER_MS) return; // the sweep picks it up when it is due
    const key = opts.jobId ?? randomUUID();
    clearTimeout(this.timers.get(key));
    const timer = setTimeout(() => {
      this.timers.delete(key);
      if (!localRunner) return void logger.warn({ name }, 'local queue: no job runner registered');
      localRunner(name, data).catch((err: unknown) =>
        logger.warn({ name, jobId: key, err: err instanceof Error ? err.message : String(err) }, 'local job failed (the sweep will retry)'),
      );
    }, delay);
    timer.unref();
    this.timers.set(key, timer);
  }
  async remove(jobId: string): Promise<void> {
    clearTimeout(this.timers.get(jobId));
    this.timers.delete(jobId);
  }
  async close(): Promise<void> {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }
}

let queue: JobQueue | null = null;

export function getQueue(): JobQueue {
  if (!queue) {
    queue = env.QUEUE_DRIVER === 'bullmq' ? new BullQueue() : env.QUEUE_DRIVER === 'local' ? new LocalQueue() : new InlineQueue();
    logger.debug({ driver: env.QUEUE_DRIVER }, 'job queue ready');
  }
  return queue;
}

/** Tests can swap the queue. */
export function setQueue(q: JobQueue): void {
  queue = q;
}

export async function closeQueue(): Promise<void> {
  if (queue) await queue.close();
  queue = null;
}
