// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
} from './accounting-fx-world.js';

/**
 * TS0: a maintenance task given to a person (Assign To, `server/accounting/maintenance-rules.ts`) puts a ToDo on "Việc của tôi" and a
 * notice in that person's Inbox, with Kế toán off (the notice goes through the todo outbox, `.agents/rules/assign-to.md`).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: { disabled: ['accounting'], accountingRegime: 'TT133' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const mark = randomUUID().slice(0, 6);
const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test('a maintenance task given to a person reaches their Inbox with Kế toán off', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `tho${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const made = await admin.fetch(
    '/users',
    send({
      name: 'Thợ bảo trì',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  expect(made.status).toBe(201);
  const helper = ((await made.json()) as { data: { id: string } }).data.id;
  // Who may view the maintenance may be given a task on it.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: `maintenance-reader-${mark}`,
    grants: [
      {
        resource: { type: 'composite', id: 'doc.assetMaintenance' },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          },
        ],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: `maintenance-reader-${mark}`,
    subject: { type: 'user', id: helper },
  });

  const category = await create(admin, 'assetCategory', {
    name: `Máy ${mark}`,
  });
  const uom = await create(admin, 'uom', { name: `Chiếc ${mark}` });
  const group = await create(admin, 'itemGroup', { name: `TB ${mark}` });
  const item = await create(admin, 'item', {
    name: `Máy tiện ${mark}`,
    uom,
    itemGroup: group,
    itemType: 'service',
    isFixedAsset: true,
    assetCategory: category,
  });
  const hall = await create(admin, 'location', { name: `Xưởng ${mark}` });
  const card = await create(admin, 'asset', {
    itemCode: item,
    assetName: `Máy tiện ${mark}`,
    location: hall,
    purchaseDate: day(-30),
    availableForUseDate: day(-20),
  });
  expect((await step(admin, 'asset', card, 'submit')).status).toBe(200);
  const team = await create(
    admin,
    'maintenanceTeam',
    { name: `Đội ${mark}`, maintenanceManager: helper },
    {
      lines: {
        members: [
          {
            values: {
              teamMember: helper,
              maintenanceRole: 'Manufacturing User',
            },
          },
        ],
      },
    },
  );
  const maintenance = await call(
    admin,
    '/documents/assetMaintenance/records',
    send({
      values: { asset: card, maintenanceTeam: team },
      lines: {
        tasks: [
          {
            values: {
              maintenanceTask: 'Tra dầu trục',
              maintenanceType: 'preventiveMaintenance',
              startDate: day(-40),
              periodicity: 'monthly',
              assignTo: helper,
            },
          },
        ],
      },
    }),
  );
  expect([maintenance.status, maintenance.body.error]).toEqual([
    201,
    undefined,
  ]);

  // The ToDo is on the list of the person at once.
  const connection = connectionOf(app);
  const todos = await connection.query
    .selectFrom('todos')
    .select(['allocatedTo', 'description'])
    .where('allocatedTo', '=', helper)
    .execute<{ allocatedTo: string; description: string }>();
  expect(todos.map((todo) => todo.description)).toContain('Tra dầu trục');

  await app.container.resolve(noticeOutboxToken).idle();
  // The notice reaches the Inbox of the person (the outbox is drained by a job, so it is looked for a while).
  let notices: { title: string | null; body: string }[] = [];
  for (let tries = 0; tries < 300 && !notices.length; tries += 1) {
    notices = await connection.query
      .selectFrom('notificationInAppItems')
      .select(['title', 'body'])
      .where('userId', '=', helper)
      .execute<{ title: string | null; body: string }>();
    if (!notices.length) await new Promise((r) => setTimeout(r, 200));
  }
  expect(notices.length).toBeGreaterThan(0);
  expect(JSON.stringify(notices)).toContain('Tra dầu trục');
});
