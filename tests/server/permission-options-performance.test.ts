// @vitest-environment node
import { writeFileSync } from 'node:fs';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * What the Vai trò page reads to open (owner 2026-12-13, performance). The plugin's `permissionSets/options` describes
 * every collection of the database at once: 3.4 to 3.8 s and 495 KB on the staging PostgreSQL, and it takes the whole
 * connection pool while it runs. The page reads `erp/permissions/adminItems` instead: the same sections, no collection.
 * On PostgreSQL (`NOCOBASE_TEST_DB_DIALECT=postgres`, see .agents/rules/performance.md) the test prints both timings
 * and holds the page's routes to the budget; on SQLite it only checks the answers.
 */
const POSTGRES =
  (process.env.NOCOBASE_TEST_DB_DIALECT ?? 'sqlite') === 'postgres';
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const median = (values: number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

test('the page routes are fast and describe no collection', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const timed = async (path: string) => {
    const start = performance.now();
    const response = await admin.fetch(path);
    const body = (await response.json()) as {
      data: { collections: unknown[]; sections: unknown[] };
    };
    return {
      status: response.status,
      ms: performance.now() - start,
      collections: body.data.collections.length,
      sections: body.data.sections.length,
      bytes: JSON.stringify(body).length,
    };
  };
  const plugin = await timed('/authorization/permissionSets/options');
  const first = await timed('/erp/permissions/adminItems');
  const later: number[] = [];
  for (let run = 0; run < 7; run += 1)
    later.push((await timed('/erp/permissions/adminItems')).ms);
  const grantFirst = await timed('/erp/permissions/grantableOptions');
  const grantLater: number[] = [];
  for (let run = 0; run < 7; run += 1)
    grantLater.push((await timed('/erp/permissions/grantableOptions')).ms);
  // The other reads of the page, as the page asks for them (client/pages/settings/permissions): each within the budget.
  const roles = (await (
    await admin.fetch('/erp/permissions/roles')
  ).json()) as {
    data: { key: string }[];
  };
  const key = roles.data[0]!.key;
  const page: Record<string, number> = {};
  const pageSpaced: Record<string, number> = {};
  for (const path of [
    '/authorization/permissions',
    '/erp/permissions/roles',
    '/erp/permissions/catalog',
    `/erp/permissions/roles/${key}`,
    '/erp/permissions/moduleAccess/holders',
    `/erp/settingsFigures/roleUsage?role=${key}`,
  ]) {
    await admin.fetch(path);
    const runs: number[] = [];
    for (let run = 0; run < 7; run += 1) {
      const start = performance.now();
      const response = await admin.fetch(path);
      await response.arrayBuffer();
      runs.push(performance.now() - start);
    }
    page[path] = median(runs);
    // Spaced calls, one second apart: a permission snapshot that expires between them shows here and not above.
    const spaced: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      const start = performance.now();
      const response = await admin.fetch(path);
      await response.arrayBuffer();
      spaced.push(performance.now() - start);
    }
    pageSpaced[path] = median(spaced);
  }
  const result = {
    page,
    pageSpaced,
    pluginOptions: plugin,
    adminItemsFirst: first,
    adminItemsMedian: median(later),
    grantableFirst: grantFirst.ms,
    grantableMedian: median(grantLater),
  };
  // The test runner hides console output: the numbers go to a file named by PERF_OUT when one is given.
  if (process.env.PERF_OUT)
    writeFileSync(
      process.env.PERF_OUT,
      JSON.stringify(
        { dialect: POSTGRES ? 'postgres' : 'sqlite', ...result },
        null,
        2,
      ),
    );
  expect(first.status).toBe(200);
  expect(first.collections).toBe(0);
  expect(first.sections).toBe(plugin.sections);
  expect(first.bytes).toBeLessThan(plugin.bytes);
  // The same items as the plugin's route, so the page loses nothing.
  if (POSTGRES) {
    // The first call builds the answer, the others read it from memory.
    expect(median(later)).toBeLessThan(100);
    for (const [path, ms] of Object.entries(page))
      expect({ path, fast: ms < 100 }).toEqual({ path, fast: true });
    expect(first.ms).toBeLessThan(plugin.ms);
  }
});
