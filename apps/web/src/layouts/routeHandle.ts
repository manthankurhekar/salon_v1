import { useMatches } from 'react-router';

/** Put this on a route as `handle` to change how the shell draws it. */
export interface RouteHandle {
  /** Hide the phone bottom tab bar (focused flows: booking, salon details, add walk-in). */
  hideTabBar?: boolean;
}

/** True when any matched route has `handle: { hideTabBar: true }`. */
export function useHideTabBar(): boolean {
  const matches = useMatches();
  return matches.some((m) => (m.handle as RouteHandle | undefined)?.hideTabBar === true);
}
