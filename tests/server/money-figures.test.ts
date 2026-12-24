// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  create,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  buildWorld,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';
import { customerOf } from './sales-invoice-cases.js';

/**
 * A person who sees the documents but not their price is told no money outside them either: the home figures and rows,
 * what the Inbox says was handled, and the approval runs (owner's permission round 2, 23/12/2026). Who is being asked to
 * approve a document reads its amount until they have answered.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

async function person(
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  actions: readonly string[],
) {
  const who = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `fig${randomUUID().slice(0, 8)}`;
  await authz.permissionSets.create({
    key,
    grants: [
      ...['salesOrder', 'salesInvoice', 'customer', 'item'].map((type) => ({
        resource: { type: 'composite', id: registry.get(type)!.compositeId },
        actions: (type === 'customer' || type === 'item'
          ? ['view']
          : actions
        ).map((action) => ({
          action,
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        })),
      })),
      {
        resource: { type: 'settings', id: 'process' },
        actions: [{ action: 'read' }],
      },
    ],
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: who.userId },
  });
  return who;
}

/** 5 at 100 000: any of these digits in an answer is the money of the order. */
const MONEY = /500000|100000/;

test('no price right: no money on the homes, in the handled list or on an approval run', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const blind = await person(app, testApp, w, ['view']);
  const priced = await person(app, testApp, w, ['view', 'group.price.view']);

  const flowPath = '/approvals/types/salesOrder/flow';
  const current = await call(w.admin, flowPath);
  const saved = await call(w.admin, flowPath, send({
      expectedVersion: (current.body.data as unknown as { version: number })
        .version,
      definition: {
        schema: 2,
        nodes: [
          { id: 'start', kind: 'start', next: 's1' },
          {
            id: 's1',
            kind: 'step',
            next: 'end',
            title: 'Duyệt',
            who: [{ kind: 'user', userIds: [blind.userId] }],
          },
          { id: 'end', kind: 'end' },
        ],
      },
    }, 'PUT'));
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });

  const customer = await customerOf(w);
  const item = await create(w.admin, 'item', {
    name: `Hàng ${randomUUID().slice(0, 8)}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
  });
  const order = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 5,
              rate: 100_000,
              warehouse: w.warehouse,
              deliveryDate: today,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  const submitted = await step(w.admin, 'salesOrder', order, 'submit');
  expect(submitted.status).toBe(200);

  const read = async (who: typeof blind, path: string) => {
    expect((await anonymous(testApp, path)).status).toBe(401);
    const reply = await call(who, path);
    expect({ path, status: reply.status, error: reply.body.error }).toEqual({
      path,
      status: 200,
      error: undefined,
    });
    return reply.body.data as unknown;
  };
  const tasks = async (who: typeof blind, view: string) =>
    (
      (await read(who, `/approvals/tasks?view=${view}&limit=100`)) as {
        items: (Row & { taskId: string; runId: string; amount: unknown })[];
      }
    ).items;

  // Asked to approve: the amount of this one document is told.
  const [task] = await tasks(blind, 'pending');
  expect(Number(task!.amount)).toBe(500_000);
  const approved = await call(
    blind,
    `/approvals/tasks/${task!.taskId}/approve`,
    send({}),
  );
  expect(approved.status).toBe(200);

  const handled = await tasks(blind, 'handled');
  expect(handled).toHaveLength(1);
  expect(handled[0]!.amount).toBeNull();

  const runs = (await read(blind, '/process/runs?view=finished')) as {
    items: { id: string }[];
  };
  expect(runs.items).toHaveLength(1);
  expect(JSON.stringify(runs)).not.toMatch(MONEY);
  const runPath = `/process/runs/${runs.items[0]!.id}`;
  expect((await read(blind, runPath)) as Row).toMatchObject({ amount: null });
  expect(
    Number(
      ((await read(priced, runPath)) as { amount: { value: unknown } }).amount
        .value,
    ),
  ).toBe(500_000);

  for (const path of [
    '/sales/home',
    '/sales/home/board',
    '/accounting/homeSummary?detail=true',
  ])
    expect(JSON.stringify(await read(blind, path)), path).not.toMatch(MONEY);
  // The same figures do carry money for who reads the price: the checks above are not empty.
  expect(JSON.stringify(await read(priced, '/sales/home'))).toMatch(MONEY);
  expect(JSON.stringify(await read(priced, '/sales/home/board'))).toMatch(
    MONEY,
  );
});
