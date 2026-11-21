import { fileURLToPath } from 'node:url';

import { createNodeVitestConfig } from '@nocobase/dev-config/vitest/node';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * The application's lock-dependent suites (numbering counters, work-item claims) rerun unchanged with concurrency
 * selected on Redis (@erp2/app-plugin-concurrency-redis). They take their own locks in the database, so their results
 * must not change. Needs a reachable Redis (CONCURRENCY_REDIS_TEST_HOST / _PORT, default 127.0.0.1:6379):
 *
 *   pnpm exec vitest run --config tests/fixtures/concurrency-redis/vitest.config.ts --maxWorkers=1
 */
export default defineConfig({
  test: {
    root,
    projects: [
      createNodeVitestConfig({
        test: {
          root,
          name: 'node-concurrency-redis',
          // The same disabled sender vitest.config.ts gives every test application (see its comment).
          env: {
            MAILERS_SYSTEM_PROVIDER: 'smtp',
            MAILERS_SYSTEM_HOST: 'smtp.invalid',
            MAILERS_SYSTEM_PORT: '465',
            MAILERS_SYSTEM_SECURE: 'true',
            MAILERS_SYSTEM_USER: 'test@example.test',
            MAILERS_SYSTEM_PASSWORD: 'test-only',
            MAILERS_SYSTEM_FROM: 'Test <test@example.test>',
            MAILERS_SYSTEM_ENABLED: 'false',
          },
          include: [
            'tests/server/numbering.test.ts',
            'tests/server/assignment.test.ts',
          ],
          setupFiles: ['./tests/fixtures/concurrency-redis/setup.ts'],
        },
      }),
    ],
  },
});
