// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { MigrationContext } from '@nocobase/db';

import migration from '../../database/main/migrations/202612131100_me_personal_figures.js';
import { AgentFigures } from '../../server/me/agent-figures.js';
import { deviceKeyOf, placeOf } from '../../server/me/device-figures.js';
import { suggestionFor, withAction } from '../../server/me/key-figures.js';
import {
  NotificationFigures,
  type KindFigure,
} from '../../server/me/notification-figures.js';
import { expiringKeyNotices } from '../../server/me/key-expiry.js';
import { MeNotifier, type MeNotice } from '../../server/me/notices.js';
import { createStandaloneServer } from '../../server/standalone.js';

/** The server figures of the personal pages (ca-nhan-v4/ghi-chu.md, M1 to M15). */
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

type TestApp = Parameters<typeof signIn>[0];
type Session = Awaited<ReturnType<typeof signIn>>;

async function person(testApp: TestApp, admin: Session, label: string) {
  const name = `${label}${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const created = await admin.fetch(
    '/users',
    json({
      name,
      username: name,
      email: `${name}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(created.status).toBe(201);
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  const session = await signIn(testApp, { username: name, password: PASSWORD });
  return { id, session };
}

const data = async <T>(response: Response): Promise<T> =>
  ((await response.json()) as { data: T }).data;

const GETS = [
  '/me/signIns',
  '/me/passwordState',
  '/me/devices',
  '/me/tableSettings',
  '/me/access',
  '/me/notificationStats',
  '/me/apiKeyDenials',
  '/me/agentUsage',
];

test('every figure needs a sign-in', async ({ testApp }) => {
  for (const path of GETS)
    expect((await testApp.request(path)).status).toBe(401);
  expect(
    (
      await testApp.request(
        '/me/devices/answer',
        json({ deviceKey: 'a', answer: 'mine' }),
      )
    ).status,
  ).toBe(401);
  expect(
    (await testApp.request('/me/notificationOpens', json({ kind: 'a' })))
      .status,
  ).toBe(401);
  expect(
    (await testApp.request('/me/apiKeys/x/addPermission', json({}))).status,
  ).toBe(401);
  expect(
    (await testApp.request('/me/reportToAdmin', json({ reason: 'noUnit' })))
      .status,
  ).toBe(401);
});

