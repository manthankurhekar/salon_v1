import { Link, Outlet } from 'react-router';
import { CUSTOMER_TABS } from './nav';
import { useHideTabBar } from './routeHandle';
import { BottomTabBar, Brand, Sidebar } from './ShellNav';

export interface ShellProps {
  /** Force-hide the phone tab bar (routes can also use `handle: { hideTabBar: true }`). */
  hideTabBar?: boolean;
}

/** Customer area: bottom tabs on phones, left sidebar on >= 768px. */
export function CustomerShell({ hideTabBar: hideProp = false }: ShellProps) {
  const hideByRoute = useHideTabBar();
  const showTabBar = !hideProp && !hideByRoute;

  return (
    <div className="app-shell min-h-dvh" data-tabbar={showTabBar ? 'true' : 'false'}>
      <Sidebar
        items={CUSTOMER_TABS}
        header={
          <Link to="/" aria-label="SalonOS home">
            <Brand />
          </Link>
        }
        footer={
          <Link
            to="/biz/login"
            className="flex h-11 items-center rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:bg-bg hover:text-ink"
          >
            For salon owners
          </Link>
        }
      />
      <main className="pb-[var(--bottom-nav-h)] md:pl-60">
        <Outlet />
      </main>
      {showTabBar && <BottomTabBar items={CUSTOMER_TABS} />}
    </div>
  );
}
