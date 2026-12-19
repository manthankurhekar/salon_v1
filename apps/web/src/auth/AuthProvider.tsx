import { useQueryClient } from '@tanstack/react-query';
import type { AuthRealm, AuthResponse, AuthUser } from '@salonos/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { api, currentRealm, refreshSession } from '@/lib/api';
import { sessionStore, type AuthStatus } from './sessionStore';

export type { AuthStatus } from './sessionStore';

export interface RealmAuth {
  /** 'loading' until we know whether the refresh cookie gave us a session. */
  status: AuthStatus;
  user: AuthUser | null;
  /** Save the answer of /auth/otp/verify, /auth/login or /auth/owner/register. */
  setSession: (auth: AuthResponse) => void;
  /** Replace the user after PATCH /me (MeResponse works too). */
  setUser: (user: AuthUser) => void;
  /** POST /auth/logout, forget the token and drop cached data. */
  logout: () => Promise<void>;
}

/**
 * Try to restore a realm's session from its refresh cookie (once per realm per page load).
 * Safe to call many times.
 */
export function restoreSession(realm: AuthRealm): void {
  if (!sessionStore.markLoading(realm)) return;
  void refreshSession(realm);
}

interface AuthContextValue {
  onLoggedOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  children: ReactNode;
  /** Realm to restore at start. Default: the area of the current URL (/biz… → business). */
  initialRealm?: AuthRealm;
}

/** Must be inside QueryClientProvider. Restores the session of the current area on start. */
export function AuthProvider({ children, initialRealm }: AuthProviderProps) {
  const queryClient = useQueryClient();

  useEffect(() => {
    restoreSession(initialRealm ?? currentRealm());
  }, [initialRealm]);

  const value = useMemo<AuthContextValue>(
    () => ({
      onLoggedOut: () => queryClient.removeQueries(),
    }),
    [queryClient],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

function useRealmAuth(realm: AuthRealm): RealmAuth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useCustomerAuth / useBizAuth must be used inside <AuthProvider>');

  const session = useSyncExternalStore(
    sessionStore.subscribe,
    () => sessionStore.get(realm),
    () => sessionStore.get(realm),
  );

  // The other area's realm is restored lazily, the first time something asks for it.
  useEffect(() => {
    if (session.status === 'idle') restoreSession(realm);
  }, [realm, session.status]);

  const setSession = useCallback((auth: AuthResponse) => sessionStore.set(realm, auth), [realm]);
  const setUser = useCallback((user: AuthUser) => sessionStore.setUser(realm, user), [realm]);
  const { onLoggedOut } = ctx;
  const logout = useCallback(async () => {
    try {
      await api<void>('/auth/logout', { method: 'POST', body: { realm }, realm });
    } catch {
      // Signing out locally is what matters; the server cookie expires anyway.
    } finally {
      sessionStore.clear(realm);
      onLoggedOut();
    }
  }, [realm, onLoggedOut]);

  const status: AuthStatus = session.status === 'idle' ? 'loading' : session.status;
  return useMemo(
    () => ({ status, user: session.user, setSession, setUser, logout }),
    [status, session.user, setSession, setUser, logout],
  );
}

/** Customer app session (phone OTP). */
export function useCustomerAuth(): RealmAuth {
  return useRealmAuth('customer');
}

/** Owner / staff session (password). */
export function useBizAuth(): RealmAuth {
  return useRealmAuth('business');
}
