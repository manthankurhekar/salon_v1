/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const srcDir = decodeURIComponent(new URL('./src', import.meta.url).pathname);

/** Same-origin proxy: the browser only ever talks to the web origin, so the refresh cookie stays first-party. */
const apiProxy = {
  // xfwd: pass the real client IP on, so rate limits are per person and not one shared counter
  '/api': { target: 'http://localhost:4000', changeOrigin: false, xfwd: true },
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // We call registerSW() ourselves in src/app/pwa.ts.
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'SalonOS',
        short_name: 'SalonOS',
        description: 'Book salon appointments near you, and run your salon from your phone.',
        lang: 'en-IN',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#FBF8F3',
        theme_color: '#2B2A28',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // App shell only. API answers are NEVER cached (no runtimeCaching at all),
        // so nobody ever sees stale free times.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Only the Latin font files; the browser fetches other scripts on demand if ever needed.
        globIgnores: ['**/*cyrillic*', '**/*greek*', '**/*vietnamese*'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(\/|$)/],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  resolve: {
    alias: { '@': srcDir },
  },
  build: {
    rolldownOptions: {
      output: {
        // Split rarely-changing libraries into their own long-cached files.
        codeSplitting: {
          groups: [
            { name: 'react', test: /\/node_modules\/(react|react-dom|scheduler|react-router)\//, priority: 30 },
            { name: 'shared', test: /\/packages\/shared\/|\/node_modules\/(zod|date-fns|@date-fns)\//, priority: 20 },
            { name: 'vendor', test: /\/node_modules\//, priority: 10 },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    port: 4173,
    proxy: apiProxy,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
    restoreMocks: true,
    unstubGlobals: true,
  },
});
