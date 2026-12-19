import { env } from './config/env';
import { createApp } from './app';
import { connectDb, disconnectDb } from './lib/db';
import { logger } from './lib/logger';
import { closeQueue } from './lib/queue';
import { closeRedis } from './lib/redis';

async function main(): Promise<void> {
  await connectDb(env.MONGO_URL);
  const app = createApp();
  const server = app.listen(env.API_PORT, () => {
    logger.info(`SalonOS API on http://localhost:${env.API_PORT}  (docs: /api/docs)`);
  });
  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down`);
    server.close();
    await closeQueue().catch(() => undefined);
    await closeRedis();
    await disconnectDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((e) => {
  logger.fatal({ err: e }, 'API failed to start');
  // eslint-disable-next-line no-console
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
