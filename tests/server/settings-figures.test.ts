// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import { databaseManagerToken } from '@nocobase/db';

import { auditServiceToken } from '../../server/audit/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  addMembers,
  holder,
  json,
  ORG_READ,
  person,
  send,
  tag,
  units,
} from './org-fixture.js';

/**
 * `/api/erp/settingsFigures/*`: the figures M1 to M5 of System settings
 * (storage/ui-workflow/vong-3/cai-dat-5-man-v2). Each route answers 401 without a session, 403 without the permission
 * of its module, and the right numbers on a small world built here.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  scope: 'file',
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const grant = (type: string, id: string, ...actions: string[]) => ({
  resource: { type, id },
  actions,
});
const NOTIFY_READ = grant('settings', 'notification.settings', 'read');
const COMPANY_READ = grant('settings', 'accounting.settings', 'read');
const USER_DISABLE = grant('user', '*', 'disable');
const ROLES_READ = grant('settings', 'authorization.permission-sets', 'read');
const BASE = '/erp/settingsFigures';

const ago = (ms: number) => new Date(Date.now() - ms);
const DAY = 86_400_000;

test('the five routes refuse a stranger and a person without the permission of their module', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const paths = [
    `${BASE}/stuck`,
    `${BASE}/pushCoverage`,
    `${BASE}/companyLog`,
    `${BASE}/lockPreview?userId=nobody`,
    `${BASE}/roleUsage?role=member`,
  ];
  // Holds a permission of another module only: none of the five answers.
  const unrelated = await holder(app, testApp, admin, `Khác ${t}`, [
    grant('settings', 'files', 'read'),
  ]);
  for (const path of paths) {
    expect({ path, status: (await testApp.request(path)).status }).toEqual({
      path,
      status: 401,
    });
    expect({ path, status: (await unrelated.fetch(path)).status }).toEqual({
      path,
      status: 403,
    });
  }
});

test('M1 stuck: work in a queue nobody takes and approvals of a disabled approver, by unit', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const connection = app.container.resolve(databaseManagerToken).connection();
  const t = tag();
  const head = await person(admin, `Trưởng ${t}`);
  const gone = await person(admin, `Nghỉ ${t}`);
  const a = `m1a${t}`;
  const b = `m1b${t}`;
  await units(admin, [
    { id: a, title: `Tổ chăm sóc ${t}` },
    { id: b, title: `Phòng có trưởng ${t}`, headId: head.id },
  ]);
  const now = new Date();
  const item = (unitId: string, status = 'queued') => ({
    id: randomUUID(),
    stepId: `s${t}`,
    stepVersionId: `v${t}`,
    sourceType: 'x',
    sourceId: randomUUID(),
    targetType: 'y',
    status,
    queueKind: 'dispatch',
    holderUnitId: unitId,
    seq: 1,
    arrivedAt: now,
    createdAt: now,
    updatedAt: now,
  });
  await connection.query
    .insertInto('workItems')
    .values([item(a), item(a), item(b), item(a, 'done')])
    .execute();
  expect(
    (await admin.fetch(`/users/${gone.id}/disable`, send(undefined))).status,
  ).toBe(200);
  const doc = `d${t}`;
  await connection.query
    .insertInto('docRegistry')
    .values({
      key: `salesInvoice:${doc}`,
      type: 'salesInvoice',
      recordId: doc,
      unitId: b,
      createdAt: now,
    })
    .execute();
  const task = () => ({
    id: randomUUID(),
    runId: randomUUID(),
    type: 'salesInvoice',
    recordId: doc,
    level: 0,
    pass: 1,
    assigneeId: gone.id,
    kind: 'original',
    status: 'pending',
    createdAt: now,
  });
  // Two tasks on one document count as one document.
  await connection.query
    .insertInto('approvalTasks')
    .values([task(), task()])
    .execute();

  const reader = await holder(app, testApp, admin, `Xem ${t}`, [ORG_READ]);
  const started = performance.now();
  const response = await reader.fetch(`${BASE}/stuck`);
  const ms = performance.now() - started;
  expect(response.status).toBe(200);
  const data = (
    await json<{
      data: {
        documents: number;
        units: number;
        capped: boolean;
        items: {
          unitId: string | null;
          workItems: number;
          approvals: number;
          documents: number;
          reasons: string[];
        }[];
      };
    }>(response)
  ).data;
  const byUnit = new Map(data.items.map((row) => [row.unitId, row]));
  expect(byUnit.get(a)).toMatchObject({
    workItems: 2,
    approvals: 0,
    documents: 2,
    reasons: ['noReceiver', 'noHead'],
  });
  // `b` has a head who dispatches: its queued item is not stuck; the document of the disabled approver is.
  expect(byUnit.get(b)).toMatchObject({
    workItems: 0,
    approvals: 1,
    documents: 1,
    reasons: ['approverDisabled'],
  });
  expect(data.documents).toBeGreaterThanOrEqual(3);
  expect(data.capped).toBe(false);
  console.info(`settingsFigures stuck ${ms.toFixed(0)} ms`);
});

test('M2 pushCoverage counts people with no enabled device across the company', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const reader = await holder(app, testApp, admin, `Thông báo ${t}`, [
    NOTIFY_READ,
  ]);
  const before = (
    await json<{ data: Record<string, number | boolean> }>(
      await reader.fetch(`${BASE}/pushCoverage`),
    )
  ).data;
  expect(before.people).toBeGreaterThanOrEqual(2);
  expect(before.withDevice).toBe(0);
  expect(before.withoutDevice).toBe(before.people);
  if (!app.container.has(webPushServiceToken)) {
    expect(before.configured).toBe(false);
    return;
  }
  const push = app.container.resolve(webPushServiceToken);
  const original = push.subscriptions.enabled.bind(push.subscriptions);
  const ready = Object.getOwnPropertyDescriptor(push.subscriptions, 'ready');
  Object.defineProperty(push.subscriptions, 'ready', {
    value: true,
    configurable: true,
  });
  push.subscriptions.enabled = async () =>
    [{ userId: reader.person.id }, { userId: reader.person.id }] as never;
  try {
    const after = (
      await json<{ data: Record<string, number | boolean> }>(
        await reader.fetch(`${BASE}/pushCoverage`),
      )
    ).data;
    expect(after.configured).toBe(true);
    // Two devices of one person make one person with a device.
    expect(after.withDevice).toBe(1);
    expect(after.withoutDevice).toBe((after.people as number) - 1);
  } finally {
    push.subscriptions.enabled = original;
    if (ready) Object.defineProperty(push.subscriptions, 'ready', ready);
  }
});

test('M3 companyLog lists the company saves newest first and pages by cursor', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const t = tag();
  const audit = app.container.resolve(auditServiceToken);
  for (const [name, taxId] of [
    ['Công ty cũ', '0101'],
    ['Công ty mới', '0202'],
  ])
    await audit.recordStandalone({
      category: 'admin',
      action: 'accounting.companyUpdate',
      objectType: 'accounting.company',
      objectId: 'main',
      objectLabel: name,
      changes: {
        fields: {
          companyName: { before: 'x', after: name },
          taxId: { before: null, after: taxId },
        },
      },
    });
  // A row of another object never shows.
  await audit.recordStandalone({
    category: 'admin',
    action: 'accounting.settingsUpdate',
    objectType: 'accounting.settings',
    objectId: 'main',
  });
  const reader = await holder(app, testApp, admin, `Công ty ${t}`, [
    COMPANY_READ,
  ]);
  const first = await json<{
    data: {
      actionName?: string;
      action: string;
      fields: Record<string, unknown>;
    }[];
    meta: { nextCursor: string | null };
  }>(await reader.fetch(`${BASE}/companyLog?limit=1`));
  expect(first.data).toHaveLength(1);
  expect(first.data[0]).toMatchObject({ action: 'accounting.companyUpdate' });
  expect(first.data[0]!.fields).toHaveProperty('taxId');
  expect(first.meta.nextCursor).toBeTruthy();
  const second = await json<{
    data: { fields: Record<string, { after: unknown }> }[];
  }>(
    await reader.fetch(
      `${BASE}/companyLog?limit=1&cursor=${encodeURIComponent(first.meta.nextCursor!)}`,
    ),
  );
  expect(second.data).toHaveLength(1);
  expect(first.data[0]!.fields.taxId).toMatchObject({ after: '0202' });
  expect(second.data[0]!.fields.taxId).toMatchObject({ after: '0101' });
  expect((await reader.fetch(`${BASE}/companyLog?cursor=garbage`)).status).toBe(
    400,
  );
});

test('M4 lockPreview says where the pending approvals and the assigned work would go', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const connection = app.container.resolve(databaseManagerToken).connection();
  const t = tag();
  const boss = await person(admin, `Sếp ${t}`);
  const staff = await person(admin, `Nhân viên ${t}`);
  const lone = await person(admin, `Lẻ ${t}`);
  const delegate = await person(admin, `Uỷ quyền ${t}`);
  const u = `m4${t}`;
  await units(admin, [{ id: u, title: `Phòng ${t}`, headId: boss.id }]);
  await addMembers(admin, u, [staff.id], { primary: true });
  const now = new Date();
  const task = (assigneeId: string, type: string) => ({
    id: randomUUID(),
    runId: randomUUID(),
    type,
    recordId: randomUUID(),
    level: 0,
    pass: 1,
    assigneeId,
    kind: 'original',
    status: 'pending',
    createdAt: now,
  });
  await connection.query
    .insertInto('approvalTasks')
    .values([
      task(staff.id, 'salesInvoice'),
      task(staff.id, 'salesInvoice'),
      task(staff.id, 'purchaseInvoice'),
      task(lone.id, 'salesInvoice'),
    ])
    .execute();
  await connection.query
    .insertInto('approvalDelegations')
    .values({
      id: randomUUID(),
      fromUserId: staff.id,
      toUserId: delegate.id,
      startsAt: ago(DAY),
      endsAt: new Date(Date.now() + DAY),
      types: JSON.stringify(['purchaseInvoice']),
      moveExisting: false,
      createdById: staff.id,
      createdAt: ago(DAY),
    })
    .execute();
  await connection.query
    .insertInto('workItems')
    .values({
      id: randomUUID(),
      stepId: `s${t}`,
      stepVersionId: `v${t}`,
      sourceType: 'x',
      sourceId: randomUUID(),
      targetType: 'y',
      status: 'assigned',
      holderUnitId: u,
      assigneeId: staff.id,
      seq: 1,
      arrivedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .execute();

  const locker = await holder(app, testApp, admin, `Khoá ${t}`, [USER_DISABLE]);
  expect(
    (await locker.fetch(`${BASE}/lockPreview?userId=nope${t}`)).status,
  ).toBe(404);
  expect((await locker.fetch(`${BASE}/lockPreview`)).status).toBe(400);
  const started = performance.now();
  const response = await locker.fetch(`${BASE}/lockPreview?userId=${staff.id}`);
  const ms = performance.now() - started;
  expect(response.status).toBe(200);
  const preview = (
    await json<{
      data: {
        approvals: {
          total: number;
          destinations: {
            kind: string;
            user: { id: string } | null;
            count: number;
          }[];
          samples: unknown[];
        };
        work: { assigned: number; units: { unitId: string; count: number }[] };
      };
    }>(response)
  ).data;
  expect(preview.approvals.total).toBe(3);
  expect(preview.approvals.destinations).toEqual([
    expect.objectContaining({
      kind: 'head',
      count: 2,
      user: expect.objectContaining({ id: boss.id }),
    }),
    expect.objectContaining({
      kind: 'delegate',
      count: 1,
      user: expect.objectContaining({ id: delegate.id }),
    }),
  ]);
  expect(preview.approvals.samples).toHaveLength(3);
  expect(preview.work).toMatchObject({
    assigned: 1,
    units: [{ unitId: u, count: 1 }],
  });
  // Someone in no unit and with no delegation: nobody gets the task.
  const loner = (
    await json<{ data: typeof preview }>(
      await locker.fetch(`${BASE}/lockPreview?userId=${lone.id}`),
    )
  ).data;
  expect(loner.approvals.destinations).toEqual([
    expect.objectContaining({ kind: 'none', user: null, count: 1 }),
  ]);
  // Nothing was locked.
  const still = await connection.query
    .selectFrom('approvalTasks')
    .select((eb) => [eb.fn.countAll().as('n')])
    .where('assigneeId', '=', staff.id)
    .where('status', '=', 'pending')
    .executeTakeFirst<{ n: unknown }>();
  expect(Number(still?.n)).toBe(3);
  console.info(`settingsFigures lockPreview ${ms.toFixed(0)} ms`);
});

test('M5 roleUsage counts what the holders did inside the window, grouped by module and action', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const connection = app.container.resolve(databaseManagerToken).connection();
  const authz = app.container.resolve(authorizationToken) as unknown as {
    permissionSets: {
      create(input: unknown): Promise<unknown>;
      assign(input: unknown): Promise<unknown>;
    };
  };
  const audit = app.container.resolve(auditServiceToken);
  const t = tag();
  const key = `u${t}`;
  await authz.permissionSets.create({
    key,
    grants: [
      {
        resource: { type: 'settings', id: 'files' },
        actions: [{ action: 'read' }],
      },
    ],
  });
  const worker = await person(admin, `Làm ${t}`);
  const other = await person(admin, `Khác ${t}`);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: worker.id },
  });
  const act = (id: string, action: string, name: string) =>
    audit.recordStandalone({
      category: 'data',
      action,
      objectType: 'x',
      objectId: `o${t}`,
      actor: { type: 'user', id, name },
    });
  for (let i = 0; i < 3; i += 1)
    await act(worker.id, 'record.update', worker.name);
  await act(worker.id, 'record.create', worker.name);
  // The person outside the role does not count.
  await act(other.id, 'record.update', other.name);
  const old = await act(worker.id, 'record.delete', worker.name);
  await connection.query
    .updateTable('auditEvents')
    .set({ occurredAt: ago(40 * DAY) })
    .where('id', '=', old)
    .execute();
  // Every row so far has no module (`x` is not a registered type): give the module the trail would.
  await connection.query
    .updateTable('auditEvents')
    .set({ module: `doc.t${t}` })
    .where('objectId', '=', `o${t}`)
    .execute();

  const reader = await holder(app, testApp, admin, `Vai ${t}`, [ROLES_READ]);
  expect((await reader.fetch(`${BASE}/roleUsage?role=nope${t}`)).status).toBe(
    404,
  );
  expect((await reader.fetch(`${BASE}/roleUsage`)).status).toBe(400);
  expect(
    (await reader.fetch(`${BASE}/roleUsage?role=${key}&days=0`)).status,
  ).toBe(400);
  const started = performance.now();
  const response = await reader.fetch(`${BASE}/roleUsage?role=${key}`);
  const ms = performance.now() - started;
  expect(response.status).toBe(200);
  const usage = (
    await json<{
      data: {
        days: number;
        holders: number;
        rows: {
          module: string;
          action: string;
          count: number;
          people: number;
        }[];
        truncated: boolean;
      };
    }>(response)
  ).data;
  expect(usage.days).toBe(30);
  expect(usage.holders).toBe(1);
  const mine = usage.rows.filter((row) => row.module === `doc.t${t}`);
  expect(mine).toEqual([
    expect.objectContaining({ action: 'record.update', count: 3, people: 1 }),
    expect.objectContaining({ action: 'record.create', count: 1, people: 1 }),
  ]);
  // A longer window reaches the old row.
  const wide = (
    await json<{ data: typeof usage }>(
      await reader.fetch(`${BASE}/roleUsage?role=${key}&days=60`),
    )
  ).data;
  expect(
    wide.rows.some(
      (row) => row.module === `doc.t${t}` && row.action === 'record.delete',
    ),
  ).toBe(true);
  console.info(`settingsFigures roleUsage ${ms.toFixed(0)} ms`);
});
