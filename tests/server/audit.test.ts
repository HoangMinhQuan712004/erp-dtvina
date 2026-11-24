import { randomUUID } from 'node:crypto';
// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  auditServiceToken,
  decodeCursor,
  diffRows,
  encodeCursor,
  type AuditEventRow,
} from '../../server/audit/service.js';
import { adminActionOf } from '../../server/audit/http-middleware.js';
import { parseUserAgent } from '../../server/audit/user-agent.js';
import {
  parseTrustedProxies,
  resolveClientAddress,
} from '../../server/security/client-address.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
type Row = AuditEventRow;

test('a change and its audit row commit or roll back together, and no route edits a row', async ({
  app,
  connection,
  testApp,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  await expect(
    connection.transaction(async (transaction) => {
      await audit.record(transaction, {
        category: 'data',
        action: 'record.create',
        objectType: 'X',
        objectId: 'rolled-back',
      });
      throw new Error('business failure after the audit row');
    }),
  ).rejects.toThrow('business failure');
  const kept = await connection.query
    .selectFrom('auditEvents')
    .selectAll()
    .where('objectId', '=', 'rolled-back')
    .execute();
  expect(kept).toHaveLength(0);

  const id = await audit.recordStandalone({
    category: 'data',
    action: 'record.create',
    objectType: 'X',
    objectId: 'kept',
  });
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  for (const method of ['PATCH', 'PUT', 'DELETE'])
    expect(
      (await admin.fetch(`/audit/events/${id}`, json({}, method))).status,
    ).toBeGreaterThanOrEqual(404);
  const row = (await (await admin.fetch(`/audit/events/${id}`)).json()) as {
    data: Row;
  };
  expect(row.data).toMatchObject({
    id,
    actorType: 'system',
    source: 'system',
    result: 'success',
  });
  // The detail names what the row points to (components.md rule 13): a person and a role by name, never more.
  const person = await connection.query
    .selectFrom('user')
    .select(['id', 'name'])
    .executeTakeFirstOrThrow();
  const role = (
    await app.container.resolve(authorizationToken).permissionSets.list()
  )[0];
  const named = await audit.recordStandalone({
    category: 'admin',
    action: 'permission.assign',
    objectType: 'user',
    objectId: String(person.id),
    changes: {
      details: {
        role: role.key,
        subject: { type: 'user', id: String(person.id) },
      },
    },
  });
  const read = (await (await admin.fetch(`/audit/events/${named}`)).json()) as {
    meta: { refs: Record<string, Record<string, unknown>> };
  };
  expect(read.meta.refs.people).toEqual({
    [String(person.id)]: person.name,
  });
  expect(Object.keys(read.meta.refs.roles)).toEqual([role.key]);
  expect(read.meta.refs.units).toEqual({});
  expect(
    (await (await admin.fetch(`/audit/events/${id}`)).json()).meta.refs,
  ).toEqual({ people: {}, units: {}, roles: {}, types: {} });
});

test('sign-ins, password changes and refusals are recorded without secrets', async ({
  app,
  testApp,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  for (let attempt = 0; attempt < 3; attempt += 1)
    await testApp.request(
      '/auth/sign-in/username',
      json({ username: 'nobody-here', password: 'wrong-password-123' }),
    );
  const failed = await audit.list(
    { action: 'auth.signIn', result: 'denied' },
    () => false,
  );
  expect(failed.data).toHaveLength(3);
  for (const row of failed.data) {
    expect(row.category).toBe('security');
    expect(row.objectLabel).toBe('nobody-here');
    expect(JSON.stringify(row)).not.toContain('wrong-password-123');
  }

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await admin.fetch(
        '/users',
        json({
          name: 'Lan',
          username: 'lan',
          email: 'lan@example.test',
          password: 'Member-test-123!',
        }),
      )
    ).status,
  ).toBe(201);
  const created = await audit.list({ action: 'user.create' }, () => false);
  expect(created.data[0]).toMatchObject({
    category: 'admin',
    actorType: 'user',
    actorId: admin.user.id,
  });

  const lan = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });
  const success = await audit.list(
    { action: 'auth.signIn', result: 'success' },
    () => false,
  );
  expect(success.data.map((row) => row.actorId)).toContain(lan.user.id);
  // The sign-in carries the session it created, so it opens that session's group of actions.
  expect(
    success.data.find((row) => row.actorId === lan.user.id)?.sessionId,
  ).toEqual(expect.any(String));

  expect(
    (
      await lan.fetch(
        '/auth/change-password',
        json({
          currentPassword: 'Member-test-123!',
          newPassword: 'Changed-test-123!',
        }),
      )
    ).status,
  ).toBe(200);
  const changed = await audit.list(
    { action: 'auth.passwordChange' },
    () => false,
  );
  expect(changed.data[0]?.changes).toEqual({ secrets: ['password'] });
  expect(JSON.stringify(changed.data)).not.toContain('Changed-test-123!');

  // A user without the audit permission is refused, and the refusal itself is recorded.
  const refused = await lan.fetch('/audit/events');
  expect(refused.status).toBe(403);
  const denials = await audit.list({ action: 'access.denied' }, () => false);
  expect(denials.data[0]).toMatchObject({
    result: 'denied',
    actorId: lan.user.id,
    objectId: 'GET /api/audit/events',
    requestId: refused.headers.get('x-request-id'),
  });
});

