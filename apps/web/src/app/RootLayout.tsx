import { Outlet, ScrollRestoration } from 'react-router';

/** Top route: restores scroll position on back/forward and starts new pages at the top. */
export function RootLayout() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}
