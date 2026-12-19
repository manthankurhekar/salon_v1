/** Pieces used when hosting on one free server: in-process jobs, serving the website, Atlas-style URLs. */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import supertest from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { connectOptionsFor } from '../src/lib/db';
import { LocalQueue, setLocalJobRunner } from '../src/lib/queue';

afterEach(() => {
  vi.useRealTimers();
  env.WEB_DIST_DIR = '';
});

describe('LocalQueue (QUEUE_DRIVER=local)', () => {
  it('runs a job after its delay, replaces a job with the same id, and can remove one', async () => {
    vi.useFakeTimers();
    const ran: string[] = [];
    setLocalJobRunner(async (name, data) => void ran.push(`${name}:${String(data.n)}`));
    const q = new LocalQueue();
    await q.add('notify', { n: 1 }, { jobId: 'a', delayMs: 1000 });
    await q.add('notify', { n: 2 }, { jobId: 'a', delayMs: 2000 }); // replaces n=1
    await q.add('notify', { n: 3 }, { jobId: 'b', delayMs: 500 });
    await q.remove('b');
    await q.add('expire-pending', { n: 4 }, { delayMs: 0 });
    await vi.advanceTimersByTimeAsync(2500);
    expect(ran).toEqual(['expire-pending:4', 'notify:2']);
    await q.close();
  });

  it('leaves jobs more than ~24 days away to the sweep (setTimeout cannot wait that long)', async () => {
    vi.useFakeTimers();
    const ran: string[] = [];
    setLocalJobRunner(async (name) => void ran.push(name));
    const q = new LocalQueue();
    await q.add('notify', {}, { jobId: 'far', delayMs: 30 * 86_400_000 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(ran).toEqual([]);
    await q.close();
  });
});

describe('database name', () => {
  it('uses the name in the URL, else "salonos" (Atlas strings usually have none)', () => {
    expect(connectOptionsFor('mongodb://127.0.0.1:27118/salonos?replicaSet=rs0')).toEqual({});
    expect(connectOptionsFor('mongodb+srv://u:p@cluster0.abc.mongodb.net/?retryWrites=true&w=majority')).toEqual({ dbName: 'salonos' });
    expect(connectOptionsFor('mongodb+srv://u:p@cluster0.abc.mongodb.net')).toEqual({ dbName: 'salonos' });
    expect(connectOptionsFor('mongodb+srv://u:p@cluster0.abc.mongodb.net/mydb?w=majority')).toEqual({});
  });
});

describe('serving the website from the API (WEB_DIST_DIR)', () => {
  function fakeDist(): string {
    const dir = mkdtempSync(path.join(tmpdir(), 'salonos-dist-'));
    mkdirSync(path.join(dir, 'assets'));
    writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>SalonOS</title>');
    writeFileSync(path.join(dir, 'assets', 'app-abc123.js'), 'console.log(1)');
    writeFileSync(path.join(dir, 'sw.js'), '// service worker');
    return dir;
  }

  it('serves files, sends index.html for app links, and keeps /api answers as JSON', async () => {
    env.WEB_DIST_DIR = fakeDist();
    const web = supertest(createApp());

    const home = await web.get('/');
    expect(home.status).toBe(200);
    expect(home.text).toContain('<title>SalonOS</title>');
    expect(home.headers['cache-control']).toBe('no-cache');

    const deepLink = await web.get('/salons/luxe-co-studio-bandra-west');
    expect(deepLink.status).toBe(200);
    expect(deepLink.text).toContain('<title>SalonOS</title>');

    const asset = await web.get('/assets/app-abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');
    expect((await web.get('/sw.js')).headers['cache-control']).toBe('no-cache');

    const missingApi = await web.get('/api/v1/nope');
    expect(missingApi.status).toBe(404);
    expect(missingApi.body.error.code).toBe('NOT_FOUND');
    expect((await web.get('/api/v1/health')).body.ok).toBe(true);
  });
});
