// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { cleanError } from '../../server/notification-settings/history.js';

/**
 * Tab "Lịch sử gửi" (notification-settings.md, "Lịch sử gửi (`GET /history`)"): the plugin's deliveries filtered and
 * paged on the server, behind the plugin's own log grant, without anything about the recipient or the message.
 *
 * The rows are written straight into the plugin's tables of this test database, shaped as the plugin writes them
 * (ISO text times, the error as JSON text), so each filter has rows that must and must not match.
 */
vi.setConfig({ testTimeout: 120_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    // Only the Inbox is configured: push and email are recognised by their channel type.
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';
const HISTORY = '/notificationSettings/history';
const SECRET = 'SECRET-BODY-7f3a';
const ADDRESS = 'victim-7f3a@example.test';
const ENDPOINT = 'https://push.example.test/send/7f3a-endpoint';

interface Entry {
  id: string;
  notificationId: string;
  sourceType: string;
  sourceReferenceId: string | null;
  channel: string | null;
  channelName: string;
  status: string;
  attemptCount: number;
  lastError: unknown;
  createdAt: string;
}
interface Reply {
  status: number;
  body: {
    data?: Entry[];
    meta?: { nextPageToken?: string };
    error?: { reason: string };
  };
}

async function list(
  session: Session,
  query: Record<string, string>,
): Promise<Reply> {
  const response = await session.fetch(
    `${HISTORY}?${new URLSearchParams(query)}`,
  );
  return { status: response.status, body: (await response.json()) as never };
}

const T0 = Date.parse('2026-10-01T08:00:00.000Z');
const at = (seconds: number) => new Date(T0 + seconds * 1000).toISOString();

interface Seed {
  readonly sourceType: string;
  readonly sourceReferenceId?: string;
  readonly at: string;
  readonly deliveries: readonly {
    readonly id?: string;
    readonly channelName: string;
    readonly channelType: string;
    readonly status: string;
    readonly lastError?: unknown;
  }[];
}

async function seed(database: DatabaseManager, seeds: readonly Seed[]) {
  const connection = database.connection();
  const dispatches: Record<string, unknown>[] = [];
  const deliveries: Record<string, unknown>[] = [];
  for (const item of seeds) {
    const id = randomUUID();
    dispatches.push({
      id,
      sourceType: item.sourceType,
      sourceReferenceId: item.sourceReferenceId ?? null,
      createdAt: item.at,
      updatedAt: item.at,
      idempotencyKey: `history-test:${id}`,
      requestFingerprint: 'fingerprint-7f3a',
    });
    for (const delivery of item.deliveries)
      deliveries.push({
        id: delivery.id ?? randomUUID(),
        notificationId: id,
        channelName: delivery.channelName,
        channelType: delivery.channelType,
        recipientSnapshot: JSON.stringify({
          email: ADDRESS,
          endpoint: ENDPOINT,
        }),
        messageSnapshot: JSON.stringify({ title: SECRET, body: SECRET }),
        providerType: delivery.channelType,
        attemptCount: delivery.status === 'pending' ? 0 : 1,
        status: delivery.status,
        nextRunAt: null,
        leaseToken: 'lease-7f3a',
        leaseExpiresAt: item.at,
        lastError:
          delivery.lastError === undefined
            ? null
            : JSON.stringify(JSON.stringify(delivery.lastError)),
        retryResolution: null,
        providerIdempotency: JSON.stringify({ startedAt: item.at }),
        createdAt: item.at,
        updatedAt: item.at,
      });
  }
  for (let index = 0; index < dispatches.length; index += 100)
    await connection.query
      .insertInto('notificationDispatches')
      .values(dispatches.slice(index, index + 100))
      .execute();
  for (let index = 0; index < deliveries.length; index += 100)
    await connection.query
      .insertInto('notificationDeliveries')
      .values(deliveries.slice(index, index + 100))
      .execute();
}

interface World {
  admin: Session;
  logs: Session;
  reader: Session;
  stranger: Session;
}
let built: Promise<World> | undefined;
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
) {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'historyLogs',
      grants: [
        {
          resource: { type: 'page', id: 'notification.logs' },
          actions: [{ action: 'access' }],
        },
      ] as never,
    });
    await authz.permissionSets.create({
      key: 'historySettingsReader',
      grants: [
        {
          resource: { type: 'settings', id: 'notification.settings' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    const sessions: Record<string, Session> = {};
    const grants: Record<string, string | undefined> = {
      logs: 'historyLogs',
      reader: 'historySettingsReader',
      stranger: undefined,
    };
    for (const [name, permissionSet] of Object.entries(grants)) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch('/users', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
        body: JSON.stringify({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      });
      expect(response.status).toBe(201);
      const id = ((await response.json()) as { data: { id: string } }).data.id;
      if (permissionSet)
        await authz.permissionSets.assign({
          permissionSet,
          subject: { type: 'user', id },
        });
      sessions[name] = await signIn(testApp, { username, password: PASSWORD });
    }

    await seed(database, [
      {
        sourceType: 'hist.a',
        at: at(1),
        deliveries: [
          { channelName: 'inbox', channelType: 'in-app', status: 'accepted' },
          {
            id: 'history-failed-push',
            channelName: 'webPush',
            channelType: 'web-push',
            status: 'failed',
            lastError: {
              category: 'recipient',
              code: 'GONE',
              message: 'Web Push service rejected the request (410).',
              endpoint: ENDPOINT,
              recipient: ADDRESS,
            },
          },
        ],
      },
      {
        sourceType: 'hist.b',
        at: at(2),
        deliveries: [
          {
            channelName: 'mailer',
            channelType: 'smtp',
            status: 'retrying',
            lastError: { category: 'made-up', message: 'Timed out.' },
          },
        ],
      },
      {
        sourceType: 'notificationTest',
        sourceReferenceId: 'hist.a',
        at: at(3),
        deliveries: [
          { channelName: 'inbox', channelType: 'in-app', status: 'accepted' },
        ],
      },
      {
        sourceType: 'notificationTest',
        sourceReferenceId: 'channel:push',
        at: at(4),
        deliveries: [
          { channelName: 'webPush', channelType: 'web-push', status: 'failed' },
        ],
      },
      {
        sourceType: 'hist.a',
        at: at(100_000),
        deliveries: [
          { channelName: 'inbox', channelType: 'in-app', status: 'pending' },
        ],
      },
      // 118 notifications for paging, two of them in the same millisecond, and one with two deliveries.
      ...Array.from({ length: 118 }, (_, index) => ({
        sourceType: 'hist.page',
        at: at(1_000 + Math.min(index, 116)),
        deliveries: [
          { channelName: 'inbox', channelType: 'in-app', status: 'accepted' },
          ...(index === 40
            ? [
                {
                  channelName: 'webPush',
                  channelType: 'web-push',
                  status: 'accepted',
                },
              ]
            : []),
        ],
      })),
    ]);
    return {
      admin,
      logs: sessions.logs!,
      reader: sessions.reader!,
      stranger: sessions.stranger!,
    };
  })();
  return built;
}

const ids = (reply: Reply) =>
  (reply.body.data ?? []).map((row) => `${row.sourceType}:${row.status}`);

test('the history needs a signed-in person with the log grant of the plugin', async ({
  app,
  testApp,
  database,
  request,
}) => {
  const { admin, logs, reader, stranger } = await world(app, testApp, database);
  expect((await request(HISTORY)).status).toBe(401);
  for (const session of [stranger, reader]) {
    const refused = await list(session, {});
    expect(refused.status).toBe(403);
    expect(refused.body.error?.reason).toBe('NOTIFICATION_HISTORY_FORBIDDEN');
  }
  const allowed = await list(logs, { sourceType: 'hist.a' });
  expect(allowed.status).toBe(200);
  expect(allowed.body.data).toHaveLength(3);
  expect((await list(admin, { sourceType: 'hist.a' })).status).toBe(200);
});

test('each filter narrows the rows, and they add up', async ({
  app,
  testApp,
  database,
}) => {
  const { logs } = await world(app, testApp, database);
  // Kinds, several at once, newest first.
  expect(ids(await list(logs, { sourceType: 'hist.a,hist.b' }))).toEqual([
    'hist.a:pending',
    'hist.b:retrying',
    'hist.a:failed',
    'hist.a:accepted',
  ]);
  // A channel by its configured name (inbox) or by its type (push, email are not configured here).
  const inbox = await list(logs, { sourceType: 'hist.a', channel: 'inbox' });
  expect(inbox.body.data?.map((row) => row.channel)).toEqual([
    'inbox',
    'inbox',
  ]);
  const push = await list(logs, { sourceType: 'hist.a', channel: 'push' });
  expect(push.body.data?.map((row) => [row.channel, row.channelName])).toEqual([
    ['push', 'webPush'],
  ]);
  expect(
    (await list(logs, { sourceType: 'hist.b', channel: 'email' })).body
      .data?.[0]?.channel,
  ).toBe('email');
  // A status.
  expect(
    ids(await list(logs, { sourceType: 'hist.a,hist.b', status: 'failed' })),
  ).toEqual(['hist.a:failed']);
  // Tests only; with kinds, the tests of those kinds.
  const tests = await list(logs, { tests: 'true', to: at(10) });
  expect(
    tests.body.data?.map((row) => [row.sourceType, row.sourceReferenceId]),
  ).toEqual([
    ['notificationTest', 'channel:push'],
    ['notificationTest', 'hist.a'],
  ]);
  expect(
    (await list(logs, { tests: 'true', sourceType: 'hist.a' })).body.data?.map(
      (row) => row.sourceReferenceId,
    ),
  ).toEqual(['hist.a']);
  expect(
    (await list(logs, { tests: 'true', status: 'failed', to: at(10) })).body
      .data,
  ).toHaveLength(1);
  // A time range: from included, to excluded.
  expect(
    ids(
      await list(logs, {
        sourceType: 'hist.a,hist.b',
        from: at(1),
        to: at(2),
      }),
    ),
  ).toEqual(['hist.a:failed', 'hist.a:accepted']);
  expect(ids(await list(logs, { sourceType: 'hist.a', from: at(50) }))).toEqual(
    ['hist.a:pending'],
  );
  // Input that is not a filter.
  for (const query of [
    { channel: 'fax' },
    { status: 'sent' },
    { from: 'yesterday' },
    { from: at(5), to: at(1) },
    { pageSize: '101' },
    { sourceType: 'bad kind' },
    { recipient: ADDRESS },
  ])
    expect({ query, status: (await list(logs, query)).status }).toEqual({
      query,
      status: 400,
    });
});

test('pages follow each other without a gap or a repeat, even in the same millisecond', async ({
  app,
  testApp,
  database,
}) => {
  const { logs } = await world(app, testApp, database);
  const seen: Entry[] = [];
  let token: string | undefined;
  const sizes: number[] = [];
  do {
    const page = await list(logs, {
      sourceType: 'hist.page',
      pageSize: '50',
      ...(token ? { pageToken: token } : {}),
    });
    expect(page.status).toBe(200);
    sizes.push(page.body.data!.length);
    seen.push(...page.body.data!);
    token = page.body.meta?.nextPageToken;
  } while (token);
  expect(sizes).toEqual([50, 50, 19]);
  expect(new Set(seen.map((row) => row.id)).size).toBe(119);
  const order = seen.map((row) => [row.createdAt, row.id].join(' '));
  expect(order).toEqual([...order].sort().reverse());
  // The default page is 50; a token this list did not issue is refused.
  expect(
    (await list(logs, { sourceType: 'hist.page' })).body.data,
  ).toHaveLength(50);
  const bad = await list(logs, { pageToken: 'not-a-token' });
  expect(bad.status).toBe(400);
  expect(bad.body.error?.reason).toBe('INVALID_PAGE_TOKEN');
});

test('nothing about the recipient or the message leaves the server; the error is the cleaned one', async ({
  app,
  testApp,
  database,
}) => {
  const { logs } = await world(app, testApp, database);
  const reply = await list(logs, { sourceType: 'hist.a,hist.b' });
  const text = JSON.stringify(reply.body);
  for (const forbidden of [
    SECRET,
    ADDRESS,
    ENDPOINT,
    'lease',
    'recipientSnapshot',
    'messageSnapshot',
    'providerIdempotency',
    'idempotencyKey',
    'requestFingerprint',
    'fingerprint-7f3a',
  ])
    expect({ forbidden, found: text.includes(forbidden) }).toEqual({
      forbidden,
      found: false,
    });
  const byStatus = new Map(reply.body.data!.map((row) => [row.status, row]));
  expect(byStatus.get('failed')).toMatchObject({
    id: 'history-failed-push',
    attemptCount: 1,
    lastError: {
      category: 'recipient',
      code: 'GONE',
      message: 'Web Push service rejected the request (410).',
    },
  });
  expect(
    Object.keys(byStatus.get('failed')!.lastError as object).sort(),
  ).toEqual(['category', 'code', 'message']);
  expect(byStatus.get('retrying')!.lastError).toEqual({
    category: 'unknown',
    message: 'Timed out.',
  });
  expect(byStatus.get('accepted')!.lastError).toBeNull();
});

test('a stored error is cleaned the way the plugin reads it', () => {
  expect(cleanError(null)).toBeNull();
  expect(cleanError('not json')).toBeNull();
  expect(cleanError({ code: 'X' })).toBeNull();
  expect(
    cleanError(JSON.stringify({ message: 'm', code: 'c', extra: ADDRESS })),
  ).toEqual({ message: 'm', code: 'c' });
  expect(cleanError({ message: 'm', category: 'network' })).toEqual({
    message: 'm',
    category: 'network',
  });
});
