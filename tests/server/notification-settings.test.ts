// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import {
  notificationServiceToken,
  notificationTemplateRegistryToken,
} from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';

import { createStandaloneServer } from '../../server/standalone.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { notificationSettingsToken } from '../../server/notification-settings/service.js';

/**
 * System settings › Thông báo (notification-settings.md, "Kiểm tra khi làm"): who may read, change and test; the
 * switches and the words as the real approval notifier sends them; test sends that only reach the caller.
 */
vi.setConfig({ testTimeout: 120_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    // Only the Inbox is configured: push and email answer "not configured".
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const key = () => `${Date.now()}.${randomUUID()}`;
const write = (
  body: unknown,
  method: string,
  operation: string | null = key(),
) => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    ...(operation ? { 'Idempotency-Key': operation } : {}),
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';
const BASE = '/notificationSettings';

interface Reply {
  status: number;
  headers: Headers;
  body: {
    data?: any;
    error?: {
      reason: string;
      fieldViolations?: { field: string; reason?: string }[];
      metadata?: {
        retryAfterSeconds?: number;
        unknownVariables?: { title?: string[]; body?: string[] };
      };
    };
  };
}
async function call(
  session: Session,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'PUT',
  operation: string | null = key(),
): Promise<Reply> {
  const response = await session.fetch(
    `${BASE}${path}`,
    method === 'GET' ? undefined : write(body, method, operation),
  );
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text ? JSON.parse(text) : {},
  };
}

interface World {
  admin: Session;
  reader: Session;
  stranger: Session;
}
let built: Promise<World> | undefined;
function world(app: Application, testApp: Parameters<typeof signIn>[0]) {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'notificationReader',
      grants: [
        {
          resource: { type: 'settings', id: 'notification.settings' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    const sessions: Record<string, Session> = {};
    for (const name of ['reader', 'stranger']) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        write(
          {
            name,
            username,
            email: `${username}@example.test`,
            password: PASSWORD,
          },
          'POST',
        ),
      );
      expect(response.status).toBe(201);
      const id = ((await response.json()) as { data: { id: string } }).data.id;
      if (name === 'reader')
        await authz.permissionSets.assign({
          permissionSet: 'notificationReader',
          subject: { type: 'user', id },
        });
      sessions[name] = await signIn(testApp, { username, password: PASSWORD });
    }
    return { admin, reader: sessions.reader!, stranger: sessions.stranger! };
  })();
  return built;
}

const ROUTES: readonly [string, string, unknown?][] = [
  ['GET', '/scenarios'],
  [
    'PUT',
    '/scenarios/erp2.approval.reminder/channels/inbox',
    { enabled: false },
  ],
  ['GET', '/channels'],
  ['PUT', '/channels/inbox', { enabled: false }],
  ['GET', '/scenarios/erp2.approval.reminder/content'],
  [
    'PUT',
    '/scenarios/erp2.approval.reminder/content',
    { title: 'x', body: 'y' },
  ],
  ['DELETE', '/scenarios/erp2.approval.reminder/content'],
  ['POST', '/scenarios/erp2.approval.reminder/test', { channels: ['inbox'] }],
  ['POST', '/channels/inbox/test'],
  ['POST', '/deliveries/none/retry', {}],
];

test('every route needs a signed-in person and the settings item', async ({
  app,
  testApp,
  request,
}) => {
  const { reader, stranger } = await world(app, testApp);
  for (const [method, path, body] of ROUTES) {
    const response = await request(
      `${BASE}${path}`,
      method === 'GET' ? undefined : write(body, method),
    );
    expect(response.status, `${method} ${path}`).toBe(401);
    const refused = await call(stranger, path, body, method);
    expect(refused.status, `${method} ${path}`).toBe(403);
    expect(refused.body.error?.reason).toBe('NOTIFICATION_SETTINGS_FORBIDDEN');
    // Reading only: every GET answers, every change and test is refused.
    const read = await call(reader, path, body, method);
    expect(read.status, `${method} ${path}`).toBe(method === 'GET' ? 200 : 403);
  }
});

