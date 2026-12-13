// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import { databaseManagerToken } from '@nocobase/db';

import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { auditServiceToken } from '../../server/audit/service.js';
import {
  PUSH_REMINDER_COOLDOWN_MS,
  PUSH_REMINDER_KIND,
} from '../../server/notification-settings/push-reminder.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { holder, json, tag } from './org-fixture.js';

/**
 * `GET` and `POST /api/notificationSettings/channels/push/reminder`: the reminder that asks everyone without a push
 * device to turn it on (storage/ui-workflow/vong-3/cai-dat-5-man-v2, "Thông báo › Kênh gửi"). Each route answers 401
 * without a session, 403 without its permission (read to look, update to send), and 200 with the right people reached;
 * the limit is one reminder a day for the whole company, kept in the database so two clicks never both send.
 */
vi.setConfig({ testTimeout: 120_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const grant = (id: string, ...actions: string[]) => ({
  resource: { type: 'settings', id },
  actions,
});
const READ = grant('notification.settings', 'read');
const UPDATE = grant('notification.settings', 'read', 'update');
const PATH = '/notificationSettings/channels/push/reminder';
const post = (operation: string | null = `${Date.now()}.${randomUUID()}`) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    ...(operation ? { 'Idempotency-Key': operation } : {}),
  },
  body: '{}',
});

interface Status {
  configured: boolean;
  withoutDevice: number;
  lastSentAt: string | null;
  lastCount: number | null;
  nextAt: string | null;
}

/** Push set up, and the given people holding an enabled device (the service is replaced for the test). */
function withPushDevices<T>(
  app: { container: { resolve: (token: never) => unknown } },
  owners: readonly string[] | null,
  run: () => Promise<T>,
): Promise<T> {
  const push = app.container.resolve(webPushServiceToken as never) as {
    subscriptions: { enabled: () => Promise<unknown>; ready: boolean };
  };
  const original = push.subscriptions.enabled.bind(push.subscriptions);
  const ready = Object.getOwnPropertyDescriptor(push.subscriptions, 'ready');
  Object.defineProperty(push.subscriptions, 'ready', {
    value: owners !== null,
    configurable: true,
  });
  push.subscriptions.enabled = async () =>
    (owners ?? []).map((userId) => ({ userId, enabled: true })) as never;
  return run().finally(() => {
    push.subscriptions.enabled = original as never;
    if (ready) Object.defineProperty(push.subscriptions, 'ready', ready);
  });
}

async function resetLimit(app: {
  container: { resolve: (token: never) => unknown };
}): Promise<void> {
  const connection = (
    app.container.resolve(databaseManagerToken as never) as {
      connection(): {
        query: {
          deleteFrom(table: string): {
            where(
              column: string,
              op: string,
              value: unknown,
            ): {
              execute(): Promise<unknown>;
            };
          };
        };
      };
    }
  ).connection();
  await connection.query
    .deleteFrom('notificationReminders')
    .where('kind', '=', PUSH_REMINDER_KIND)
    .execute();
}

test('both routes refuse a stranger and a person without the permission', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const unrelated = await holder(app, testApp, admin, `Khác ${t}`, [
    grant('files', 'read'),
  ]);
  const reader = await holder(app, testApp, admin, `Đọc ${t}`, [READ]);
  expect((await testApp.request(PATH)).status).toBe(401);
  expect((await testApp.request(PATH, post())).status).toBe(401);
  expect((await unrelated.fetch(PATH)).status).toBe(403);
  expect((await unrelated.fetch(PATH, post())).status).toBe(403);
  // Reading the figure is allowed to a reader; sending to everyone is not.
  expect((await reader.fetch(PATH)).status).toBe(200);
  const refused = await reader.fetch(PATH, post());
  expect(refused.status).toBe(403);
});

