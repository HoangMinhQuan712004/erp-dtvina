import { vi } from 'vitest';

/**
 * Many server and database tests boot a real application inside their first test (database install with every
 * migration), which takes 30-40 s on a busy machine, longer than the shared 30 s limit of `@nocobase/dev-config`.
 * A project-level value beats the command line, so the longer limits are set here, not with `--hookTimeout`.
 * The tests that measure time assert their own budgets; this only stops the runner killing a slow boot.
 */
vi.setConfig({ hookTimeout: 280_000, testTimeout: 300_000 });

// The applications of tests start on a copy of an installed database (`database-template.ts`).
vi.mock('@nocobase/app-testing/server', async (original) => {
  const testing =
    await original<typeof import('@nocobase/app-testing/server')>();
  const { withDatabaseTemplate } = await import('./database-template.js');
  return {
    ...testing,
    createTestApp: (options: Parameters<typeof testing.createTestApp>[0]) =>
      testing.createTestApp({
        ...options,
        createServer: withDatabaseTemplate(options.createServer),
      }),
    createAppTest: (options: Parameters<typeof testing.createAppTest>[0]) =>
      testing.createAppTest({
        ...options,
        createServer: withDatabaseTemplate(options.createServer),
      }),
  };
});