test('values of a sensitive group are hidden from a viewer without it', async ({
  app,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  audit.registerObjectType({ type: 'A', fieldGroups: { price: 'N1' } });
  const id = await audit.recordStandalone({
    category: 'data',
    action: 'record.update',
    objectType: 'A',
    objectId: 'A-001',
    changes: {
      fields: { price: { from: 100, to: 120 }, note: { from: 'a', to: 'b' } },
      rows: {
        lines: {
          added: [{ id: '1', price: 5, item: 'X' }],
          removed: [],
          changed: [{ id: '2', fields: { price: { from: 1, to: 2 } } }],
        },
      },
    },
  });
  const hidden = await audit.get(id, () => false);
  expect(hidden?.changes?.fields).toEqual({
    price: { from: { hidden: 'N1' }, to: { hidden: 'N1' } },
    note: { from: 'a', to: 'b' },
  });
  expect(hidden?.changes?.rows?.lines?.added).toEqual([
    { id: '1', price: { hidden: 'N1' }, item: 'X' },
  ]);
  const shown = await audit.get(id, (_type, group) => group === 'N1');
  expect(shown?.changes?.fields?.price).toEqual({ from: 100, to: 120 });
});

test('retention removes only rows past their group retention, in batches, and records the purge', async ({
  app,
  connection,
  testApp,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  const day = 24 * 60 * 60 * 1000;
  const now = new Date();
  const insert = async (objectId: string, age: number, category = 'data') =>
    connection.query
      .insertInto('auditEvents')
      .values({
        ...audit.build({
          category: category as 'data',
          action: 'record.update',
          objectType: 'retention',
          objectId,
        }),
        occurredAt: new Date(now.getTime() - age * day),
      })
      .execute();
  for (let index = 0; index < 5; index += 1) await insert(`old-${index}`, 31);
  await insert('young', 29);
  await insert('security-old', 400, 'security');

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (await admin.fetch('/audit/retention', json({ data: 30 }, 'PUT'))).status,
  ).toBe(204);
  const settings = (await (await admin.fetch('/audit/retention')).json()) as {
    data: { category: string; days: number | null }[];
  };
  expect(settings.data.find((row) => row.category === 'data')?.days).toBe(30);
  const changeRow = await audit.list(
    { action: 'audit.retentionUpdate' },
    () => false,
  );
  expect(changeRow.data[0]?.changes?.fields).toEqual({
    data: { from: null, to: 30 },
  });

  const counts = await audit.purgeExpired(now, 2);
  expect(counts).toEqual({ data: 5 });
  const left = (await connection.query
    .selectFrom('auditEvents')
    .select('objectId')
    .where('objectType', '=', 'retention')
    .execute()) as { objectId: string }[];
  expect(left.map((row) => row.objectId).sort()).toEqual([
    'security-old',
    'young',
  ]);
  const purge = await audit.list({ action: 'audit.purge' }, () => false);
  expect(purge.data[0]?.changes?.details).toEqual({ deleted: { data: 5 } });
});

test('the list pages by cursor with a fixed number of permission checks', async ({
  app,
  testApp,
}) => {
  const audit = app.container.resolve(auditServiceToken);
  audit.registerObjectType({ type: 'P', fieldGroups: { price: 'N1' } });
  for (let index = 0; index < 20; index += 1)
    await audit.recordStandalone({
      category: 'data',
      action: 'checks.test',
      objectType: 'P',
      objectId: String(index),
      changes: { fields: { price: { from: index, to: index + 1 } } },
    });
  let checks = 0;
  const checked = await audit.list({ action: 'checks.test', limit: 20 }, () => {
    checks += 1;
    return false;
  });
  expect(checked.data).toHaveLength(20);
  expect(checks).toBe(1);
  for (let index = 0; index < 7; index += 1)
    await audit.recordStandalone({
      category: 'data',
      action: 'page.test',
      objectId: String(index),
    });
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const seen: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    pages += 1;
    if (pages > 5)
      throw new Error(`cursor does not advance: ${seen.join(',')}`);
    const query = new URLSearchParams({
      action: 'page.test',
      pageSize: '3',
      ...(cursor ? { cursor } : {}),
    });
    const page = (await (
      await admin.fetch(`/audit/events?${query}`)
    ).json()) as {
      data: Row[];
      meta: { nextCursor: string | null };
    };
    seen.push(...page.data.map((row) => row.objectId!));
    cursor = page.meta.nextCursor;
  } while (cursor);
  expect(seen).toEqual(['6', '5', '4', '3', '2', '1', '0']);
  // The authorization service lists the two audit settings items for the permission editor.
  const authz = app.container.resolve(authorizationToken);
  expect(authz.settings.grant('audit.events', ['read', 'export'])).toBeTruthy();
});

