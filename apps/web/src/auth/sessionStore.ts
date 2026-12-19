import type { AuthRealm, AuthResponse, AuthUser } from '@salonos/shared';

/**
 * In-memory session store, one slot per auth realm ('customer' and 'business' are fully independent).
 * Access tokens live ONLY here (module memory) — never in localStorage/sessionStorage.
 * The refresh token is an httpOnly cookie the browser sends to /api/v1/auth/refresh by itself.
 */
export type AuthStatus = 'loading' | 'authed' | 'anon';

export interface RealmSession {
  /** 'idle' = we have not tried to restore this realm yet */
  status: 'idle' | AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;
  /** epoch ms when the access token expires */
  expiresAt: number | null;
  /** bumps on every login/refresh/logout, so a slow old refresh can't overwrite a newer session */
  generation: number;
}

function emptySession(status: RealmSession['status'], generation: number): RealmSession {
  return { status, accessToken: null, user: null, expiresAt: null, generation };
}

let sessions: Record<AuthRealm, RealmSession> = {
  customer: emptySession('idle', 0),
  business: emptySession('idle', 0),
};

const listeners = new Set<() => void>();

function update(realm: AuthRealm, next: RealmSession): void {
  sessions = { ...sessions, [realm]: next };
  for (const listener of listeners) listener();
}

export const sessionStore = {
  /** Snapshot for a realm. The object is replaced on every change (safe for useSyncExternalStore). */
  get(realm: AuthRealm): RealmSession {
    return sessions[realm];
  },

  getToken(realm: AuthRealm): string | null {
    return sessions[realm].accessToken;
  },

  /** Save a login / refresh answer. */
  set(realm: AuthRealm, auth: AuthResponse): void {
    const prev = sessions[realm];
    update(realm, {
      status: 'authed',
      accessToken: auth.accessToken,
      user: auth.user,
      expiresAt: Date.now() + auth.expiresIn * 1000,
      generation: prev.generation + 1,
    });
  },

  /** Replace the user (e.g. after PATCH /me). No-op when signed out. */
  setUser(realm: AuthRealm, user: AuthUser): void {
    const prev = sessions[realm];
    if (prev.status !== 'authed') return;
    update(realm, { ...prev, user });
  },

  /** Mark a realm as "restoring" (only from idle). Returns false if it was not idle. */
  markLoading(realm: AuthRealm): boolean {
    const prev = sessions[realm];
    if (prev.status !== 'idle') return false;
    update(realm, { ...prev, status: 'loading' });
    return true;
  },

  /** Sign the realm out locally. */
  clear(realm: AuthRealm): void {
    update(realm, emptySession('anon', sessions[realm].generation + 1));
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /** Tests only: forget everything. */
  reset(): void {
    sessions = { customer: emptySession('idle', 0), business: emptySession('idle', 0) };
    for (const listener of listeners) listener();
  },
};
