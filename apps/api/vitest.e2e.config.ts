import { fileURLToPath } from 'node:url';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

const source = (lib: string) => fileURLToPath(new URL(`../../libs/${lib}/src/`, import.meta.url));

// End-to-end tests: the real api against the test database (e2e/env.ts). Slower than unit tests and they need
// the database and local Valkey, so they have their own command: pnpm test:e2e.
export default defineConfig({
  // Compiles with SWC like the build does, so Nest gets the decorator metadata it injects services from.
  plugins: [swc.vite({ module: { type: 'es6' } })],
  resolve: {
    alias: [
      { find: /^@leadoko\/application-generic\/(.*)$/, replacement: `${source('application-generic')}$1.ts` },
      { find: /^@leadoko\/dal\/(.*)$/, replacement: `${source('dal')}$1.ts` },
      { find: /^@leadoko\/testing\/(.*)$/, replacement: `${source('testing')}$1.ts` },
    ],
  },
  test: {
    include: ['e2e/**/*.e2e.ts'],
    globalSetup: ['e2e/global-setup.ts'],
    setupFiles: ['e2e/env.ts'],
    environment: 'node',
    // One file at a time: they share the test database.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
