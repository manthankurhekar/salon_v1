import { execSync } from 'node:child_process';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { TestProject } from 'vitest/node';

let replSet: MongoMemoryReplSet | null = null;

function systemMongod(): string | undefined {
  if (process.env.MONGOD_BINARY) return process.env.MONGOD_BINARY;
  try {
    return execSync('command -v mongod', { encoding: 'utf8' }).trim() || undefined;
  } catch {
    return undefined;
  }
}

/** One throwaway single-node replica set (needed for transactions) for the whole test run. */
export async function setup(project: TestProject): Promise<void> {
  const systemBinary = systemMongod();
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    ...(systemBinary ? { binary: { systemBinary } } : {}),
  });
  await replSet.waitUntilRunning();
  project.provide('mongoUri', replSet.getUri());
}

export async function teardown(): Promise<void> {
  await replSet?.stop();
}

declare module 'vitest' {
  export interface ProvidedContext {
    mongoUri: string;
  }
}
