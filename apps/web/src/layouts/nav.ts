import type { Role } from '@salonos/shared';

export interface NavItem {
  to: string;
  label: string;
  /** Active only on the exact path (for "/" and "/biz"). */
  end?: boolean;
}

export const CUSTOMER_TABS: NavItem[] = [
  { to: '/', label: 'Home', end: true },
  { to: '/bookings', label: 'Bookings' },
  { to: '/favourites', label: 'Favourites' },
  { to: '/profile', label: 'Profile' },
];

const TODAY: NavItem = { to: '/biz', label: 'Today', end: true };
const CALENDAR: NavItem = { to: '/biz/calendar', label: 'Calendar' };

/** Phone bottom tabs. Staff only get Today, Calendar and More (their profile). */
export function bizTabs(role: Role | undefined): NavItem[] {
  if (role === 'staff') return [TODAY, CALENDAR, { to: '/biz/more', label: 'More' }];
  return [
    TODAY,
    CALENDAR,
    { to: '/biz/walkins', label: 'Walk-ins' },
    { to: '/biz/customers', label: 'Customers' },
    { to: '/biz/more', label: 'More' },
  ];
}

/** Left sidebar on >= 768px: every section. */
export function bizSidebar(role: Role | undefined): NavItem[] {
  if (role === 'staff') return [TODAY, CALENDAR, { to: '/biz/more', label: 'Profile' }];
  return [
    TODAY,
    CALENDAR,
    { to: '/biz/walkins', label: 'Walk-ins' },
    { to: '/biz/customers', label: 'Customers' },
    { to: '/biz/staff', label: 'Staff' },
    { to: '/biz/services', label: 'Services' },
    { to: '/biz/billing', label: 'Billing' },
    { to: '/biz/settings', label: 'Settings' },
  ];
}
