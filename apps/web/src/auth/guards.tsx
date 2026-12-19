import type { AuthUser, Role } from '@salonos/shared';
import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router';
import { Button, EmptyState, FullPageSpinner, Page, PageHeader } from '@/components/ui';
import { useBizAuth, useCustomerAuth } from './AuthProvider';

/**
 * Only allow same-site paths as a post-login target ("/bookings" ok; "//evil.com", "https://…" not).
 * Use in login pages: `navigate(safeNext(params.get('next'), '/'), { replace: true })`.
 */
export function safeNext(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}

/** True for an owner who has not created a salon yet (send them to /biz/onboarding). */
export function needsOnboarding(user: AuthUser | null | undefined): boolean {
  return Boolean(user && user.role === 'owner' && !user.salonId);
}

function useNextParam(): string {
  const location = useLocation();
  return encodeURIComponent(location.pathname + location.search);
}

export interface GuardProps {
  /** Rendered when allowed. Default: <Outlet/> (use as a layout route). */
  children?: ReactNode;
}

/** Customer-only screens. Anonymous users go to /login?next=<current path>. */
export function RequireCustomer({ children }: GuardProps) {
  const { status } = useCustomerAuth();
  const next = useNextParam();
  if (status === 'loading') return <FullPageSpinner label="Checking your login" />;
  if (status === 'anon') return <Navigate to={`/login?next=${next}`} replace />;
  return <>{children ?? <Outlet />}</>;
}

export interface RequireBizProps extends GuardProps {
  /** Allowed roles, e.g. ['owner']. Default: any business user. */
  roles?: readonly Role[];
  /** Send an owner without a salon to /biz/onboarding. */
  requireSalon?: boolean;
}

/**
 * Owner/staff screens. Anonymous → /biz/login?next=…; must change password → /biz/change-password;
 * wrong role → a "no access" screen.
 */
export function RequireBiz({ roles, requireSalon = false, children }: RequireBizProps) {
  const { status, user } = useBizAuth();
  const location = useLocation();
  const next = useNextParam();

  if (status === 'loading') return <FullPageSpinner label="Checking your login" />;
  if (status === 'anon' || !user) return <Navigate to={`/biz/login?next=${next}`} replace />;
  if (user.mustChangePassword && location.pathname !== '/biz/change-password') {
    return <Navigate to={`/biz/change-password?next=${next}`} replace />;
  }
  if (roles && !roles.includes(user.role)) return <NoAccess />;
  if (requireSalon && needsOnboarding(user)) return <Navigate to="/biz/onboarding" replace />;
  return <>{children ?? <Outlet />}</>;
}

function NoAccess() {
  return (
    <Page>
      <PageHeader title="No access" />
      <EmptyState
        icon={<ShieldAlert />}
        title="This page is for the salon owner"
        text="Ask the owner if you need something changed here."
        action={
          <Button asChild size="md">
            <Link to="/biz">Go to Today</Link>
          </Button>
        }
      />
    </Page>
  );
}
