import { useSyncExternalStore } from 'react';

/** Same breakpoint as BizShell: the sidebar shows from 768px, the bottom tabs below it. */
const QUERY = '(min-width: 768px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mql = window.matchMedia(QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(QUERY).matches;
}

/**
 * True when the business sidebar is on screen. Pages that live in the sidebar (Staff, Services, Billing,
 * Settings) hide their "Back to More" button then, because More is only a phone screen.
 */
export function useWideScreen(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
