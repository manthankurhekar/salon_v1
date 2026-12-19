import type { ApiErrorBody, AuthRealm, AuthResponse, ErrorCode } from '@salonos/shared';
import { sessionStore } from '@/auth/sessionStore';

export const API_BASE = '/api/v1';

export type ApiErrorCode = ErrorCode | 'NETWORK_ERROR' | 'UNKNOWN';

/** Every failed API call throws this. `status` is 0 when the server could not be reached. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details: unknown;

  constructor(status: number, code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

export type QueryValue = string | number | boolean | null | undefined | ReadonlyArray<string | number>;

export interface ApiOptions {
  /** Defaults to GET, or POST when a body is given. */
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Sent as JSON (FormData is sent as-is). */
  body?: unknown;
  /** Added as ?key=value. null/undefined are skipped, arrays become "a,b,c". */
  query?: Record<string, QueryValue>;
  /** Which login to use. Defaults to the area of the current page: /biz… → 'business', else 'customer'. */
  realm?: AuthRealm;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

/** /biz and /biz/… belong to the business realm, everything else to the customer realm. */
export function realmForPath(pathname: string): AuthRealm {
  return pathname === '/biz' || pathname.startsWith('/biz/') ? 'business' : 'customer';
}

export function currentRealm(): AuthRealm {
  return typeof window === 'undefined' ? 'customer' : realmForPath(window.location.pathname);
}

/** Auth endpoints that must never trigger the 401 → refresh → retry dance. */
const NO_REFRESH_PATHS = new Set([
  '/auth/refresh',
  '/auth/logout',
  '/auth/login',
  '/auth/otp/request',
  '/auth/otp/verify',
  '/auth/owner/register',
  '/auth/password/forgot',
  '/auth/password/reset',
]);

const NETWORK_MESSAGE = "Can't reach SalonOS right now. Check your internet connection and try again.";

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const url = API_BASE + path;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) params.set(key, value.join(','));
    } else {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${url}${url.includes('?') ? '&' : '?'}${qs}` : url;
}

function isAbortError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';
}

async function send(path: string, opts: ApiOptions, token: string | null): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
  let body: BodyInit | undefined;
  if (opts.body !== undefined) {
    if (typeof FormData !== 'undefined' && opts.body instanceof FormData) {
      body = opts.body;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
  }
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    return await fetch(buildUrl(path, opts.query), {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers,
      body,
      credentials: 'include',
      signal: opts.signal,
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new ApiError(0, 'NETWORK_ERROR', NETWORK_MESSAGE);
  }
}

async function readJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** Turn a non-2xx response into an ApiError, reading `{ error: { code, message, details } }` when present. */
export async function toApiError(res: Response): Promise<ApiError> {
  const data = (await readJson(res)) as Partial<ApiErrorBody> | undefined;
  const err = data?.error;
  if (err && typeof err.code === 'string') {
    return new ApiError(res.status, err.code, err.message || `Request failed (${res.status})`, err.details);
  }
  const code: ApiErrorCode = res.status >= 500 ? 'INTERNAL' : 'UNKNOWN';
  return new ApiError(res.status, code, res.statusText || `Request failed (${res.status})`);
}

// ---------------------------------------------------------------- refresh

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Run `fn` under a cross-tab lock when the browser supports it (Web Locks API), else run it directly. */
async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Partial<Navigator>).locks : undefined;
  if (locks && typeof locks.request === 'function') {
    return locks.request(name, () => fn()) as Promise<T>;
  }
  return fn();
}

function postRefresh(realm: AuthRealm): Promise<Response> {
  return fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ realm }),
  });
}

async function errorCodeOf(res: Response): Promise<string | undefined> {
  const data = (await readJson(res.clone())) as Partial<ApiErrorBody> | undefined;
  return data?.error?.code;
}

async function doRefresh(realm: AuthRealm): Promise<string | null> {
  const generation = sessionStore.get(realm).generation;
  const fail = (): string | null => {
    // Only sign out if nobody logged in while we were waiting; otherwise keep (and use) the newer session.
    if (sessionStore.get(realm).generation !== generation) return sessionStore.getToken(realm);
    sessionStore.clear(realm);
    return null;
  };
  try {
    let res = await postRefresh(realm);
    if (res.status === 409 && (await errorCodeOf(res)) === 'REFRESH_RACE') {
      // Another tab rotated the cookie a moment ago; the server asks us to try again shortly.
      await sleep(300);
      res = await postRefresh(realm);
    }
    if (!res.ok) return fail();
    const auth = (await res.json()) as AuthResponse;
    if (sessionStore.get(realm).generation !== generation) {
      // A login happened while we refreshed; keep the newer session.
      return sessionStore.getToken(realm);
    }
    sessionStore.set(realm, auth);
    return auth.accessToken;
  } catch {
    return fail();
  }
}

const inflight = new Map<AuthRealm, Promise<string | null>>();

/**
 * Get a new access token from the refresh cookie. Calls in the same tab share one request;
 * other tabs wait on a browser lock so only one tab rotates the cookie at a time.
 * Resolves to the new token, or null (and the realm is signed out) when refresh fails.
 */
export function refreshSession(realm: AuthRealm): Promise<string | null> {
  let pending = inflight.get(realm);
  if (!pending) {
    pending = withLock(`salonos-refresh-${realm}`, () => doRefresh(realm)).finally(() => {
      inflight.delete(realm);
    });
    inflight.set(realm, pending);
  }
  return pending;
}

// ---------------------------------------------------------------- main entry

/**
 * Call the SalonOS API: `api<T>('/me')`, `api<T>('/auth/login', { method: 'POST', body })`.
 * - Sends `/api/v1` + path, JSON in/out, cookies included, `Authorization: Bearer <token>` for the realm.
 * - On a 401 it refreshes the session once and retries the request once.
 * - Throws ApiError on any non-2xx answer. A 204 resolves to undefined.
 */
export async function api<T>(path: string, opts: ApiOptions = {}): Promise<T> {
  const realm = opts.realm ?? currentRealm();
  const sentToken = sessionStore.getToken(realm);
  let res = await send(path, opts, sentToken);

  if (res.status === 401 && !NO_REFRESH_PATHS.has(path)) {
    const latest = sessionStore.getToken(realm);
    // If another call already refreshed while ours was in flight, just retry with the newer token.
    const retryToken = latest && latest !== sentToken ? latest : await refreshSession(realm);
    if (retryToken) res = await send(path, opts, retryToken);
  }

  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T;
  return (await readJson(res)) as T;
}

/** A short, human message for any error (for toasts and ErrorState). */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 0) return NETWORK_MESSAGE;
    if (error.status === 502 || error.status === 503 || error.status === 504) return NETWORK_MESSAGE;
    if (error.status >= 500) return 'Something went wrong on our side. Please try again.';
    return error.message;
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}
