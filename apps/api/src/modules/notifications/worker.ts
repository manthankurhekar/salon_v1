import { logger } from '../../lib/logger';

/** Starts the BullMQ worker (notify, expire-pending, sweep). Stub — implemented by the notifications module. */
export async function startWorker(): Promise<void> {
  logger.warn('Worker not implemented yet');
}
