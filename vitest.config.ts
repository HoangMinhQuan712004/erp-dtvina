import { fileURLToPath } from 'node:url';

import { createNodeVitestConfig } from '@nocobase/dev-config/vitest/node';
import { createReactVitestConfig } from '@nocobase/dev-config/vitest/react';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('.', import.meta.url));

/**
 * Application change (2026-11-21): every in-process test application reads the application root's `.env.local`
 * (`@nocobase/app-server` loads it beneath the test's own configuration file), and this checkout keeps the real
 * sender's `MAILERS_SYSTEM_PASSWORD` there while the rest of `mailers.system` lives in `config.yml`, which tests do not
 * read. A password alone is an invalid mailer, so every test application failed to start. Process variables win over
 * `.env.local`, so tests get a complete, disabled sender that can never reach the real mailbox.
 * See .agents/rules/workspace.md.
 */
const testEnv = {
  MAILERS_SYSTEM_PROVIDER: 'smtp',
  MAILERS_SYSTEM_HOST: 'smtp.invalid',
  MAILERS_SYSTEM_PORT: '465',
  MAILERS_SYSTEM_SECURE: 'true',
  MAILERS_SYSTEM_USER: 'test@example.test',
  MAILERS_SYSTEM_PASSWORD: 'test-only',
  MAILERS_SYSTEM_FROM: 'Test <test@example.test>',
  MAILERS_SYSTEM_ENABLED: 'false',
};

export default defineConfig({
  test: {
    root,
    projects: [
      createNodeVitestConfig({
        test: {
          root,
          name: 'node',
          env: testEnv,
          setupFiles: ['./tests/setup/node-config.ts'],
          include: ['tests/{server,database,cli,project}/**/*.test.{ts,tsx}'],
        },
      }),
      createReactVitestConfig({
        test: {
          root,
          name: 'client',
          env: testEnv,
          environment: './tests/setup/application-environment.ts',
          include: ['tests/client/**/*.test.{ts,tsx}'],
          setupFiles: ['./tests/setup/client-config.ts'],
          server: {
            deps: {
              // Keep the fixture, application and plugin clients in the same React/router context.
              // Server and shared modules stay external to preserve their service identities.
              inline: [
                /@nocobase\/app-testing\/(?:dist\/)?src\/client\//u,
                /@nocobase\/app-client\//u,
                /@[^/]+\/app-plugin-[^/]+\/(?:dist\/)?client\//u,
              ],
            },
          },
        },
      }),
    ],
    // Test files run in parallel: every test application gets its own temporary directory and database from @nocobase/app-testing, and each file runs in its own process.
    // Only the directories above contain Vitest suites. Playwright has its own runner.
    // Keep the command usable if an application intentionally removes all scaffold tests.
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'html'],
    },
  },
});
