import { createNodeVitestConfig } from '@nocobase/dev-config/vitest/node';
import { defineConfig } from 'vitest/config';

// `node` needs no Redis. `redis` runs the integration cases through `pnpm test:redis`, which provides an isolated
// server; it refuses to start without one, so a missing server never turns into skipped evidence.
export default defineConfig({
  test: {
    projects: [
      createNodeVitestConfig({
        test: {
          name: 'node',
          include: ['tests/**/*.test.{ts,tsx}'],
          exclude: ['tests/client/**', 'tests/redis/**'],
        },
      }),
      createNodeVitestConfig({
        test: {
          name: 'redis',
          include: ['tests/redis/**/*.test.ts'],
          globalSetup: ['tests/helpers/require-redis.ts'],
          testTimeout: 30_000,
          hookTimeout: 60_000,
          fileParallelism: false,
        },
      }),
    ],
  },
});
