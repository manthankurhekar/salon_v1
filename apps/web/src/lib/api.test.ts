import type { AuthResponse, AuthUser } from '@salonos/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/auth/sessionStore';
import { api, ApiError } from './api';

const user: AuthUser = {
  id: 'u1',
  accountType: 'customer',
  role: 'customer',
  name: 'Aarav K.',
  phone: '+919876543210',
  email: null,
  salonId: null,
  staffId: null,
  consent: { whatsapp: false, sms: false },
  mustChangePassword: false,
};

const auth = (accessToken: string): AuthResponse => ({ accessToken, expiresIn: 900, user });

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const unauthenticated = () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'Log in again' } });

type Call = { url: string; init: RequestInit };

/** fetch mock that answers by URL + Authorization header, and records every call. */
function mockFetch(handler: (url: string, init: RequestInit, calls: Call[]) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init });
    return handler(url, init, calls);
  });
  vi.stubGlobal('fetch', fn);
  return { fn, calls };
}

const authHeader = (init: RequestInit) => (init.headers as Record<string, string> | undefined)?.Authorization;

describe('api client', () => {
  beforeEach(() => {
    sessionStore.reset();
    sessionStore.set('customer', auth('old-token'));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends JSON to /api/v1 with credentials and the realm token', async () => {
    const { calls } = mockFetch(() => json(200, { ok: true }));
    const out = await api<{ ok: boolean }>('/salons', { query: { q: 'hair', ids: ['a', 'b'], empty: undefined } });
    expect(out).toEqual({ ok: true });
    expect(calls[0]!.url).toBe('/api/v1/salons?q=hair&ids=a%2Cb');
    expect(calls[0]!.init.credentials).toBe('include');
    expect(authHeader(calls[0]!.init)).toBe('Bearer old-token');
  });

  it('after a 401, refreshes once and retries the request with the new token', async () => {
    const { calls } = mockFetch((url, init) => {
      if (url === '/api/v1/auth/refresh') return json(200, auth('new-token'));
      if (url === '/api/v1/me') return authHeader(init) === 'Bearer new-token' ? json(200, user) : unauthenticated();
      return json(404, { error: { code: 'NOT_FOUND', message: 'nope' } });
    });

    const me = await api<AuthUser>('/me', { realm: 'customer' });

    expect(me.name).toBe('Aarav K.');
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/me', '/api/v1/auth/refresh', '/api/v1/me']);
    const refresh = calls[1]!;
    expect(refresh.init.method).toBe('POST');
    expect(refresh.init.credentials).toBe('include');
    expect(JSON.parse(String(refresh.init.body))).toEqual({ realm: 'customer' });
    expect(authHeader(calls[2]!.init)).toBe('Bearer new-token');
    expect(sessionStore.getToken('customer')).toBe('new-token');
  });

  it('when refresh fails, throws the 401 and signs that realm out (no loop)', async () => {
    sessionStore.set('business', auth('biz-token'));
    const { calls } = mockFetch(() => unauthenticated());

    const err = await api('/me', { realm: 'customer' }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect((err as ApiError).code).toBe('UNAUTHENTICATED');
    expect(calls.map((c) => c.url)).toEqual(['/api/v1/me', '/api/v1/auth/refresh']);
    expect(sessionStore.get('customer').status).toBe('anon');
    // the other realm is independent
    expect(sessionStore.getToken('business')).toBe('biz-token');
  });

  it('retries the refresh once after a 409 REFRESH_RACE', async () => {
    let refreshes = 0;
    mockFetch((url, init) => {
      if (url === '/api/v1/auth/refresh') {
        refreshes += 1;
        return refreshes === 1
          ? json(409, { error: { code: 'REFRESH_RACE', message: 'try again' } })
          : json(200, auth('raced-token'));
      }
      return authHeader(init) === 'Bearer raced-token' ? json(200, { ok: true }) : unauthenticated();
    });

    await expect(api('/me', { realm: 'customer' })).resolves.toEqual({ ok: true });
    expect(refreshes).toBe(2);
  });

  it('shares one refresh between parallel 401s and uses the Web Lock when present', async () => {
    const request = vi.fn((_name: string, cb: () => Promise<unknown>) => cb());
    vi.stubGlobal('navigator', { ...navigator, locks: { request } });
    let refreshes = 0;
    mockFetch(async (url, init) => {
      if (url === '/api/v1/auth/refresh') {
        refreshes += 1;
        await new Promise((r) => setTimeout(r, 10));
        return json(200, auth('shared-token'));
      }
      return authHeader(init) === 'Bearer shared-token' ? json(200, { url }) : unauthenticated();
    });

    const results = await Promise.all([api('/a'), api('/b'), api('/c')]);

    expect(results).toEqual([{ url: '/api/v1/a' }, { url: '/api/v1/b' }, { url: '/api/v1/c' }]);
    expect(refreshes).toBe(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]![0]).toBe('salonos-refresh-customer');
  });

  it('parses { error: { code, message, details } } into ApiError', async () => {
    mockFetch(() =>
      json(409, { error: { code: 'SLOT_TAKEN', message: 'That time was just booked', details: { at: '10:30' } } }),
    );
    const err = (await api('/bookings', { method: 'POST', body: { x: 1 } }).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.code).toBe('SLOT_TAKEN');
    expect(err.message).toBe('That time was just booked');
    expect(err.details).toEqual({ at: '10:30' });
  });

  it('turns a network failure into ApiError with status 0', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const err = (await api('/salons').catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(0);
    expect(err.code).toBe('NETWORK_ERROR');
  });

  it('resolves 204 to undefined', async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    await expect(api('/auth/logout', { method: 'POST', body: { realm: 'customer' } })).resolves.toBeUndefined();
  });
});