test('sign-ins, password flag and devices are the caller’s own (M3, M4, M15)', async ({
  testApp,
  database,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  const minh = await person(testApp, admin, 'minh');
  const query = database.connection().query;

  // M4: a password an administrator set stays flagged for its owner, and for nobody else.
  const flag = await data<{
    initialPassword: { setByName: string | null } | null;
  }>(await lan.session.fetch('/me/passwordState'));
  expect(flag.initialPassword).not.toBeNull();
  expect(
    (
      await data<{ initialPassword: unknown }>(
        await admin.fetch('/me/passwordState'),
      )
    ).initialPassword,
  ).toBeNull();

  // M3: lan's own sign-ins only.
  const mine = await data<{
    signIns: { at: string }[];
    failed: { count: number };
  }>(await lan.session.fetch('/me/signIns'));
  const adminList = await data<{ signIns: unknown[] }>(
    await admin.fetch('/me/signIns'),
  );
  expect(mine.failed.count).toBe(0);
  expect(mine.signIns.length).toBeGreaterThanOrEqual(1);
  expect(adminList.signIns.length).toBeGreaterThanOrEqual(1);
  expect(
    (
      await data<{ signIns: unknown[] }>(
        await minh.session.fetch('/me/signIns'),
      )
    ).signIns.length,
  ).toBeGreaterThanOrEqual(1);

  // M15: the first list is the baseline, nothing is asked.
  type Device = {
    key: string;
    isNew: boolean;
    answer: string | null;
    ip: string | null;
    current: boolean;
    sessions: number;
    sessionIds: string[];
  };
  const first = await data<Device[]>(await lan.session.fetch('/me/devices'));
  expect(first.length).toBeGreaterThanOrEqual(1);
  expect(first.every((device) => !device.isNew)).toBe(true);

  // A session from a browser and place never seen: new, with its address, until answered.
  const stranger = randomUUID();
  await query
    .insertInto('session')
    .values({
      id: stranger,
      token: `tok-${stranger}`,
      userId: lan.id,
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: new Date(),
      updatedAt: new Date(),
      ipAddress: '113.22.4.9',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
    })
    .execute();
  const second = await data<Device[]>(await lan.session.fetch('/me/devices'));
  const fresh = second.filter((device) => device.isNew);
  expect(fresh).toHaveLength(1);
  expect(fresh[0].ip).toBe('113.22.4.9');
  // The ids of its sessions come with it, so one device can be signed out; they are the person's own sessions.
  expect(fresh[0].sessionIds).toEqual([stranger]);
  expect(fresh[0].sessionIds).toHaveLength(fresh[0].sessions);
  expect(fresh[0].key).toContain('113.22.4.0/24');
  expect(second.find((device) => device.current)?.isNew).toBe(false);

  // Nobody else sees or answers lan's device: minh's list has no such device, an answer is 404.
  const others = await data<Device[]>(await minh.session.fetch('/me/devices'));
  expect(others.some((device) => device.key === fresh[0].key)).toBe(false);
  expect(
    (
      await minh.session.fetch(
        '/me/devices/answer',
        json({ deviceKey: fresh[0].key, answer: 'notMine' }),
      )
    ).status,
  ).toBe(404);
  expect(
    (
      await lan.session.fetch(
        '/me/devices/answer',
        json({ deviceKey: 'x', answer: 'bad' }),
      )
    ).status,
  ).toBe(400);

  // "Không phải tôi" ends that device's sessions and asks for a new password.
  const answered = await lan.session.fetch(
    '/me/devices/answer',
    json({ deviceKey: fresh[0].key, answer: 'notMine' }),
  );
  expect(answered.status).toBe(200);
  expect(
    await data<{ revoked: number; mustResetPassword: boolean }>(answered),
  ).toMatchObject({ revoked: 1, mustResetPassword: true });
  const gone = await query
    .selectFrom('session')
    .select(['id'])
    .where('id', '=', stranger)
    .execute();
  expect(gone).toHaveLength(0);
  expect(
    (await data<Device[]>(await lan.session.fetch('/me/devices'))).every(
      (device) => device.key !== fresh[0].key || device.answer === 'notMine',
    ),
  ).toBe(true);
});

test('table settings, profile, access and agent usage answer the caller’s own (M6, M8, M9, M10, M12, M13, M14)', async ({
  testApp,
  database,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  const query = database.connection().query;

  // M12
  expect(
    (
      await lan.session.fetch(
        '/me/tableSettings/settings.users',
        json({ hidden: ['email'], widths: { name: 200 } }, 'PUT'),
      )
    ).status,
  ).toBe(204);
  const tables = await data<
    { tableId: string; hidden: number; widths: number; kind: string }[]
  >(await lan.session.fetch('/me/tableSettings'));
  expect(tables).toEqual([
    expect.objectContaining({
      tableId: 'settings.users',
      hidden: 1,
      widths: 1,
      kind: 'table',
    }),
  ]);
  expect(await data<unknown[]>(await admin.fetch('/me/tableSettings'))).toEqual(
    [],
  );

  // M9, M10: nobody sent anything for lan to approve yet, then two different senders and one repeat.
  const profile = await data<{
    reportsTo: unknown;
    alsoIn: unknown[];
    approvalSenders30d: number;
  }>(await lan.session.fetch('/me/profile'));
  expect(profile).toMatchObject({
    reportsTo: null,
    alsoIn: [],
    approvalSenders30d: 0,
  });
  const run = async (submitterId: string, assigneeId: string, at: Date) => {
    const runId = randomUUID();
    await query
      .insertInto('approvalRuns')
      .values({
        id: runId,
        type: 'purchaseInvoice',
        recordId: randomUUID(),
        round: 1,
        state: '{}',
        status: 'running',
        submitterId,
        submittedAt: at,
      })
      .execute();
    await query
      .insertInto('approvalTasks')
      .values({
        id: randomUUID(),
        runId,
        type: 'purchaseInvoice',
        recordId: randomUUID(),
        level: 0,
        pass: 1,
        assigneeId,
        kind: 'original',
        status: 'pending',
        createdAt: at,
      })
      .execute();
  };
  const now = new Date();
  await run('sender-a', lan.id, now);
  await run('sender-a', lan.id, now);
  await run('sender-b', lan.id, now);
  await run('sender-c', lan.id, new Date(now.getTime() - 40 * 86_400_000));
  await run('sender-d', admin.user.id, now);
  expect(
    (
      await data<{ approvalSenders30d: number }>(
        await lan.session.fetch('/me/profile'),
      )
    ).approvalSenders30d,
  ).toBe(2);

  // M6, M8
  const access = await data<{
    modules: unknown[];
    keys: { rules: { personalDefaultDays: number } };
  }>(await lan.session.fetch('/me/access'));
  expect(Array.isArray(access.modules)).toBe(true);
  expect(typeof access.keys.rules.personalDefaultDays).toBe('number');

  // M13, M14: no run yet, so thirty empty days and no estimate made up.
  const usage = await data<{
    days: { runs: number }[];
    totalRuns: number;
    estimate: unknown;
  }>(await lan.session.fetch('/me/agentUsage?to=low'));
  expect(usage.days).toHaveLength(30);
  expect(usage.totalRuns).toBe(0);
  expect(usage.estimate).toBeNull();
  expect((await lan.session.fetch('/me/agentUsage?to=bogus')).status).toBe(400);
});

test('notification figures count the caller’s own inbox and push opens (M1, M2)', async ({
  testApp,
  database,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  const query = database.connection().query;
  const item = (userId: string, kind: string, read: boolean, ago = 0) =>
    query
      .insertInto('notificationInAppItems')
      .values({
        id: randomUUID(),
        deliveryId: randomUUID(),
        notificationId: randomUUID(),
        userId,
        body: 'x',
        kind,
        readAt: read ? new Date() : null,
        createdAt: new Date(Date.now() - ago * 86_400_000),
        updatedAt: new Date(),
      })
      .execute();
  await item(lan.id, 'erp2.approval.assigned', true);
  await item(lan.id, 'erp2.approval.assigned', false);
  await item(lan.id, 'erp2.approval.assigned', false, 45);
  await item(admin.user.id, 'erp2.approval.assigned', true);

  expect(
    (await lan.session.fetch('/me/notificationOpens', json({}))).status,
  ).toBe(400);
  for (let tap = 0; tap < 2; tap += 1)
    expect(
      (
        await lan.session.fetch(
          '/me/notificationOpens',
          json({ kind: 'erp2.approval.assigned' }),
        )
      ).status,
    ).toBe(204);

  const stats = await data<{
    kinds: KindFigure[];
    forecast: { basis: string; perDay: Record<string, number> };
  }>(await lan.session.fetch('/me/notificationStats'));
  const figure = stats.kinds.find(
    (kind) => kind.kind === 'erp2.approval.assigned',
  );
  expect(figure?.inbox).toEqual({ sent: 2, opened: 1 });
  expect(figure?.push).toEqual({ sent: 0, opened: 2 });
  expect(figure?.email.opened).toBeNull();
  expect(Object.keys(stats.forecast.perDay).sort()).toEqual([
    'everything',
    'mine',
    'minimal',
  ]);
  // The administrator's own count is not lan's.
  const adminStats = await data<{ kinds: KindFigure[] }>(
    await admin.fetch('/me/notificationStats'),
  );
  expect(
    adminStats.kinds.find((kind) => kind.kind === 'erp2.approval.assigned')
      ?.inbox,
  ).toEqual({ sent: 1, opened: 1 });
});

test('key refusals and adding a permission stay with the key’s owner (M5)', async ({
  testApp,
  database,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  expect(
    await data<unknown[]>(await lan.session.fetch('/me/apiKeyDenials')),
  ).toEqual([]);
  const body = {
    resource: { type: 'composite', id: 'doc.purchaseInvoice' },
    action: 'update',
  };
  const key = async (owner: string) => {
    const id = randomUUID();
    await database
      .connection()
      .query.insertInto('apikey')
      .values({
        id,
        configId: 'default',
        name: 'khoá thử',
        key: `hash-${id}`,
        referenceId: owner,
        enabled: true,
        rateLimitEnabled: false,
        requestCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as never)
      .execute();
    return id;
  };
  const add = (who: Session, id: string, payload: unknown = body) =>
    who.fetch(`/me/apiKeys/${id}/addPermission`, json(payload));
  const lans = await key(lan.id);
  const admins = await key(admin.user.id);
  // A person who may not make keys of their own cannot change one either.
  expect((await add(lan.session, lans)).status).toBe(403);
  // A key that does not exist, and one that belongs to someone else, are the same 404.
  expect((await add(admin, lans)).status).toBe(404);
  expect((await add(admin, randomUUID())).status).toBe(404);
  expect((await add(admin, admins, { action: 1 })).status).toBe(400);
  // A key that is its owner in full has nothing to extend.
  expect((await add(admin, admins)).status).toBe(400);
});

test('"Báo quản trị" is for a person in no unit and goes out once a day (M11)', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  expect(
    (await lan.session.fetch('/me/reportToAdmin', json({ reason: 'other' })))
      .status,
  ).toBe(400);
  const first = await lan.session.fetch(
    '/me/reportToAdmin',
    json({ reason: 'noUnit' }),
  );
  expect(first.status).toBe(200);
  const sentFirst = (await data<{ sent: number }>(first)).sent;
  const second = await data<{ sent: number; alreadySentToday: boolean }>(
    await lan.session.fetch('/me/reportToAdmin', json({ reason: 'noUnit' })),
  );
  // The same day, the same people: nothing goes out again.
  expect(second.sent).toBe(0);
  if (sentFirst > 0) expect(second.alreadySentToday).toBe(true);
});

test('keys about to expire are noticed once, with the right days (M7)', async ({
  testApp,
  database,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  const day = 86_400_000;
  const make = async (name: string, inDays: number | null, enabled = true) => {
    const id = randomUUID();
    await database
      .connection()
      .query.insertInto('apikey')
      .values({
        id,
        configId: 'default',
        name,
        key: `hash-${id}`,
        referenceId: lan.id,
        enabled,
        rateLimitEnabled: false,
        requestCount: 0,
        expiresAt: inDays === null ? null : new Date(Date.now() + inDays * day),
        createdAt: new Date(),
        updatedAt: new Date(),
      } as never)
      .execute();
    return id;
  };
  const soon = await make('sắp hết', 3);
  await make('còn lâu', 20);
  await make('đã hết', -1);
  await make('không hạn', null);
  await make('đã tắt', 2, false);
  const notices = (await expiringKeyNotices(database)).filter(
    (notice) => notice.userId === lan.id,
  );
  expect(notices).toHaveLength(1);
  expect(notices[0]).toMatchObject({
    reference: soon,
    event: 'apiKeyExpiring',
    variables: { name: 'sắp hết', days: '3' },
  });
  expect(notices[0].key).toContain(soon);
});

test('the notifier sends one Inbox message per key and counts a repeat as sent before (M7, M11)', async () => {
  const sent: { idempotencyKey: string; to: string; title: string }[] = [];
  const seen = new Set<string>();
  const notifier = new MeNotifier({
    notifications: () =>
      ({
        send: async (input: {
          idempotencyKey: string;
          messages: Record<string, { to: string; title: string }>;
        }) => {
          if (seen.has(input.idempotencyKey))
            throw Object.assign(new Error('again'), {
              code: 'IDEMPOTENCY_KEY_CONFLICT',
            });
          seen.add(input.idempotencyKey);
          const message = Object.values(input.messages)[0];
          sent.push({
            idempotencyKey: input.idempotencyKey,
            to: message.to,
            title: message.title,
          });
        },
      }) as never,
    i18n: () => undefined,
    inbox: 'inbox',
    locale: 'vi-VN',
  });
  const notice: MeNotice = {
    key: 'k1',
    userId: 'u1',
    event: 'adminReport',
    variables: { person: 'Khoa' },
    path: '/settings/organization',
    reference: 'u2',
  };
  expect(await notifier.deliver([notice])).toEqual({
    sent: ['k1'],
    already: [],
  });
  expect(await notifier.deliver([notice])).toEqual({
    sent: [],
    already: ['k1'],
  });
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ idempotencyKey: 'k1', to: 'u1' });
  // Without an Inbox channel nothing is sent and nothing is claimed.
  const none = new MeNotifier({
    notifications: () => ({}) as never,
    i18n: () => undefined,
    locale: 'vi-VN',
  });
  expect(await none.deliver([notice])).toEqual({ sent: [], already: [] });
});

test('a refused request now keeps its real path in the audit trail', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const lan = await person(testApp, admin, 'lan');
  const refused = await lan.session.fetch('/erp/permissions/roles');
  expect(refused.status).toBe(403);
  const { auditServiceToken } = await import('../../server/audit/service.js');
  const trail = await app.container
    .resolve(auditServiceToken)
    .list({ action: 'access.denied' }, () => false);
  const row = trail.data.find((entry) => entry.actorId === lan.id);
  const changes = row?.changes as
    { details?: { path?: string } } | null | undefined;
  expect(changes?.details?.path).toContain('/erp/permissions/roles');
});

test('the migration creates and drops its tables, up, down and up again', async ({
  database,
  connection,
}) => {
  const context = {
    builder: database.builder(),
  } as unknown as MigrationContext;
  const exists = async (name: string) =>
    (await connection.client<any>()).schema.hasTable(name);
  expect(await exists('notification_push_opens')).toBe(true);
  expect(await exists('user_known_devices')).toBe(true);
  await migration.down(context);
  expect(await exists('notification_push_opens')).toBe(false);
  expect(await exists('user_known_devices')).toBe(false);
  await migration.up(context);
  expect(await exists('notification_push_opens')).toBe(true);
  expect(await exists('user_known_devices')).toBe(true);
});

describe('pure parts', () => {
  it('places an address in a block and never keeps the whole address', () => {
    expect(placeOf('113.22.4.9')).toBe('113.22.4.0/24');
    expect(placeOf('::ffff:10.0.5.200')).toBe('10.0.5.0/24');
    expect(placeOf('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64');
    expect(placeOf(null)).toBeNull();
    const key = deviceKeyOf({
      ipAddress: '113.22.4.9',
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
    });
    expect(key.key).not.toContain('113.22.4.9');
    expect(key.key).toContain('113.22.4.0/24');
  });

  const grantable = {
    grants: [
      {
        resource: { type: 'composite', id: 'doc.purchaseInvoice' },
        title: null,
        actions: [
          { action: 'read', title: null, humanOnly: null, risk: null },
          { action: 'update', title: null, humanOnly: null, risk: null },
          {
            action: 'approve',
            title: null,
            humanOnly: { key: 'x' },
            risk: null,
          },
        ],
      },
    ],
  } as never;

  it('names the one permission a refused document request lacked, only if the caller may give it', () => {
    expect(
      suggestionFor(
        'PUT',
        '/api/documents/purchaseInvoice/records/abc',
        grantable,
      ),
    ).toEqual({
      resource: { type: 'composite', id: 'doc.purchaseInvoice' },
      action: 'update',
    });
    expect(
      suggestionFor('GET', '/api/documents/purchaseInvoice/records', grantable)
        ?.action,
    ).toBe('read');
    // Not held by the caller, human only, another type, not a document route: no suggestion.
    expect(
      suggestionFor(
        'DELETE',
        '/api/documents/purchaseInvoice/records/abc',
        grantable,
      ),
    ).toBeUndefined();
    expect(
      suggestionFor(
        'POST',
        '/api/documents/purchaseInvoice/records/a/approve',
        grantable,
      ),
    ).toBeUndefined();
    expect(
      suggestionFor('PUT', '/api/documents/other/records/abc', grantable),
    ).toBeUndefined();
    expect(
      suggestionFor('GET', '/api/erp/permissions/roles', grantable),
    ).toBeUndefined();
  });

  it('adds an action to a key once', () => {
    const base = {
      grants: [
        {
          resource: { type: 'composite', id: 'doc.purchaseInvoice' },
          actions: [{ action: 'read' }],
        },
      ],
    };
    const suggestion = {
      resource: { type: 'composite', id: 'doc.purchaseInvoice' },
      action: 'update',
    };
    const once = withAction(base, suggestion);
    expect(once.grants[0].actions.map((entry) => entry.action)).toEqual([
      'read',
      'update',
    ]);
    expect(withAction(once, suggestion)).toEqual(once);
    expect(withAction({ grants: [] }, suggestion).grants[0].actions).toEqual([
      { action: 'update' },
    ]);
  });

  const figure = (kind: string, push: number, email: number): KindFigure => ({
    kind,
    inbox: { sent: 100, opened: 10 },
    push: { sent: push, opened: 0 },
    email: { sent: email, opened: null },
  });
  const figures = new NotificationFigures(undefined as never);
  const infos = [
    { id: 'a.approval', group: 'approval', required: [] as never },
    { id: 'a.record', group: 'record', required: [] as never },
    { id: 'a.invite', group: 'account', required: ['email'] as never },
  ];

  it('forecasts notices a day for each way of receiving from 30 days', () => {
    const result = figures.forecast(
      [
        figure('a.approval', 30, 0),
        figure('a.record', 60, 30),
        figure('a.invite', 0, 3),
      ],
      infos,
    );
    expect(result.perDay).toEqual({ everything: 4.1, mine: 1.1, minimal: 0.1 });
    // A kind the person cannot receive any more is left out.
    expect(
      figures.forecast([figure('gone', 300, 0)], infos).perDay.everything,
    ).toBe(0);
  });

  it('estimates a change of reasoning effort from the average run of the new level, and never from nothing', () => {
    const usage = {
      days: [],
      totalRuns: 30,
      totalCost: 60,
      pricedRuns: 30,
      currency: 'USD',
      byEffort: [
        {
          effort: 'high',
          runs: 20,
          cost: 50,
          pricedRuns: 20,
          averageCost: 2.5,
        },
        {
          effort: 'medium',
          runs: 10,
          cost: 10,
          pricedRuns: 10,
          averageCost: 1,
        },
        { effort: 'low', runs: 0, cost: 0, pricedRuns: 0, averageCost: null },
      ],
    };
    const agents = new AgentFigures(undefined as never);
    expect(agents.estimate(usage, 'high', 'medium')).toEqual({
      from: 'high',
      to: 'medium',
      runs: 20,
      nowCost: 50,
      thenCost: 20,
      delta: -30,
      currency: 'USD',
    });
    expect(agents.estimate(usage, 'high', 'low')).toBeUndefined();
    expect(agents.estimate(usage, 'high', 'xhigh')).toBeUndefined();
    expect(agents.estimate(usage, 'none', 'medium')).toBeUndefined();
  });
});
