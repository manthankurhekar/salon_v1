import mongoose from 'mongoose';
import { afterAll, beforeAll, inject } from 'vitest';
import { ensureIndexes } from '../src/lib/db';

/** Each test file gets its own database on the shared replica set. */
beforeAll(async () => {
  const dbName = `t_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  await mongoose.connect(inject('mongoUri'), { dbName, autoIndex: false, autoCreate: false });
  await ensureIndexes();
});

afterAll(async () => {
  await mongoose.connection.dropDatabase().catch(() => undefined);
  await mongoose.disconnect();
});