test('lists every kind with the channels its notifier really builds', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const list = await call(admin, '/scenarios');
  expect(list.status).toBe(200);
  const byId = new Map(
    (list.body.data as { id: string; channels: any }[]).map((item) => [
      item.id,
      item,
    ]),
  );
  for (const id of [
    'erp2.approval.assigned',
    'erp2.assignment.takenBack',
    'erp2.recordComment.mention',
    'erp2.excel.undoDone',
  ])
    expect(byId.has(id) ? id : `missing ${id}`).toBe(id);
  // "Được duyệt" is Inbox only, and the directory of the plugin now says so too.
  expect(byId.get('erp2.approval.approved')!.channels).toMatchObject({
    inbox: { supported: true, effective: true },
    push: { supported: false, effective: false },
    email: { supported: false, effective: false },
  });
  const directory = app.container
    .resolve(notificationTemplateRegistryToken)
    .get('erp2.approval.approved')!;
  expect(directory.channels.map((channel) => channel.name)).toEqual(['inbox']);
  // Push is built for "có việc duyệt mới" but not configured here.
  expect(byId.get('erp2.approval.assigned')!.channels.push).toMatchObject({
    supported: true,
    enabled: true,
    effective: false,
  });
  const channels = await call(admin, '/channels');
  expect(channels.body.data).toEqual([
    expect.objectContaining({
      channel: 'inbox',
      configured: true,
      provider: 'in-app',
    }),
    expect.objectContaining({
      channel: 'push',
      configured: false,
      devices: { mine: 0, total: 0 },
    }),
    expect.objectContaining({
      channel: 'email',
      configured: false,
      myAddress: expect.any(Boolean),
    }),
  ]);
  expect(JSON.stringify(channels.body)).not.toMatch(/secret|password|host/iu);
});

test('a switch turned off stops that channel in the real notifier; the application switch wins; both come back', async ({
  app,
  testApp,
  database,
}) => {
  const { admin } = await world(app, testApp);
  const settings = app.container.resolve(notificationSettingsToken);
  const notifier = app.container.resolve(approvalServiceToken).notifier;
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const deliver = (suffix: string) =>
    notifier.deliver([
      {
        key: `test:switch:${suffix}:${randomUUID()}`,
        kind: 'reminder',
        userId: admin.user.id,
        variables: { type: 'Phiếu', number: 'P-1', submitter: 'A' },
        path: '/inbox',
      },
    ]);
  try {
    expect(
      (
        await call(
          admin,
          '/scenarios/erp2.approval.reminder/channels/inbox',
          { enabled: false },
          'PUT',
          null,
        )
      ).body.error?.reason,
    ).toBe('OPERATION_KEY_REQUIRED');
    const operation = key();
    const off = await call(
      admin,
      '/scenarios/erp2.approval.reminder/channels/inbox',
      { enabled: false },
      'PUT',
      operation,
    );
    expect(off.status).toBe(200);
    expect(off.body.data.channels.inbox).toMatchObject({
      enabled: false,
      overridden: true,
      effective: false,
    });
    // The same key answers the first result again.
    const again = await call(
      admin,
      '/scenarios/erp2.approval.reminder/channels/inbox',
      { enabled: false },
      'PUT',
      operation,
    );
    expect(again.headers.get('Idempotency-Replayed')).toBe('true');
    expect((await settings.gate('erp2.approval.reminder')).inbox).toBe(false);
    // The notice is accepted (not tried again by the sweep) but nothing is sent.
    expect(await deliver('off')).toHaveLength(1);
    expect(sent).not.toHaveBeenCalled();
    // Another kind still goes.
    expect((await settings.gate('erp2.approval.assigned')).inbox).toBe(true);

    expect(
      (
        await call(admin, '/scenarios/erp2.approval.reminder/channels/inbox', {
          enabled: true,
        })
      ).body.data.channels.inbox.effective,
    ).toBe(true);
    await deliver('on');
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0]![0]).toMatchObject({
      source: { type: 'erp2.approval.reminder' },
      messages: { inbox: { to: admin.user.id } },
    });

    // The application switch turns the Inbox off everywhere, keeping each kind's choice.
    await call(admin, '/scenarios/erp2.approval.consulted/channels/inbox', {
      enabled: false,
    });
    const global = await call(admin, '/channels/inbox', { enabled: false });
    expect(global.body.data).toMatchObject({
      enabled: false,
      // Only the reminder to turn on push is left: its Inbox is required, so no switch stops it.
      scenarios: { effective: 1 },
    });
    expect((await settings.gate('erp2.approval.assigned')).inbox).toBe(false);
    await call(admin, '/channels/inbox', { enabled: true });
    expect((await settings.gate('erp2.approval.assigned')).inbox).toBe(true);
    expect((await settings.gate('erp2.approval.consulted')).inbox).toBe(false);
    await call(admin, '/scenarios/erp2.approval.consulted/channels/inbox', {
      enabled: true,
    });

    expect(
      (
        await call(admin, '/scenarios/erp2.approval.approved/channels/email', {
          enabled: false,
        })
      ).body.error?.reason,
    ).toBe('CHANNEL_NOT_SUPPORTED');
    expect(
      (
        await call(admin, '/scenarios/nothing.here/channels/inbox', {
          enabled: false,
        })
      ).status,
    ).toBe(404);
    if (settings.scenarios().some((spec) => spec.id === 'users.invitation')) {
      const required = await call(
        admin,
        '/scenarios/users.invitation/channels/email',
        { enabled: false },
      );
      expect(required.status).toBe(409);
      expect(required.body.error?.reason).toBe('CHANNEL_REQUIRED');
    }
    // Each change is in the audit trail, in the Thông báo module of System settings.
    const rows = await database
      .connection()
      .query.selectFrom('auditEvents')
      .select(['action', 'module'])
      .where('objectType', '=', 'notification.settings')
      .execute<{ action: string; module: string }>();
    expect(
      rows.filter((row) => row.action === 'notification.scenarioSwitch').length,
    ).toBeGreaterThanOrEqual(4);
    expect(rows.every((row) => row.module === 'notifications')).toBe(true);
  } finally {
    sent.mockRestore();
  }
});

