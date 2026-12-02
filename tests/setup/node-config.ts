import { vi } from 'vitest';

/**
 * Many server and database tests boot a real application inside their first test (database install with every
 * migration), which takes 30-40 s on a busy machine, longer than the shared 30 s limit of `@nocobase/dev-config`.
 * A project-level value beats the command line, so the longer limits are set here, not with `--hookTimeout`.
 * The tests that measure time assert their own budgets; this only stops the runner killing a slow boot.
 */
vi.setConfig({ hookTimeout: 280_000, testTimeout: 300_000 });