test('the status says who has no device, whether push is set up, and when the next reminder may go', async ({
  app,
  testApp,
}) => {
  if (!app.container.has(webPushServiceToken as never)) return;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const reader = await holder(app, testApp, admin, `Đọc ${t}`, [READ]);
  await resetLimit(app);
  const off = await withPushDevices(app, null, async () =>
    json<{ data: Status }>(await reader.fetch(PATH)),
  );
  expect(off.data.configured).toBe(false);
  expect(off.data.nextAt).toBeNull();
  const on = await withPushDevices(app, [reader.person.id], async () =>
    json<{ data: Status }>(await reader.fetch(PATH)),
  );
  expect(on.data.configured).toBe(true);
  expect(on.data.withoutDevice).toBeGreaterThanOrEqual(1);
  expect(on.data.lastSentAt).toBeNull();
});

test('sends one Inbox message to each person without a device, once a day for the company', async ({
  app,
  testApp,
}) => {
  if (!app.container.has(webPushServiceToken as never)) return;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const sender = await holder(app, testApp, admin, `Gửi ${t}`, [UPDATE]);
  const lazy = await holder(app, testApp, admin, `Chưa bật ${t}`, [READ]);
  await resetLimit(app);
  const connection = app.container.resolve(databaseManagerToken).connection();

  // The sender has a device; everyone else, the lazy person included, has none.
  const first = await withPushDevices(app, [sender.person.id], async () => {
    const before = await json<{ data: Status }>(await sender.fetch(PATH));
    const reply = await sender.fetch(PATH, post());
    expect([
      reply.status,
      reply.status === 200 ? '' : await reply.clone().text(),
    ]).toEqual([200, '']);
    const body = await json<{ data: { count: number; sentAt: string } }>(reply);
    expect(body.data.count).toBe(before.data.withoutDevice);
    return body.data;
  });
  await app.container.resolve(noticeOutboxToken).idle();

  const inbox = (userId: string) =>
    connection.query
      .selectFrom('notificationInAppItems')
      .select(['title', 'actionUrl', 'target'])
      .where('userId', '=', userId)
      .where('kind', '=', PUSH_REMINDER_KIND)
      .execute<{ title: string; actionUrl: unknown; target: unknown }>();
  // The Delivery is a job of the notification plugin: it lands a moment after the outbox handed the notice over.
  await vi.waitFor(
    async () => expect(await inbox(lazy.person.id)).toHaveLength(1),
    { timeout: 20_000, interval: 250 },
  );
  // The person who already has a device is not reminded.
  expect(await inbox(sender.person.id)).toHaveLength(0);
  expect(JSON.stringify((await inbox(lazy.person.id))[0])).toContain(
    '/me/push-devices',
  );

  // The audit trail says who sent it and to how many.
  const audit = await app.container.resolve(auditServiceToken).list(
    {
      objectType: 'notification.settings',
      actions: ['notification.pushReminder'],
      limit: 5,
    } as never,
    () => true,
  );
  expect(audit.data.length).toBeGreaterThanOrEqual(1);
  expect(audit.data[0]?.actorId).toBe(sender.person.id);

  // A second reminder the same day, with another key, is refused with the time left.
  await withPushDevices(app, [sender.person.id], async () => {
    const again = await sender.fetch(PATH, post());
    expect(again.status).toBe(429);
    const error = await json<{
      error: { reason: string; metadata?: { retryAfterSeconds?: number } };
    }>(again);
    expect(error.error.reason).toBe('REMINDER_RATE_LIMITED');
    const wait = error.error.metadata?.retryAfterSeconds ?? 0;
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(PUSH_REMINDER_COOLDOWN_MS / 1000);
    // The status now says the same, and when.
    const status = await json<{ data: Status }>(await sender.fetch(PATH));
    expect(status.data.lastSentAt).toBe(first.sentAt);
    expect(status.data.lastCount).toBe(first.count);
    expect(status.data.nextAt).not.toBeNull();
  });
  // Nobody got a second message.
  await app.container.resolve(noticeOutboxToken).idle();
  expect(await inbox(lazy.person.id)).toHaveLength(1);

  // A day later it may go again.
  await connection.query
    .updateTable('notificationReminders')
    .set({
      lastSentAt: new Date(Date.now() - PUSH_REMINDER_COOLDOWN_MS - 1000),
    })
    .where('kind', '=', PUSH_REMINDER_KIND)
    .execute();
  await withPushDevices(app, [sender.person.id], async () => {
    expect((await sender.fetch(PATH, post())).status).toBe(200);
  });
});

