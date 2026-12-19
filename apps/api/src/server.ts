import { env } from './config/env';
import { createApp } from './app';
import { connectDb, disconnectDb } from './lib/db';
import { logger } from './lib/logger';
import { closeQueue, setLocalJobRunner } from './lib/queue';
import { closeRedis } from './lib/redis';

async function main(): Promise<void> {
  await connectDb(env.MONGO_URL);
  const stopLocalJobs = env.QUEUE_DRIVER === 'local' ? await startLocalJobs() : () => undefined;
  const app = createApp();
  const server = app.listen(env.API_PORT, () => {
    logger.info(`SalonOS API on http://localhost:${env.API_PORT}  (docs: /api/docs)`);
  });
  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close();
    stopLocalJobs();
    await closeQueue().catch(() => undefined);
    await closeRedis();
    await disconnectDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

/** QUEUE_DRIVER=local: jobs run inside this process, plus the one-minute sweep (no Redis, no separate worker). */
async function startLocalJobs(): Promise<() => void> {
  const { processJob, sweep } = await import('./modules/notifications/processor');
  setLocalJobRunner(processJob);
  const runSweep = () => void sweep().catch((err: unknown) => logger.error({ err: err instanceof Error ? err.message : String(err) }, 'sweep failed'));
  runSweep(); // catch up on anything that came due while the server was asleep
  const every = setInterval(runSweep, 60_000);
  logger.info('Background jobs run inside the API (QUEUE_DRIVER=local)');
  return () => clearInterval(every);
}

main().catch((e) => {
  logger.fatal({ err: e }, 'API failed to start');
  // eslint-disable-next-line no-console
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
