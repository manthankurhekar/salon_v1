import { LogOut } from 'lucide-react';
import { Link, Outlet } from 'react-router';
import { useBizAuth } from '@/auth/AuthProvider';
import { Avatar } from '@/components/ui';
import type { ShellProps } from './CustomerShell';
import { bizSidebar, bizTabs } from './nav';
import { useHideTabBar } from './routeHandle';
import { BottomTabBar, Brand, Sidebar } from './ShellNav';

/** Owner/staff area: bottom tabs on phones (Today · Calendar · Walk-ins · Customers · More), sidebar on >= 768px. */
export function BizShell({ hideTabBar: hideProp = false }: ShellProps) {
  const { user, logout } = useBizAuth();
  const hideByRoute = useHideTabBar();
  const showTabBar = !hideProp && !hideByRoute;
  const role = user?.role;

  return (
    <div className="app-shell min-h-dvh" data-tabbar={showTabBar ? 'true' : 'false'}>
      <Sidebar
        items={bizSidebar(role)}
        header={
          <Link to="/biz" aria-label="SalonOS for business, Today">
            <Brand suffix="Business" />
          </Link>
        }
        footer={
          user && (
            <div className="flex items-center gap-3 px-1">
              <Avatar name={user.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
                <p className="text-xs text-muted capitalize">{user.role}</p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                aria-label="Log out"
                className="inline-flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-bg hover:text-ink"
              >
                <LogOut className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
          )
        }
      />
      <main className="pb-[var(--bottom-nav-h)] md:pl-60">
        <Outlet />
      </main>
      {showTabBar && <BottomTabBar items={bizTabs(role)} />}
    </div>
  );
}
