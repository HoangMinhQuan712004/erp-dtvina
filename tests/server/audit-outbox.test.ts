// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import {
  AUDIT_OUTBOX_TABLE,
  AUDIT_TABLE,
  OUTCOME_UNKNOWN,
  auditServiceToken,
  type AuditService,
} from '../../server/audit/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The audit outbox (docs/design/decisions-summary.md #1): an action a plugin answers on its own route (here the Users
 * plugin's `POST /api/users` and the sign-in) is noted before the plugin runs, so a failed write after the plugin's
 * commit, or a crash before the row was written, still reaches the trail through the sweep; and a change whose note
 * cannot be written is refused before the plugin runs.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const post = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const person = () => {
  const username = `outbox${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  return {
    name: `Người ${username}`,
    username,
    email: `${username}@example.test`,
    password: 'Outbox-test-123!',
  };
};
type Row = Record<string, unknown>;
/** Everything slower than a heartbeat counts as old for the sweep in these tests. */
const NOW = -60_000;

test('a failed write after the plugin committed stays in the outbox and the sweep writes it with its outcome', async ({
  app,
  testApp,
  connection,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  // The row of `user.create` cannot be written once the plugin has answered.
  const insert = vi
    .spyOn(
      audit as unknown as { insertRow: AuditService['record'] },
      'insertRow',
    )
    .mockRejectedValueOnce(new Error('database went away'));
  const values = person();
  const created = await admin.fetch('/users', post(values));
  insert.mockRestore();
  // The plugin's answer stands.
  expect(created.status).toBe(201);
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  const rowsAbout = () =>
    connection.query
      .selectFrom(AUDIT_TABLE)
      .selectAll()
      .where('action', '=', 'user.create')
      .where('objectId', '=', userId)
      .execute<Row>();
  expect(await rowsAbout()).toEqual([]);
  const notes = await connection.query
    .selectFrom(AUDIT_OUTBOX_TABLE)
    .selectAll()
    .execute<Row>();
  expect(notes).toHaveLength(1);
  expect(JSON.parse(String(notes[0]!.final))).toEqual([
    expect.objectContaining({
      row: expect.objectContaining({
        id: notes[0]!.id,
        action: 'user.create',
        objectId: userId,
        result: 'success',
      }),
    }),
  ]);

  // A young note is left to its request; an old one is moved, once.
  expect(await audit.sweepOutbox()).toBe(0);
  expect(await audit.sweepOutbox(NOW)).toBe(1);
  expect(await audit.sweepOutbox(NOW)).toBe(0);
  const rows = await rowsAbout();
  expect(rows).toEqual([
    expect.objectContaining({
      id: notes[0]!.id,
      result: 'success',
      category: 'admin',
      actorType: 'user',
      objectLabel: values.name,
    }),
  ]);
  // The request's context (address, agent) was kept on the note.
  expect(rows[0]!.requestId).toBeTruthy();
});

test('a request that never settled is written as "outcome unknown"; a moved row is not written twice', async ({
  app,
  connection,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  // As if the process died while the plugin ran.
  const lost = await audit.prepare({
    category: 'admin',
    action: 'apiKey.create',
    objectType: 'apiKey',
  });
  // As if the process died after writing the row but before removing the note.
  const moved = await audit.prepare({
    category: 'security',
    action: 'auth.passwordChange',
    objectType: 'user',
  });
  await audit.settle(moved, [
    {
      category: 'security',
      action: 'auth.passwordChange',
      objectType: 'user',
    },
  ]);
  const settled = await connection.query
    .selectFrom(AUDIT_TABLE)
    .select(['id'])
    .where('id', '=', moved.id)
    .execute<Row>();
  expect(settled).toHaveLength(1);
  await connection.query
    .insertInto(AUDIT_OUTBOX_TABLE)
    .values({
      id: moved.id,
      provisional: JSON.stringify({
        row: { id: moved.id },
        links: [],
      }),
      // No outcome recorded: the sweep would write the provisional row, which is already there.
      final: null,
      createdAt: new Date(moved.occurredAt),
    })
    .execute();

  expect(await audit.sweepOutbox(NOW)).toBe(2);
  const unknown = await connection.query
    .selectFrom(AUDIT_TABLE)
    .selectAll()
    .where('id', '=', lost.id)
    .executeTakeFirst<Row>();
  expect(unknown).toMatchObject({
    action: 'apiKey.create',
    result: 'error',
    reason: OUTCOME_UNKNOWN,
  });
  expect(
    await connection.query
      .selectFrom(AUDIT_TABLE)
      .select(['id'])
      .where('id', '=', moved.id)
      .execute<Row>(),
  ).toHaveLength(1);
  expect(
    await connection.query.selectFrom(AUDIT_OUTBOX_TABLE).selectAll().execute(),
  ).toEqual([]);
});

test('a change whose note cannot be written is refused before the plugin runs; a sign-in still goes ahead', async ({
  app,
  testApp,
  connection,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const prepare = vi
    .spyOn(audit, 'prepare')
    .mockRejectedValue(new Error('database is locked'));
  try {
    const values = person();
    const refused = await admin.fetch('/users', post(values));
    expect(refused.status).toBe(503);
    expect(
      ((await refused.json()) as { error: { reason: string } }).error.reason,
    ).toBe('AUDIT_UNAVAILABLE');
    expect(
      await connection.query
        .selectFrom('user')
        .select(['id'])
        .where('username', '=', values.username)
        .execute(),
    ).toEqual([]);

    // Signing in is not a change: it works, and its row is written after the answer.
    const session = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(session).toBeTruthy();
  } finally {
    prepare.mockRestore();
  }
  const signIns = await connection.query
    .selectFrom(AUDIT_TABLE)
    .select(['id', 'result'])
    .where('action', '=', 'auth.signIn')
    .execute<Row>();
  expect(signIns.length).toBeGreaterThanOrEqual(2);
  expect(signIns.every((row) => row.result === 'success')).toBe(true);
});

test('in the normal case the note is settled by its own request and nothing is left', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const values = person();
  const created = await admin.fetch('/users', post(values));
  expect(created.status).toBe(201);
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  // A refused one (the same user name again) records nothing and leaves nothing.
  const again = await admin.fetch(
    '/users',
    post({ ...values, email: `x${values.email}` }),
  );
  expect(again.status).toBeGreaterThanOrEqual(400);
  expect(again.status).toBeLessThan(500);
  expect(
    await connection.query.selectFrom(AUDIT_OUTBOX_TABLE).selectAll().execute(),
  ).toEqual([]);
  const creates = await connection.query
    .selectFrom(AUDIT_TABLE)
    .select(['objectId', 'result'])
    .where('action', '=', 'user.create')
    .where('objectLabel', '=', values.name)
    .execute<Row>();
  expect(creates).toEqual([{ objectId: userId, result: 'success' }]);
});
