/**
 * Register the service worker made by vite-plugin-pwa (production builds only).
 * It precaches the app shell and never caches /api answers.
 *
 * We register it by hand instead of `virtual:pwa-register`, because that module needs the
 * extra `workbox-window` package. Updates: the new worker takes over at once (skipWaiting +
 * clientsClaim); open tabs keep running and use the new version on the next load. If an old
 * tab asks for a page chunk that no longer exists, RouteErrorBoundary offers a reload.
 */
export function registerPwa(): void {
  if (import.meta.env.DEV || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        // Look for a new version every hour while the app stays open.
        setInterval(() => {
          registration.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      })
      .catch((err: unknown) => {
        console.warn('Service worker registration failed', err);
      });
  };

  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
