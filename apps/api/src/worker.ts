import { env } from './config/env';
import { connectDb } from './lib/db';
import { logger } from './lib/logger';
import { startWorker } from './modules/notifications/worker';

async function main(): Promise<void> {
  await connectDb(env.MONGO_URL);
  await startWorker();
  logger.info('SalonOS worker started');
}

main().catch((e) => {
  logger.fatal({ err: e }, 'Worker failed to start');
  process.exit(1);
});
