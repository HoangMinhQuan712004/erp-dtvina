// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { databaseManagerToken } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { userDirectoryToken } from '../../server/users/directory.js';

/**
 * Accent-insensitive people search at 10 000 people (UX review F6; `server/users/directory.ts`): the index loads once,
 * a search then filters in memory, and a change to the table reloads it. The timings are printed for the build
 * decisions; the bounds are loose so a slow machine does not fail.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'test',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const FAMILY = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Đặng', 'Đỗ', 'Bùi'];
const MIDDLE = ['Văn', 'Thị', 'Minh', 'Đức', 'Ngọc', 'Quang'];
const GIVEN = [
  'An',
  'Bình',
  'Chi',
  'Dũng',
  'Đào',
  'Hà',
  'Khánh',
  'Long',
  'Mai',
  'Nam',
];
const COUNT = 10_000;

test('searching 10 000 people ignores accents and stays fast', async ({
  app,
  testApp,
}) => {
  const connection = app.container.resolve(databaseManagerToken).connection();
  const now = new Date();
  const rows = Array.from({ length: COUNT }, (_, index) => {
    const name = `${FAMILY[index % FAMILY.length]} ${MIDDLE[index % MIDDLE.length]} ${GIVEN[index % GIVEN.length]} ${index}`;
    return {
      id: `bulk-${index}`,
      name,
      username: `bulk${index}`,
      email: `bulk${index}@example.test`,
      emailVerified: false,
      kind: 'person',
      createdAt: now,
      updatedAt: now,
    };
  });
  for (let at = 0; at < rows.length; at += 500)
    await connection.query
      .insertInto('user')
      .values(rows.slice(at, at + 500))
      .execute();

  const directory = app.container.resolve(userDirectoryToken);
  const time = async <T>(work: () => Promise<T>) => {
    const start = performance.now();
    const result = await work();
    return { result, ms: Math.round(performance.now() - start) };
  };
  const cold = await time(() => directory.match('dang duc dung'));
  const warm = await time(() => directory.match('dang duc dung'));
  const broad = await time(() => directory.match('nguyen'));
  // What every request pays once the index is loaded: the stamp read alone (the best of five).
  let stampMs = Number.POSITIVE_INFINITY;
  for (let run = 0; run < 5; run += 1) {
    const start = performance.now();
    await directory.stamp();
    stampMs = Math.min(stampMs, performance.now() - start);
  }
  // "Đặng Đức Dũng": index ≡ 5 (mod 8), 3 (mod 6), 3 (mod 10), so 93, 213, 333…
  expect(cold.result?.length).toBeGreaterThan(0);
  expect(
    cold.result!.every((person) => person.name.startsWith('Đặng Đức Dũng')),
  ).toBe(true);
  expect(broad.result?.length).toBe(COUNT / FAMILY.length);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const route = await time(() => admin.fetch('/erp/users?q=DANG%20DUC%20DUNG'));
  expect(route.result.status).toBe(200);
  const body = (await route.result.json()) as { meta: { total: number } };
  expect(body.meta.total).toBe(cold.result!.length);
  const summary = await time(() => admin.fetch('/erp/users/summary'));
  expect(summary.result.status).toBe(200);
  const lastSignIn = await time(() =>
    admin.fetch('/erp/users?sort=lastSignInAt&pageSize=50'),
  );
  expect(lastSignIn.result.status).toBe(200);

  // A new person is found on the next search: the stamp query sees the change.
  await connection.query
    .insertInto('user')
    .values({
      ...rows[0]!,
      id: `late-${randomUUID()}`,
      name: 'Đoàn Thị Xuân',
      username: 'late',
      email: 'late@example.test',
    })
    .execute();
  const reload = await time(() => directory.match('doan thi xuan'));
  expect(reload.result?.map((person) => person.name)).toEqual([
    'Đoàn Thị Xuân',
  ]);

  const report = `[user-search] ${COUNT} people on ${connection.dialect}: index load + search ${cold.ms} ms, warm search ${warm.ms} ms, broad search ${broad.ms} ms, GET /erp/users?q= ${route.ms} ms, summary ${summary.ms} ms, sort by last sign-in ${lastSignIn.ms} ms, reload after a change ${reload.ms} ms, stamp read ${stampMs.toFixed(2)} ms`;
  // The test runner keeps console output quiet; USER_SEARCH_REPORT names a file to append the timings to.
  if (process.env.USER_SEARCH_REPORT)
    appendFileSync(process.env.USER_SEARCH_REPORT, `${report}\n`);
  expect(warm.ms).toBeLessThan(500);
  expect(route.ms).toBeLessThan(5000);
}, 120_000);
