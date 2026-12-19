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

let queue: JobQueue | null = null;

export function getQueue(): JobQueue {
  if (!queue) {
    queue = env.QUEUE_DRIVER === 'bullmq' ? new BullQueue() : new InlineQueue();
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
