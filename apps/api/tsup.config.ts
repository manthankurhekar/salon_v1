import { defineConfig } from 'tsup';

/** Production build: dist/server.js and dist/worker.js. The shared package is TypeScript source, so it is bundled in. */
export default defineConfig({
  entry: ['src/server.ts', 'src/worker.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  splitting: false,
  noExternal: ['@salonos/shared'],
});
