import { Queue, Worker } from 'bullmq';
import { env } from '../../config/env';
import { disconnectDb } from '../../lib/db';
import { logger } from '../../lib/logger';
import { closeQueue, QUEUE_NAME } from '../../lib/queue';
import { closeRedis, getRedis } from '../../lib/redis';
import { processJob } from './processor';

export { processJob, sweep } from './processor';

export const WORKER_CONCURRENCY = 5;
export const SWEEP_EVERY_MS = 60_000;
export const SWEEP_SCHEDULER_ID = 'sweep-every-minute';

export interface WorkerHandle {
  /** stops taking jobs, waits for running ones, closes the scheduler queue (not the shared Redis/DB) */
  close(): Promise<void>;
}

/**
 * Starts the BullMQ worker (notify, expire-pending, sweep) and the repeatable one-minute 'sweep' job.
 * With handleSignals (default) it also shuts down cleanly on SIGINT/SIGTERM.
 */
export async function startWorker(opts: { handleSignals?: boolean } = {}): Promise<WorkerHandle> {
  if (env.QUEUE_DRIVER !== 'bullmq') {
    logger.warn({ driver: env.QUEUE_DRIVER }, 'QUEUE_DRIVER is not bullmq: jobs re-queued by the sweeper will not reach Redis');
  }
  const connection = getRedis();
  const worker = new Worker(QUEUE_NAME, (job) => processJob(job.name, (job.data ?? {}) as Record<string, unknown>), {
    connection,
    concurrency: WORKER_CONCURRENCY,
  });
  worker.on('failed', (job, err) => {
    logger.warn({ jobId: job?.id, name: job?.name, attemptsMade: job?.attemptsMade, err: err?.message }, 'Job failed');
  });
  worker.on('error', (err) => logger.error({ err: err?.message }, 'Worker error'));

  // Upsert is safe to repeat on every start: the same scheduler id is updated, never duplicated.
  const scheduler = new Queue(QUEUE_NAME, { connection });
  await scheduler.upsertJobScheduler(
    SWEEP_SCHEDULER_ID,
    { every: SWEEP_EVERY_MS },
    { name: 'sweep', data: {}, opts: { removeOnComplete: 50, removeOnFail: 200 } },
  );
  logger.info({ queue: QUEUE_NAME, concurrency: WORKER_CONCURRENCY, sweepEveryMs: SWEEP_EVERY_MS }, 'Worker listening');

  let closing: Promise<void> | null = null;
  const handle: WorkerHandle = {
    close() {
      closing ??= (async () => {
        await worker.close();
        await scheduler.close();
      })();
      return closing;
    },
  };

  if (opts.handleSignals !== false) {
    const shutdown = (signal: string) => {
      logger.info({ signal }, 'Worker shutting down');
      const force = setTimeout(() => process.exit(1), 30_000);
      force.unref();
      handle
        .close()
        .then(() => closeQueue())
        .then(() => closeRedis())
        .then(() => disconnectDb())
        .then(() => process.exit(0))
        .catch((e: unknown) => {
          logger.error({ err: e instanceof Error ? e.message : String(e) }, 'Worker shutdown failed');
          process.exit(1);
        });
    };
    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('SIGTERM', () => shutdown('SIGTERM'));
  }
  return handle;
}
