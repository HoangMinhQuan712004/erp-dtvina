// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import { notificationSettingsToken } from '../../server/notification-settings/service.js';

/**
 * Personal settings › Thông báo: each person turns each kind off or on per channel, only for themselves; the notifiers
 * ask `gate(kind, userId)` and a person's "off" stops that channel for that person alone.
 */
vi.setConfig({ testTimeout: 120_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;
const json = (method: string, body?: unknown) => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

async function person(admin: Session, testApp: Parameters<typeof signIn>[0]) {
  const username = `p${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const response = await admin.fetch(
    '/users',
    json('POST', {
      name: username,
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(response.status).toBe(201);
  const id = ((await response.json()) as { data: { id: string } }).data.id;
  return {
    id,
    session: await signIn(testApp, { username, password: PASSWORD }),
  };
}

const KIND = 'erp2.approval.reminder';

test('a person sees their kinds, turns one channel off, and only they are affected', async ({
  app,
  testApp,
  request,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ann = await person(admin, testApp);
  const bob = await person(admin, testApp);

  // 401: nobody signed in.
  expect((await request('/notificationSettings/mine')).status).toBe(401);
  expect(
    (
      await request(
        `/notificationSettings/mine/${KIND}/channels/inbox`,
        json('PUT', { enabled: false }),
      )
    ).status,
  ).toBe(401);

  // 200: any signed-in person, with no settings grant, reads their own list.
  const list = await ann.session.fetch('/notificationSettings/mine');
  expect(list.status).toBe(200);
  const kinds = ((await list.json()) as { data: any[] }).data;
  const mine = kinds.find((item) => item.id === KIND);
  expect(mine.channels.inbox).toEqual({ required: false, enabled: true });
  // Kinds that go to an address or an invitee are not personal.
  expect(kinds.some((item) => item.id.startsWith('users.'))).toBe(false);
  expect(kinds.some((item) => item.id.startsWith('erp2.accounting.'))).toBe(
    false,
  );

  const off = await ann.session.fetch(
    `/notificationSettings/mine/${KIND}/channels/inbox`,
    json('PUT', { enabled: false }),
  );
  expect(off.status).toBe(200);
  expect(
    ((await off.json()) as { data: any }).data.channels.inbox.enabled,
  ).toBe(false);

  const settings = app.container.resolve(notificationSettingsToken);
  expect((await settings.gate(KIND, ann.id)).inbox).toBe(false);
  expect((await settings.gate(KIND, bob.id)).inbox).toBe(true);
  expect((await settings.gate(KIND)).inbox).toBe(true);

  // Bob's own list is untouched.
  const bobs = (await (
    await bob.session.fetch('/notificationSettings/mine')
  ).json()) as { data: any[] };
  expect(
    bobs.data.find((item) => item.id === KIND).channels.inbox.enabled,
  ).toBe(true);

  // Back on.
  const on = await ann.session.fetch(
    `/notificationSettings/mine/${KIND}/channels/inbox`,
    json('PUT', { enabled: true }),
  );
  expect(on.status).toBe(200);
  expect((await settings.gate(KIND, ann.id)).inbox).toBe(true);
});

test('refuses a channel the kind never uses and one it cannot go without', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ann = await person(admin, testApp);
  const unused = await ann.session.fetch(
    '/notificationSettings/mine/erp2.approval.approved/channels/push',
    json('PUT', { enabled: false }),
  );
  expect(unused.status).toBe(400);
  const unknown = await ann.session.fetch(
    '/notificationSettings/mine/erp2.nope/channels/inbox',
    json('PUT', { enabled: false }),
  );
  expect(unknown.status).toBe(404);
  const invitation = await ann.session.fetch(
    '/notificationSettings/mine/users.invitation/channels/email',
    json('PUT', { enabled: false }),
  );
  expect(invitation.status).toBe(400);
});