test('rewritten words are checked, then used by the notifier and the preview, and go back to the default', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const notifier = app.container.resolve(approvalServiceToken).notifier;
  const registry = app.container.resolve(notificationTemplateRegistryToken);
  const path = '/scenarios/erp2.approval.returned/content';
  const before = await call(admin, path);
  expect(before.body.data).toMatchObject({
    editable: true,
    customized: false,
    limits: { title: 120, body: 1000 },
  });
  expect(before.body.data.title).toContain('{{number}}');
  const bad = await call(admin, path, {
    title: 'Trả {{numbr}} <b>',
    body: 'Mở {{type',
  });
  expect(bad.status).toBe(400);
  expect(bad.body.error?.reason).toBe('INVALID_CONTENT');
  expect(bad.body.error?.fieldViolations).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ field: 'title', reason: 'UNKNOWN_VARIABLE' }),
      expect.objectContaining({ field: 'title', reason: 'HTML_NOT_ALLOWED' }),
      expect.objectContaining({ field: 'body', reason: 'BROKEN_BRACES' }),
    ]),
  );
  // The unknown names, field by field, for the page to name in its own words.
  expect(bad.body.error?.metadata).toEqual({
    unknownVariables: { title: ['numbr'] },
  });
  expect(
    (
      await call(admin, path, {
        title: '{{number}} {{who}}',
        body: '{{who}} {{when}} {{type}}',
      })
    ).body.error?.metadata?.unknownVariables,
  ).toEqual({ title: ['who'], body: ['who', 'when'] });
  expect(
    (await call(admin, path, { title: 'Xem https://evil.test', body: 'x' }))
      .body.error?.metadata,
  ).toBeUndefined();
  expect(
    (await call(admin, path, { title: 'Xem https://evil.test', body: 'x' }))
      .body.error?.fieldViolations?.[0]?.reason,
  ).toBe('LINK_NOT_ALLOWED');
  // What the system adds names the channels that carry it: the delegation note every channel, the link the email.
  const assigned = await call(
    admin,
    '/scenarios/erp2.approval.assigned/content',
  );
  expect(assigned.body.data.appended).toEqual([
    {
      text: expect.objectContaining({
        key: 'notificationSettings.appended.onBehalfOf',
      }),
      channels: ['inbox', 'push', 'email'],
    },
    {
      text: expect.objectContaining({
        key: 'notificationSettings.appended.emailLink',
      }),
      channels: ['email'],
    },
  ]);
  expect(before.body.data.appended).toEqual([
    {
      text: expect.objectContaining({
        key: 'notificationSettings.appended.emailLink',
      }),
      channels: ['email'],
    },
  ]);

  const saved = await call(admin, path, {
    title: 'Bị trả: {{number}}',
    body: '{{actor}} trả {{type}} {{number}}.',
  });
  expect(saved.status).toBe(200);
  expect(saved.body.data).toMatchObject({
    customized: true,
    title: 'Bị trả: {{number}}',
    preview: { title: 'Bị trả: PDN-2026-00042' },
  });
  expect(saved.body.data.updatedBy?.id).toBe(admin.user.id);
  const t = await notifier.translator();
  expect(t('approval.notices.returned.title', { number: 'X-9' })).toBe(
    'Bị trả: X-9',
  );
  // Another kind keeps its own words.
  expect(
    t('approval.notices.approved.title', { type: 'T', number: 'X-9' }),
  ).not.toBe('Bị trả: X-9');
  const preview = await registry.preview(
    'erp2.approval.returned',
    notifier.locale,
  );
  expect(preview?.content.title).toBe('Bị trả: PDN-2026-00042');
  expect(
    (await call(admin, '/scenarios')).body.data.find(
      (item: { id: string }) => item.id === 'erp2.approval.returned',
    ).content.customized,
  ).toBe(true);

  const reset = await call(admin, path, undefined, 'DELETE');
  expect(reset.body.data).toMatchObject({
    customized: false,
    title: before.body.data.title,
    body: before.body.data.body,
  });
  expect(
    (await notifier.translator())('approval.notices.returned.title', {
      type: 'T',
      number: 'X-9',
    }),
  ).not.toBe('Bị trả: X-9');
  if (
    app.container
      .resolve(notificationSettingsToken)
      .scenarios()
      .some((spec) => spec.id === 'users.invitation')
  )
    expect(
      (await call(admin, '/scenarios/users.invitation/content')).body.error
        ?.reason,
    ).toBe('CONTENT_NOT_EDITABLE');
});

