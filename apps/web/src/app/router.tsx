import type { Role } from '@salonos/shared';
import { lazy, Suspense, type ComponentType } from 'react';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { RequireBiz, RequireCustomer } from '@/auth/guards';
import { PageSkeleton } from '@/components/ui';
import { BizShell } from '@/layouts/BizShell';
import { CustomerShell } from '@/layouts/CustomerShell';
import type { RouteHandle } from '@/layouts/routeHandle';
import NotFoundPage from '@/pages/NotFoundPage';
import { RootLayout } from './RootLayout';
import { RouteErrorBoundary } from './RouteErrorBoundary';

/** A lazily loaded page (its own JS chunk) with a skeleton while it loads and an error screen if it throws. */
function page(load: () => Promise<{ default: ComponentType }>): Pick<RouteObject, 'element' | 'errorElement'> {
  const Component = lazy(load);
  return {
    element: (
      <Suspense fallback={<PageSkeleton />}>
        <Component />
      </Suspense>
    ),
    errorElement: <RouteErrorBoundary />,
  };
}

const noTabBar: RouteHandle = { hideTabBar: true };
const OWNER: readonly Role[] = ['owner'];

export const routes: RouteObject[] = [
  {
    element: <RootLayout />,
    errorElement: <RouteErrorBoundary />,
    children: [
      // ------------------------------------------------------------ customer
      {
        element: <CustomerShell />,
        children: [
          { index: true, ...page(() => import('@/pages/customer/HomePage')) },
          { path: 'search', ...page(() => import('@/pages/customer/SearchPage')) },
          { path: 'salons/:slug', handle: noTabBar, ...page(() => import('@/pages/customer/SalonDetailsPage')) },
          { path: 'book/:slug', handle: noTabBar, ...page(() => import('@/pages/customer/BookingPage')) },
          {
            path: 'booking-confirmed/:id',
            handle: noTabBar,
            ...page(() => import('@/pages/customer/BookingConfirmedPage')),
          },
          { path: 'login', handle: noTabBar, ...page(() => import('@/pages/customer/LoginPage')) },
          {
            element: <RequireCustomer />,
            children: [
              { path: 'bookings', ...page(() => import('@/pages/customer/MyBookingsPage')) },
              { path: 'bookings/:id', ...page(() => import('@/pages/customer/BookingDetailPage')) },
              { path: 'favourites', ...page(() => import('@/pages/customer/FavouritesPage')) },
              { path: 'profile', ...page(() => import('@/pages/customer/ProfilePage')) },
            ],
          },
        ],
      },

      // ------------------------------------------------------------ business
      {
        path: 'biz',
        children: [
          // no shell, no login needed
          { path: 'login', ...page(() => import('@/pages/biz/BizLoginPage')) },
          { path: 'register', ...page(() => import('@/pages/biz/BizRegisterPage')) },
          { path: 'forgot', ...page(() => import('@/pages/biz/BizForgotPage')) },
          // no shell, logged in
          {
            element: <RequireBiz />,
            children: [{ path: 'change-password', ...page(() => import('@/pages/biz/ChangePasswordPage')) }],
          },
          {
            element: <RequireBiz roles={OWNER} />,
            children: [{ path: 'onboarding', ...page(() => import('@/pages/biz/OnboardingPage')) }],
          },
          // shell, logged in (owners without a salon go to onboarding)
          {
            element: <RequireBiz requireSalon />,
            children: [
              {
                element: <BizShell />,
                children: [
                  { index: true, ...page(() => import('@/pages/biz/TodayPage')) },
                  { path: 'calendar', ...page(() => import('@/pages/biz/CalendarPage')) },
                  { path: 'appointments/:id', ...page(() => import('@/pages/biz/AppointmentDetailPage')) },
                  { path: 'more', ...page(() => import('@/pages/biz/MorePage')) },
                  {
                    element: <RequireBiz roles={OWNER} />,
                    children: [
                      { path: 'walkins', ...page(() => import('@/pages/biz/WalkinsPage')) },
                      { path: 'walkins/new', handle: noTabBar, ...page(() => import('@/pages/biz/AddWalkinPage')) },
                      { path: 'appointments/new', ...page(() => import('@/pages/biz/NewAppointmentPage')) },
                      { path: 'customers', ...page(() => import('@/pages/biz/CustomersPage')) },
                      { path: 'customers/:id', ...page(() => import('@/pages/biz/CustomerDetailPage')) },
                      { path: 'staff', ...page(() => import('@/pages/biz/StaffPage')) },
                      { path: 'staff/:id', ...page(() => import('@/pages/biz/StaffDetailPage')) },
                      { path: 'services', ...page(() => import('@/pages/biz/ServicesPage')) },
                      { path: 'billing', ...page(() => import('@/pages/biz/BillingPage')) },
                      { path: 'billing/:id', ...page(() => import('@/pages/biz/InvoicePage')) },
                      { path: 'settings', ...page(() => import('@/pages/biz/SettingsPage')) },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },

      // ------------------------------------------------------------ dev only
      ...(import.meta.env.DEV ? [{ path: 'dev/ui', ...page(() => import('@/pages/dev/UiGalleryPage')) }] : []),

      // NotFoundPage is also used by RouteErrorBoundary, so it is in the main bundle anyway (not lazy).
      { path: '*', element: <NotFoundPage />, errorElement: <RouteErrorBoundary /> },
    ],
  },
];

export function createAppRouter() {
  return createBrowserRouter(routes);
}

export type AppRouter = ReturnType<typeof createAppRouter>;