test('the same key answers the first result again, and two clicks at once send once', async ({
  app,
  testApp,
}) => {
  if (!app.container.has(webPushServiceToken as never)) return;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const sender = await holder(app, testApp, admin, `Gửi ${t}`, [UPDATE]);
  await resetLimit(app);
  await withPushDevices(app, [sender.person.id], async () => {
    const key = `${Date.now()}.${randomUUID()}`;
    const one = await sender.fetch(PATH, post(key));
    expect(one.status).toBe(200);
    const replay = await sender.fetch(PATH, post(key));
    expect(replay.status).toBe(200);
    expect(replay.headers.get('Idempotency-Replayed')).toBe('true');
    expect((await json<{ data: unknown }>(replay)).data).toEqual(
      (await json<{ data: unknown }>(one)).data,
    );
  });
  await resetLimit(app);
  await withPushDevices(app, [sender.person.id], async () => {
    const replies = await Promise.all([
      sender.fetch(PATH, post()),
      sender.fetch(PATH, post()),
    ]);
    expect(replies.map((reply) => reply.status).sort()).toEqual([200, 429]);
  });
});

test('nothing is sent when push is not set up or everyone has a device, and a send needs its key', async ({
  app,
  testApp,
}) => {
  if (!app.container.has(webPushServiceToken as never)) return;
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const sender = await holder(app, testApp, admin, `Gửi ${t}`, [UPDATE]);
  await resetLimit(app);
  await withPushDevices(app, null, async () => {
    const reply = await sender.fetch(PATH, post());
    expect(reply.status).toBe(400);
    expect(
      (await json<{ error: { reason: string } }>(reply)).error.reason,
    ).toBe('PUSH_NOT_CONFIGURED');
  });
  const everyone = (
    await json<{ data: { id: string }[] }>(await admin.fetch('/users'))
  ).data.map((user) => user.id);
  await withPushDevices(app, [...everyone, sender.person.id], async () => {
    const reply = await sender.fetch(PATH, post());
    expect(reply.status).toBe(400);
    expect(
      (await json<{ error: { reason: string } }>(reply)).error.reason,
    ).toBe('NOTHING_TO_REMIND');
    expect((await sender.fetch(PATH, post(null))).status).toBe(400);
  });
  // A refused send leaves the day's reminder free: nothing was recorded.
  await withPushDevices(app, [sender.person.id], async () => {
    expect((await sender.fetch(PATH, post())).status).toBe(200);
  });
});

test('the channels list counts the whole company, not only the caller', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const reader = await holder(app, testApp, admin, `Đọc ${t}`, [READ]);
  const reply = await reader.fetch('/notificationSettings/channels');
  expect(reply.status).toBe(200);
  const channels = (
    await json<{
      data: {
        channel: string;
        recipients?: { reached: number; total: number };
      }[];
    }>(reply)
  ).data;
  const inbox = channels.find((item) => item.channel === 'inbox');
  expect(inbox?.recipients?.total).toBeGreaterThanOrEqual(2);
  expect(inbox?.recipients?.reached).toBe(inbox?.recipients?.total);
  const email = channels.find((item) => item.channel === 'email');
  expect(email?.recipients?.total).toBe(inbox?.recipients?.total);
  expect(email?.recipients?.reached).toBeLessThanOrEqual(
    email?.recipients?.total ?? 0,
  );
  const push = channels.find((item) => item.channel === 'push');
  expect(push?.recipients?.reached).toBe(0);
});
