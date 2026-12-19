import mongoose, { type ClientSession } from 'mongoose';
import { logger } from './logger';

export const SLOT_INDEX_NAME = 'uniq_stylist_slot';

/** Database name: the one in the URL, else "salonos" (Atlas connection strings usually have none). */
export function connectOptionsFor(url: string): { dbName?: string } {
  const afterHost = url.replace(/^mongodb(\+srv)?:\/\/[^/]*/, '');
  const name = afterHost.replace(/^\//, '').split('?')[0] ?? '';
  return name ? {} : { dbName: 'salonos' };
}

export async function connectDb(url: string): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(url, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 8000, ...connectOptionsFor(url) });
  await ensureIndexes();
  logger.info('MongoDB connected');
}

export async function disconnectDb(): Promise<void> {
  await mongoose.disconnect();
}

/**
 * Creates every collection and index up front (indexes built in the background could still be missing when
 * the first booking arrives). Refuses to continue if the double-booking guard index is missing.
 */
export async function ensureIndexes(): Promise<void> {
  // Make sure every model file is loaded.
  await import('../models');
  for (const model of Object.values(mongoose.models)) {
    try {
      await model.createCollection();
    } catch (e) {
      if ((e as { codeName?: string }).codeName !== 'NamespaceExists') throw e;
    }
    await model.syncIndexes();
  }
  const indexes = await mongoose.connection.collection('slotblocks').indexes();
  const guard = indexes.find((i) => i.name === SLOT_INDEX_NAME);
  if (!guard?.unique) {
    throw new Error(`Refusing to start: unique index ${SLOT_INDEX_NAME} on slotblocks {stylistId, slotStart} is missing`);
  }
}

/**
 * Runs fn inside one MongoDB transaction. The driver retries the whole callback on transient errors
 * (e.g. WriteConflict), so fn must be safe to run again.
 */
export async function withTxn<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
    );
    return result as T;
  } finally {
    await session.endSession();
  }
}

function errText(e: unknown): string {
  const anyE = e as { message?: string; errmsg?: string; writeErrors?: Array<{ errmsg?: string; err?: { errmsg?: string } }> };
  return [anyE?.message, anyE?.errmsg, ...(anyE?.writeErrors ?? []).map((w) => w?.errmsg ?? w?.err?.errmsg)].filter(Boolean).join(' | ');
}

export function errCode(e: unknown): number | undefined {
  const anyE = e as { code?: number; writeErrors?: Array<{ code?: number }> };
  return anyE?.code ?? anyE?.writeErrors?.[0]?.code;
}

/** Duplicate key on a specific index (by name). */
export function isDuplicateOn(e: unknown, indexName: string): boolean {
  return errCode(e) === 11000 && errText(e).includes(indexName);
}

/** "Someone else took this slot first": duplicate on the slot guard, or a write conflict that survived retries. */
export function isSlotConflict(e: unknown): boolean {
  return isDuplicateOn(e, SLOT_INDEX_NAME) || errCode(e) === 112;
}