describe('audit helpers', () => {
  it('reads the client address through trusted proxies only', () => {
    const trusted = parseTrustedProxies('127.0.0.1,10.0.0.0/8');
    expect(resolveClientAddress('203.0.113.9', '1.2.3.4', trusted)).toBe(
      '203.0.113.9',
    );
    expect(resolveClientAddress('127.0.0.1', '1.2.3.4', trusted)).toBe(
      '1.2.3.4',
    );
    expect(
      resolveClientAddress('::ffff:10.1.2.3', '1.2.3.4, 10.0.0.7', trusted),
    ).toBe('1.2.3.4');
    expect(resolveClientAddress('127.0.0.1', undefined, trusted)).toBe(
      '127.0.0.1',
    );
    expect(() => parseTrustedProxies('not-an-ip')).toThrow('TRUSTED_PROXIES');
    expect(parseTrustedProxies('::1').has('::1')).toBe(true);
  });

  it('splits a User-Agent into device, system and browser', () => {
    expect(
      parseUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toEqual({
      deviceType: 'desktop',
      os: 'Windows 10/11',
      browser: 'Chrome 131.0',
    });
    expect(
      parseUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
      ),
    ).toEqual({ deviceType: 'mobile', os: 'iOS 17.5', browser: 'Safari 17.5' });
    expect(parseUserAgent(undefined)).toEqual({ deviceType: 'other' });
  });

  it('names administration actions and diffs child rows', () => {
    expect(adminActionOf('user', 'POST', '/api/users')).toBe('user.create');
    expect(adminActionOf('user', 'PATCH', '/api/users/:userId')).toBe(
      'user.update',
    );
    expect(adminActionOf('user', 'POST', '/api/users/:userId/ban')).toBe(
      'user.ban',
    );
    expect(
      diffRows(
        [
          { id: 1, qty: 1 },
          { id: 2, qty: 2 },
        ],
        [
          { id: 2, qty: 3 },
          { id: 3, qty: 1 },
        ],
      ),
    ).toEqual({
      added: [{ id: 3, qty: 1 }],
      removed: [{ id: 1, qty: 1 }],
      changed: [{ id: '2', fields: { qty: { from: 2, to: 3 } } }],
    });
    // A cursor carries its sort, its filter and the keys of its row (phase 6j); anything else does not decode.
    const position = {
      sort: 'actor',
      order: 'asc',
      filter: 'f1',
      part: 0,
      value: 'Lan',
      occurredAt: new Date('2026-11-21T01:02:03.004Z'),
      id: '42',
    } as const;
    expect(decodeCursor(encodeCursor(position))).toEqual(position);
    expect(decodeCursor('not-a-cursor')).toBeUndefined();
    expect(
      decodeCursor(
        Buffer.from(
          JSON.stringify(['nope', 'asc', 'f', 0, null, 'x', '1']),
        ).toString('base64url'),
      ),
    ).toBeUndefined();
  });
});
