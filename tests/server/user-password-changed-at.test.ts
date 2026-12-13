// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { MigrationContext } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import migration from '../../database/main/migrations/202612131200_user_password_changed_at.js';

/**
 * "Đổi N ngày trước" in a profile (Người dùng, hàng Mật khẩu, brief-dung.md đợt 5): the server writes
 * `userLoginStates.passwordChangedAt` each time a password changes, and `GET /erp/users` returns it per person. An
 * account with no recorded change answers null, never a guessed date.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const PASSWORD = 'Member-test-123!';
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

type Admin = Awaited<ReturnType<typeof signIn>>;

async function createPerson(admin: Admin) {
  const username = `u${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const created = await admin.fetch(
    '/erp/users',
    json({
      name: 'Người thử',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(created.status).toBe(201);
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  return { id, username };
}

async function changedAtOf(admin: Admin, query: string, id: string) {
  const response = await admin.fetch(
    `/erp/users?q=${encodeURIComponent(query)}`,
  );
  expect(response.status).toBe(200);
  const rows = (
    (await response.json()) as {
      data: { id: string; passwordChangedAt?: string | null }[];
    }
  ).data;
  const row = rows.find((item) => item.id === id);
  expect(row).toBeDefined();
  return row!.passwordChangedAt;
}

test('the list answers 401 and 403, then 200 with passwordChangedAt per person', async ({
  testApp,
}) => {
  expect((await testApp.request('/erp/users')).status).toBe(401);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { username } = await createPerson(admin);
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect((await plain.fetch('/erp/users')).status).toBe(403);
  expect((await admin.fetch('/erp/users')).status).toBe(200);
});

test('an administrator creating the account records the date; an account with no record says null', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const before = Date.now() - 2000;
  const { id, username } = await createPerson(admin);
  const changed = await changedAtOf(admin, username, id);
  expect(typeof changed).toBe('string');
  expect(new Date(changed!).getTime()).toBeGreaterThanOrEqual(before);

  // The seeded administrator never went through a password change here: no date, and never a made-up one.
  const adminRow = await connection.query
    .selectFrom('user')
    .select(['id'])
    .where('username', '=', DEFAULT_ADMIN_CREDENTIALS.username)
    .executeTakeFirst<{ id: string }>();
  expect(adminRow).toBeDefined();
  expect(
    await changedAtOf(admin, DEFAULT_ADMIN_CREDENTIALS.username, adminRow!.id),
  ).toBeNull();
});

test('the owner changing the password moves the date on, and the row stays', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { id, username } = await createPerson(admin);
  const first = await changedAtOf(admin, username, id);
  await new Promise((resolve) => setTimeout(resolve, 30));
  const person = await signIn(testApp, { username, password: PASSWORD });
  const changed = await person.fetch(
    '/auth/change-password',
    json({ currentPassword: PASSWORD, newPassword: 'Another-pass-456!' }),
  );
  expect(changed.status).toBe(200);
  const second = await changedAtOf(admin, username, id);
  expect(new Date(second!).getTime()).toBeGreaterThan(
    new Date(first!).getTime(),
  );
  // The initial-password mark is gone but the row stays, holding the date.
  const row = await connection.query
    .selectFrom('userLoginStates')
    .selectAll()
    .where('userId', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  expect(row?.initialPasswordSetAt ?? null).toBeNull();
  expect(row?.passwordChangedAt).toBeTruthy();
});

test('the migration adds and drops the column, up, down and up again', async ({
  database,
  connection,
}) => {
  const context = {
    builder: database.builder(),
  } as unknown as MigrationContext;
  const has = async () => {
    const knex = await connection.client<any>();
    return knex.schema.hasColumn('user_login_states', 'password_changed_at');
  };
  expect(await has()).toBe(true);
  await migration.down(context);
  expect(await has()).toBe(false);
  await migration.up(context);
  expect(await has()).toBe(true);
});