test('a test goes to the caller only, says why a channel was skipped, and is limited', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    const result = await call(
      admin,
      '/scenarios/erp2.approval.assigned/test',
      {
        channels: ['inbox', 'push', 'email'],
        draft: { title: 'Nháp {{number}}', body: 'Thử {{type}}.' },
      },
      'POST',
    );
    expect(result.status).toBe(200);
    expect(result.body.data.notificationId).toEqual(expect.any(String));
    expect(result.body.data.results).toEqual([
      { channel: 'inbox', status: 'queued' },
      { channel: 'push', status: 'skipped', reason: 'NOT_CONFIGURED' },
      { channel: 'email', status: 'skipped', reason: 'NOT_CONFIGURED' },
    ]);
    const input = sent.mock.calls.at(-1)![0];
    expect(input.source).toEqual({
      type: 'notificationTest',
      referenceId: 'erp2.approval.assigned',
    });
    expect(Object.keys(input.messages)).toEqual(['inbox']);
    expect(input.messages.inbox).toMatchObject({
      to: admin.user.id,
      title: expect.stringMatching(/^\[.+\] Nháp PDN-2026-00042$/u),
      // What the system adds stays after the draft words.
      body: expect.stringMatching(/^Thử Phiếu đề nghị\. \(.+ Lê Văn C\)$/u),
      target: {
        type: 'route',
        path: '/settings/notifications/types/erp2.approval.assigned',
      },
    });
    // The body takes no recipient: the caller is the only one.
    expect(
      (
        await call(
          admin,
          '/scenarios/erp2.approval.assigned/test',
          { channels: ['inbox'], to: 'someone' },
          'POST',
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await call(
          admin,
          '/scenarios/erp2.approval.approved/test',
          { channels: ['email'] },
          'POST',
        )
      ).body.data.results,
    ).toEqual([
      { channel: 'email', status: 'skipped', reason: 'NOT_SUPPORTED' },
    ]);
    // The same key is the same test: not sent or counted again.
    const operation = key();
    const first = await call(
      admin,
      '/channels/inbox/test',
      undefined,
      'POST',
      operation,
    );
    const replay = await call(
      admin,
      '/channels/inbox/test',
      undefined,
      'POST',
      operation,
    );
    expect(replay.body.data.notificationId).toBe(
      first.body.data.notificationId,
    );
    let limited: Reply | undefined;
    for (let at = 0; at < 12 && !limited; at++) {
      const reply = await call(
        admin,
        '/channels/inbox/test',
        undefined,
        'POST',
      );
      if (reply.status === 429) limited = reply;
      else expect(reply.status).toBe(200);
    }
    expect(limited?.body.error?.reason).toBe('TEST_RATE_LIMITED');
    expect(limited?.body.error?.metadata?.retryAfterSeconds).toBeGreaterThan(0);
  } finally {
    sent.mockRestore();
  }
});

test('a retry needs a failed delivery', async ({ app, testApp }) => {
  const { admin } = await world(app, testApp);
  const missing = await call(
    admin,
    '/deliveries/no-such-delivery/retry',
    {},
    'POST',
  );
  expect(missing.status).toBe(404);
  expect(missing.body.error?.reason).toBe('DELIVERY_NOT_FOUND');
});
