import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Workspace libraries are read from source, so tests never need a build first.
const source = (lib: string) => fileURLToPath(new URL(`../../libs/${lib}/src/`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@leadoko\/application-generic\/(.*)$/, replacement: `${source('application-generic')}$1.ts` },
      { find: /^@leadoko\/dal\/(.*)$/, replacement: `${source('dal')}$1.ts` },
      { find: /^@leadoko\/testing\/(.*)$/, replacement: `${source('testing')}$1.ts` },
    ],
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
