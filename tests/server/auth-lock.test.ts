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
import { auditServiceToken } from '../../server/audit/service.js';
import migration from '../../database/main/migrations/202612131000_user_login_states.js';

/**
 * Sign-in lock, unlock, reset link and the "initial password" flag (xac-thuc/brief-dung.md, đợt 1). Three wrong passwords
 * lock an account for three seconds here (`loginLock` of config.yml).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    loginLock: { allowConsecutiveLoginAttempts: 3, allowLoginAfterFail: 3 },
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
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Admin = Awaited<ReturnType<typeof signIn>>;
type TestApp = Parameters<typeof signIn>[0];

async function createPerson(admin: Admin, via = '/users') {
  const username = `u${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const created = await admin.fetch(
    via,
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

const attempt = (testApp: TestApp, username: string, password: string) =>
  testApp.request('/auth/sign-in/username', json({ username, password }));

interface Summary {
  blocked: {
    total: number;
    items: { id: string; failedCount: number; blockedUntil: string }[];
  };
  manyFailures: { total: number; items: { id: string }[] };
  initialPassword: { total: number; items: { id: string }[] };
  invitations: { pending: number; expired: number } | null;
  neverSignedIn: number;
  disabled: number;
  limits: Record<string, number>;
}
async function summary(admin: Admin): Promise<Summary> {
  const response = await admin.fetch('/erp/authentication/summary');
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: Summary }).data;
}

test('locks after the allowed wrong passwords, refuses the right one, opens again after the time', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { id, username } = await createPerson(admin);
  for (let n = 0; n < 3; n += 1)
    expect((await attempt(testApp, username, 'wrong-password-1')).status).toBe(
      401,
    );
  const locked = await attempt(testApp, username, PASSWORD);
  expect(locked.status).toBe(429);
  const body = JSON.stringify(await locked.json());
  expect(body).not.toContain(username);
  expect(body).not.toContain(PASSWORD);
  const listed = await summary(admin);
  expect(listed.blocked.items.map((row) => row.id)).toContain(id);
  expect(listed.blocked.items.find((row) => row.id === id)?.failedCount).toBe(
    3,
  );
  expect(listed.limits).toMatchObject({
    allowConsecutiveLoginAttempts: 3,
    allowLoginAfterFail: 3,
  });

  await wait(3300);
  expect((await attempt(testApp, username, PASSWORD)).status).toBe(200);
  expect(
    (await summary(admin)).blocked.items.map((row) => row.id),
  ).not.toContain(id);
});

test('a right password clears the counter, so the next wrong ones start from zero', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { username } = await createPerson(admin);
  for (let n = 0; n < 2; n += 1)
    await attempt(testApp, username, 'wrong-password-1');
  expect((await attempt(testApp, username, PASSWORD)).status).toBe(200);
  for (let n = 0; n < 2; n += 1)
    expect((await attempt(testApp, username, 'wrong-password-1')).status).toBe(
      401,
    );
  // Two and two, never three in a row: still open.
  expect((await attempt(testApp, username, PASSWORD)).status).toBe(200);
});

test('the refusal does not tell whether the account exists, and an unknown name leaves no row', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { username } = await createPerson(admin);
  const ghost = `ghost_${randomUUID().slice(0, 8)}`;
  for (let n = 0; n < 5; n += 1)
    expect((await attempt(testApp, ghost, 'wrong-password-1')).status).toBe(
      401,
    );
  const rows = await connection.query
    .selectFrom('userLoginStates')
    .selectAll()
    .execute();
  // Creating accounts leaves the initial-password rows only; nobody has a failure counted.
  expect(rows.every((row) => Number(row.failedCount) === 0)).toBe(true);
  for (let n = 0; n < 3; n += 1)
    await attempt(testApp, username, 'wrong-password-1');
  const locked = await attempt(testApp, username, PASSWORD);
  expect(locked.status).toBe(429);
  const known = (await locked.json()) as { message?: string; code?: string };
  // The same text for every locked account, whoever it is.
  const second = await createPerson(admin);
  for (let n = 0; n < 3; n += 1)
    await attempt(testApp, second.username, 'wrong-password-1');
  const other = (await (
    await attempt(testApp, second.username, PASSWORD)
  ).json()) as { message?: string; code?: string };
  expect(other).toEqual(known);
  expect(known.code).toBe('TOO_MANY_FAILED_ATTEMPTS');
  // The wrong password of an unknown account says nothing about locks either.
  const unknownBody = JSON.stringify(
    await (await attempt(testApp, ghost, 'x')).json(),
  );
  expect(unknownBody).not.toContain('Too many');
});

test('unlock: 401, 403, 200 and a row on the trail', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const plainPerson = await createPerson(admin);
  const plain = await signIn(testApp, {
    username: plainPerson.username,
    password: PASSWORD,
  });
  const other = await createPerson(admin);
  for (let n = 0; n < 3; n += 1)
    await attempt(testApp, other.username, 'wrong-password-1');
  expect((await attempt(testApp, other.username, PASSWORD)).status).toBe(429);

  expect(
    (await testApp.request(`/erp/users/${other.id}/unlock`, json({}))).status,
  ).toBe(401);
  expect(
    (await plain.fetch(`/erp/users/${other.id}/unlock`, json({}))).status,
  ).toBe(403);
  const ok = await admin.fetch(`/erp/users/${other.id}/unlock`, json({}));
  expect(ok.status).toBe(200);
  expect(
    ((await ok.json()) as { data: { unlocked: boolean } }).data.unlocked,
  ).toBe(true);
  expect((await attempt(testApp, other.username, PASSWORD)).status).toBe(200);
  const audit = app.container.resolve(auditServiceToken);
  const trail = await audit.list({ action: 'user.unlock' }, () => false);
  expect(trail.data[0]).toMatchObject({
    objectId: other.id,
    actorId: admin.user.id,
  });
  // Nothing to clear the second time: still 200, no new row.
  const again = await admin.fetch(`/erp/users/${other.id}/unlock`, json({}));
  expect(
    ((await again.json()) as { data: { unlocked: boolean } }).data.unlocked,
  ).toBe(false);
  expect(
    (await audit.list({ action: 'user.unlock' }, () => false)).data,
  ).toHaveLength(1);
});

test('send reset link: 401, 403, and the missing conditions when the flow cannot run', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { id, username } = await createPerson(admin);
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect(
    (await testApp.request(`/erp/users/${id}/sendResetLink`, json({}))).status,
  ).toBe(401);
  expect(
    (await plain.fetch(`/erp/users/${id}/sendResetLink`, json({}))).status,
  ).toBe(403);
  const refused = await admin.fetch(`/erp/users/${id}/sendResetLink`, json({}));
  expect(refused.status).toBe(400);
  const body = (await refused.json()) as {
    error: {
      reason: string;
      metadata?: { conditions?: { key: string; state: string }[] };
    };
  };
  expect(body.error.reason).toBe('PASSWORD_RESET_UNAVAILABLE');
  expect(body.error.metadata?.conditions?.map((c) => c.key)).toEqual(
    expect.arrayContaining(['enabled', 'sender', 'origin']),
  );
  expect(
    body.error.metadata?.conditions?.find((c) => c.key === 'enabled')?.state,
  ).toBe('missing');
});

test('the initial-password flag is set by an administrator and cleared by the person', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const viaPlugin = await createPerson(admin);
  const viaErp = await createPerson(admin, '/erp/users');
  let listed = (await summary(admin)).initialPassword.items.map(
    (row) => row.id,
  );
  expect(listed).toEqual(expect.arrayContaining([viaPlugin.id, viaErp.id]));

  // The person changes it: cleared.
  const person = await signIn(testApp, {
    username: viaPlugin.username,
    password: PASSWORD,
  });
  const changed = await person.fetch(
    '/auth/change-password',
    json({ currentPassword: PASSWORD, newPassword: 'Another-pass-456!' }),
  );
  expect(changed.status).toBe(200);
  listed = (await summary(admin)).initialPassword.items.map((row) => row.id);
  expect(listed).not.toContain(viaPlugin.id);
  expect(listed).toContain(viaErp.id);

  // An administrator sets a new password: on again.
  const reset = await admin.fetch(
    `/users/${viaPlugin.id}/resetPassword`,
    json({ password: 'Admin-chosen-789!' }),
  );
  expect(reset.status).toBeLessThan(300);
  listed = (await summary(admin)).initialPassword.items.map((row) => row.id);
  expect(listed).toContain(viaPlugin.id);
});

test('the summary answers 401 and 403 and holds the numbers the page needs', async ({
  testApp,
}) => {
  expect((await testApp.request('/erp/authentication/summary')).status).toBe(
    401,
  );
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const { username } = await createPerson(admin);
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect((await plain.fetch('/erp/authentication/summary')).status).toBe(403);
  const data = await summary(admin);
  expect(data.invitations).toEqual({ pending: 0, expired: 0 });
  expect(typeof data.neverSignedIn).toBe('number');
  expect(typeof data.disabled).toBe('number');
  expect(data.limits.listLimit).toBe(20);
});

test('the migration creates and drops userLoginStates, up, down and up again', async ({
  database,
  connection,
}) => {
  const context = {
    builder: database.builder(),
  } as unknown as MigrationContext;
  const exists = async () => {
    const knex = await connection.client<any>();
    return knex.schema.hasTable('user_login_states');
  };
  expect(await exists()).toBe(true);
  await migration.down(context);
  expect(await exists()).toBe(false);
  await migration.up(context);
  expect(await exists()).toBe(true);
});
