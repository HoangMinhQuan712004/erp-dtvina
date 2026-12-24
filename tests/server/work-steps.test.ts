// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { signIn } from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { DOCUMENT_TYPE_ROUTES } from '../../client/lib/document-links.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { clientWord } from '../../server/shared/client-words.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  today,
  type World,
} from './purchasing-cases.js';
import { guardSettingsReads } from './settings-read-guard.js';

/**
 * The work each document hands to the next department (assignment.md, "Bước việc của các loại chứng từ"), on the real
 * modules: every step of the table, partial then complete, cancel and reopen, and the road of a document before and
 * after it is sent.
 */
vi.setConfig({ testTimeout: 600_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const PASSWORD = 'Member-test-123!';
const STEPS = [
  'salesOrder.deliver',
  'salesOrder.produce',
  'deliveryNote.invoice',
  'materialRequest.buy',
  'materialRequest.supply',
  'purchaseOrder.receive',
  'purchaseReceipt.invoice',
  'workOrder.issue',
  'workOrder.produced',
];

interface Item {
  stepId: string;
  status: string;
  downstreamId: string | null;
}

async function itemsOf(app: Application, sourceId: string): Promise<Item[]> {
  return (await connectionOf(app)
    .query.selectFrom('workItems')
    .select(['stepId', 'status', 'downstreamId'])
    .where('sourceId', '=', sourceId)
    .execute()) as unknown as Item[];
}

const statusOf = async (app: Application, id: string, stepId: string) =>
  (await itemsOf(app, id)).find((item) => item.stepId === stepId)?.status;

interface Setup {
  readonly w: World;
  readonly me: string;
  readonly boss: string;
  readonly item: string;
  readonly customer: string;
}
let built: Promise<Setup> | undefined;

function setup(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<Setup> {
  built ??= (async () => {
    const w = await buildWorld(app, testApp, 'vn_tt99_2025');
    const user = async (name: string) => {
      const username = `${name}${randomUUID().slice(0, 6)}`;
      const made = await call(
        w.admin,
        '/users',
        send({
          name: `Người ${name}`,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(made.status).toBe(201);
      return made.body.data!.id;
    };
    const boss = await user('boss');
    const me = (await connectionOf(app)
      .query.selectFrom('user')
      .select(['id'])
      .where('id', '<>', boss)
      .executeTakeFirstOrThrow<Row>()) as { id: string };
    // One unit takes every step, headed by the administrator, so they create from its queue.
    expect(
      (
        await w.admin.fetch(
          '/org/units',
          send({ id: 'khoa', title: 'Khoa', headId: me.id }),
        )
      ).status,
    ).toBe(201);
    for (const id of STEPS) {
      const saved = await call(
        w.admin,
        `/work/steps/${id}`,
        send(
          {
            enabled: true,
            targetRule: 'fixed',
            targetUnitId: 'khoa',
            dispatchDueHours: 2,
            workDueHours: 4,
            expectedVersion: 0,
          },
          'PUT',
        ),
      );
      expect({ id, status: saved.status }).toEqual({ id, status: 200 });
    }
    // Work is made only for a module a role receives; nobody holds this one, so the administrators share it out.
    for (const docType of [
      'deliveryNote',
      'workOrder',
      'salesInvoice',
      'purchaseOrder',
      'stockEntry',
      'purchaseReceipt',
      'purchaseInvoice',
      'manufactureTransfer',
      'manufactureEntry',
    ])
      await connectionOf(app)
        .query.insertInto('workReceivers')
        .values({
          docType,
          roleKey: 'xuong',
          mode: 'dispatch',
          assigneeId: null,
          version: 1,
          updatedById: 'test',
          updatedAt: new Date(),
        })
        .execute();
    const item = await create(w.admin, 'item', {
      name: `Hàng ${randomUUID().slice(0, 8)}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      isStockItem: true,
    });
    const customer = await create(w.admin, 'customer', {
      name: `Khách ${randomUUID().slice(0, 6)}`,
    });
    return { w, me: me.id, boss, item, customer };
  })();
  return built;
}

const cancel = async (w: World, type: string, id: string) => {
  const done = await call(
    w.admin,
    `/documents/${type}/records/${id}/transitions/cancel`,
    send({ reason: 'sai' }),
  );
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

async function lineOf(app: Application, table: string, id: string) {
  const row = await connectionOf(app)
    .query.selectFrom(table)
    .select(['id'])
    .where('documentId', '=', id)
    .executeTakeFirstOrThrow<Row>();
  return String(row.id);
}

test('buying: receive in two parts, invoice each receipt, cancel reopens', async ({
  app,
  testApp,
}) => {
  const { w, item } = await setup(app, testApp);
  const order = await makeOrder(w, [{ itemCode: item, qty: 10, rate: 80_000 }]);
  await approve(w, 'purchaseOrder', order);
  expect(await statusOf(app, order, 'purchaseOrder.receive')).toBe('queued');

  const first = await makeReceipt(app, w, order, [{ itemCode: item, qty: 4 }]);
  // A draft keeps the work open and is what the screen opens again.
  expect((await itemsOf(app, order))[0]).toMatchObject({
    status: 'assigned',
    downstreamId: first,
  });
  const list = await call(w.admin, '/work/items');
  const row = (
    list.body.data as unknown as {
      items: {
        source: { id: string };
        summary: { left: number; done: number; drafts: { id: string }[] };
      }[];
    }
  ).items.find((entry) => entry.source.id === order)!;
  expect(row.summary).toMatchObject({
    left: 10,
    done: 0,
    uom: expect.stringContaining('Cái'),
    // The "Hạn" column takes the order's own date, a whole day.
    due: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/u),
  });
  expect(row.summary.drafts.map((draft) => draft.id)).toEqual([first]);

  await approve(w, 'purchaseReceipt', first);
  expect(await statusOf(app, order, 'purchaseOrder.receive')).toBe('assigned');
  expect(await statusOf(app, first, 'purchaseReceipt.invoice')).toBe('queued');

  const second = await makeReceipt(app, w, order, [{ itemCode: item, qty: 6 }]);
  await approve(w, 'purchaseReceipt', second);
  expect(await statusOf(app, order, 'purchaseOrder.receive')).toBe('done');

  await cancel(w, 'purchaseReceipt', second);
  expect(await statusOf(app, order, 'purchaseOrder.receive')).toBe('assigned');
  expect(await statusOf(app, second, 'purchaseReceipt.invoice')).toBe(
    'cancelled',
  );

  const invoice = await create(
    w.admin,
    'purchaseInvoice',
    { supplier: w.supplier, postingDate: today, dueDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 4,
              rate: 80_000,
              purchaseReceipt: first,
              purchaseReceiptItem: await lineOf(
                app,
                'purchaseReceiptItems',
                first,
              ),
            },
          },
        ],
      },
    },
  );
  await approve(w, 'purchaseInvoice', invoice);
  expect(await statusOf(app, first, 'purchaseReceipt.invoice')).toBe('done');

  // "Chứng từ liên quan" names the invoice beside the chain, on both sides.
  const related = await call(
    w.admin,
    `/documents/purchaseReceipt/records/${first}/page`,
  );
  expect(JSON.stringify(related.body.data)).toContain(invoice);
  await cancel(w, 'purchaseInvoice', invoice);
  expect(await statusOf(app, first, 'purchaseReceipt.invoice')).toBe(
    'assigned',
  );
});

test('selling: deliver twice, two approved at once finish it once, invoice, cancel, close and reopen', async ({
  app,
  testApp,
}) => {
  const reads = guardSettingsReads(connectionOf(app));
  const { w, item, customer } = await setup(app, testApp);
  const bought = await makeOrder(w, [
    { itemCode: item, qty: 30, rate: 80_000 },
  ]);
  await approve(w, 'purchaseOrder', bought);
  await approve(
    w,
    'purchaseReceipt',
    await makeReceipt(app, w, bought, [{ itemCode: item, qty: 30 }]),
  );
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
              qty: 10,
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
  await approve(w, 'salesOrder', order);
  expect(await statusOf(app, order, 'salesOrder.deliver')).toBe('queued');
  // Handing the work on writes its notice inside the transaction: it must not read the notification settings there.
  expect(reads.transactions).toBeGreaterThan(0);
  expect(reads.inside).toEqual([]);
  const line = await lineOf(app, 'salesOrderItems', order);
  const note = async (qty: number) => {
    const made = await call(
      w.admin,
      '/documents/deliveryNote/records',
      send({
        values: { customer, postingDate: today },
        sources: [{ type: 'salesOrder', id: order }],
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty,
                rate: 100_000,
                warehouse: w.warehouse,
              },
              source: { type: 'salesOrder', id: order, lineId: line },
            },
          ],
          taxes: [],
        },
      }),
    );
    expect({ status: made.status, error: made.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    return made.body.data!.id;
  };
  const a = await note(4);
  const b = await note(6);
  await Promise.all([
    approve(w, 'deliveryNote', a),
    approve(w, 'deliveryNote', b),
  ]);
  expect(await statusOf(app, order, 'salesOrder.deliver')).toBe('done');
  expect(await statusOf(app, a, 'deliveryNote.invoice')).toBe('queued');

  await cancel(w, 'deliveryNote', b);
  expect(await statusOf(app, order, 'salesOrder.deliver')).toBe('assigned');

  const noteLine = await lineOf(app, 'deliveryNoteItems', a);
  const invoice = await create(
    w.admin,
    'salesInvoice',
    { customer, postingDate: today, dueDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 4,
              rate: 100_000,
              deliveryNote: a,
              dnDetail: noteLine,
              salesOrder: order,
              soDetail: line,
            },
          },
        ],
        taxes: [],
      },
    },
  );
  await approve(w, 'salesInvoice', invoice);
  expect(await statusOf(app, a, 'deliveryNote.invoice')).toBe('done');

  const close = await call(
    w.admin,
    `/documents/salesOrder/records/${order}/transitions/close`,
    send({ reason: 'đủ' }),
  );
  expect(close.status).toBe(200);
  expect(await statusOf(app, order, 'salesOrder.deliver')).toBe('cancelled');
  const reopen = await step(w.admin, 'salesOrder', order, 'resume');
  expect(reopen.status).toBe(200);
  expect(await statusOf(app, order, 'salesOrder.deliver')).toBe('assigned');
  expect((await rowOf(app, 'salesOrders', order)).status).toBeDefined();
});

test('material requests: buy goes to Mua hàng, issue goes to Kho', async ({
  app,
  testApp,
}) => {
  const { w, item } = await setup(app, testApp);
  const request = async (purpose: 'purchase' | 'issue') => {
    const id = await create(
      w.admin,
      'materialRequest',
      { purpose, transactionDate: today, scheduleDate: today },
      {
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 5,
                warehouse: w.warehouse,
                scheduleDate: today,
              },
            },
          ],
        },
      },
    );
    await approve(w, 'materialRequest', id);
    return id;
  };
  const buying = await request('purchase');
  expect((await itemsOf(app, buying)).map((row) => row.stepId)).toEqual([
    'materialRequest.buy',
  ]);
  const order = await create(
    w.admin,
    'purchaseOrder',
    { supplier: w.supplier, transactionDate: today, scheduleDate: today },
    {
      sources: [{ type: 'materialRequest', id: buying }],
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 5,
              rate: 1000,
              warehouse: w.warehouse,
              materialRequest: buying,
              materialRequestItem: await lineOf(
                app,
                'materialRequestItems',
                buying,
              ),
            },
          },
        ],
      },
    },
  );
  await approve(w, 'purchaseOrder', order);
  expect(await statusOf(app, buying, 'materialRequest.buy')).toBe('done');

  const issuing = await request('issue');
  expect((await itemsOf(app, issuing)).map((row) => row.stepId)).toEqual([
    'materialRequest.supply',
  ]);
});

test('the road before sending matches what sending does, and hides money from who may not see it', async ({
  app,
  testApp,
}) => {
  const { w, me, boss, item, customer } = await setup(app, testApp);
  const flow = await call(w.admin, '/approvals/types/salesOrder/flow');
  const saved = await call(
    w.admin,
    '/approvals/types/salesOrder/flow',
    send(
      {
        expectedVersion: (flow.body.data as unknown as { version: number })
          .version,
        definition: {
          schema: 2,
          nodes: [
            { id: 'start', kind: 'start', next: 'c' },
            {
              id: 'c',
              kind: 'condition',
              join: 'j',
              rule: {
                kind: 'ranges',
                field: 'grandTotal',
                bounds: [1_000_000],
                empty: 'small',
              },
              branches: [
                { key: 'small', active: true, next: 'j' },
                { key: 'big', active: true, next: 's1' },
              ],
            },
            {
              id: 's1',
              kind: 'step',
              next: 'j',
              title: 'Giám đốc',
              who: [{ kind: 'user', userIds: [boss] }],
              returnTo: 'submitter',
              resubmit: 'restart',
            },
            { id: 'j', kind: 'join', of: 'c', next: 'end' },
            { id: 'end', kind: 'end' },
          ],
        },
      },
      'PUT',
    ),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  interface Road {
    approval: {
      steps: { node: string; status: string; groups: unknown[] }[];
      route: { values?: Record<string, unknown> };
    };
    blocked: boolean;
    fields: string[];
    downstream: { stepId: string }[];
  }
  const order = (qty: number) =>
    create(
      w.admin,
      'salesOrder',
      { customer, transactionDate: today, deliveryDate: today },
      {
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty,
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
  // Below, exactly at, and above the bound.
  for (const [qty, expected] of [
    [9, []],
    [10, ['s1']],
    [11, ['s1']],
  ] as const) {
    const id = await order(qty);
    const before = await call(
      w.admin,
      '/work/route/preview',
      send({ type: 'salesOrder', id }),
    );
    expect(before.status).toBe(200);
    const road = before.body.data as unknown as Road;
    expect(road.approval.steps.map((s) => s.node)).toEqual(expected);
    expect(road.fields).toContain('grandTotal');
    expect(road.downstream.map((s) => s.stepId)).toContain(
      'salesOrder.deliver',
    );
    const sent = await step(w.admin, 'salesOrder', id, 'submit');
    expect(sent.status).toBe(200);
    const after = await call(w.admin, `/work/route/salesOrder/${id}`);
    expect(after.status).toBe(200);
    const view = after.body.data as unknown as {
      rounds: { levels: { node: string }[] }[];
    };
    expect(view.rounds[0]?.levels.map((l) => l.node) ?? []).toEqual(expected);
  }
  // Typed values before the first save.
  const typed = await call(
    w.admin,
    '/work/route/preview',
    send({ type: 'salesOrder', values: { grandTotal: 2_000_000 } }),
  );
  expect(
    (typed.body.data as unknown as Road).approval.steps.map((s) => s.node),
  ).toEqual(['s1']);

  // Somebody who may make orders but not see the price.
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'noprice',
    grants: [
      {
        resource: { type: 'composite', id: 'doc.salesOrder' },
        actions: ['view', 'create', 'submit'].map((action) => ({
          action,
          policy: { type: 'composite', scopes: {} },
        })),
      },
    ] as never,
  });
  const username = `np${randomUUID().slice(0, 6)}`;
  const made = await call(
    w.admin,
    '/users',
    send({
      name: 'Không giá',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  await authz.permissionSets.assign({
    permissionSet: 'noprice',
    subject: { type: 'user', id: made.body.data!.id },
  });
  const other: Session = await signIn(testApp, {
    username,
    password: PASSWORD,
  });
  const mine = await call(
    other,
    '/work/route/preview',
    send({ type: 'salesOrder', values: { grandTotal: 2_000_000 } }),
  );
  expect(mine.status).toBe(200);
  expect(JSON.stringify(mine.body.data)).not.toContain('2000000');
  expect(JSON.stringify(mine.body.data)).not.toContain('1000000');
  const refused = await call(
    other,
    '/work/route/preview',
    send({ type: 'purchaseOrder' }),
  );
  expect(refused.status).toBe(403);

  // Sent back with marks, sent again: the change and the note are read back.
  const id = await order(20);
  expect((await step(w.admin, 'salesOrder', id, 'submit')).status).toBe(200);
  const bossName = await connectionOf(app)
    .query.selectFrom('user')
    .select(['username'])
    .where('id', '=', boss)
    .executeTakeFirstOrThrow<Row>();
  const chief = await signIn(testApp, {
    username: String(bossName.username),
    password: PASSWORD,
  });
  const task = await connectionOf(app)
    .query.selectFrom('approvalTasks')
    .select(['id'])
    .where('assigneeId', '=', boss)
    .where('status', '=', 'pending')
    // The newest: orders sent above are still waiting.
    .orderBy('createdAt', 'desc')
    .executeTakeFirstOrThrow<Row>();
  const badge = await call(chief, '/work/badge');
  expect(
    (badge.body.data as unknown as { approvals: number }).approvals,
  ).toBeGreaterThan(0);
  const line = await lineOf(app, 'salesOrderItems', id);
  const back = await call(
    chief,
    `/approvals/tasks/${String(task.id)}/reject`,
    send({ reason: 'sửa giá dòng 1', lineIds: [line] }),
  );
  expect({ status: back.status, error: back.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const again = await call(
    chief,
    `/approvals/tasks/${String(task.id)}/approve`,
    send({}),
  );
  expect(again.status).toBe(409);
  expect(JSON.stringify(again.body.error)).toContain('Người boss');
  const changed = await call(
    w.admin,
    `/documents/salesOrder/records/${id}`,
    send(
      {
        values: {},
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 20,
                rate: 90_000,
                warehouse: w.warehouse,
                deliveryDate: today,
              },
            },
          ],
          taxes: [],
        },
      },
      'PATCH',
    ),
  );
  expect({ status: changed.status, error: changed.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const resent = await call(
    w.admin,
    `/documents/salesOrder/records/${id}/transitions/submit`,
    send({ reason: 'đã bớt giá' }),
  );
  expect(resent.status).toBe(200);
  const view = (await call(w.admin, `/work/route/salesOrder/${id}`)).body
    .data as unknown as {
    rounds: {
      message: string | null;
      returned: { lineIds: string[] } | null;
      changes: {
        fields: { field: string }[];
        lines: { lineId: string; kind: string; fields: { field: string }[] }[];
      } | null;
    }[];
  };
  expect(view.rounds).toHaveLength(2);
  expect(view.rounds[1]!.returned).toMatchObject({ lineIds: [line] });
  expect(view.rounds[0]!.message).toBe('đã bớt giá');
  expect(view.rounds[0]!.changes!.lines[0]).toMatchObject({
    previousLineId: line,
    kind: 'changed',
  });
  expect(view.rounds[0]!.changes!.fields.map((f) => f.field)).toContain(
    'grandTotal',
  );
  expect(me).toBeDefined();
});

test('every document type has a page to open and a Vietnamese name', async ({
  app,
  testApp,
}) => {
  await setup(app, testApp);
  const types = app.container
    .resolve(documentRegistryToken)
    .list()
    .filter((type) => type.kind === 'document' && !/^[A-Z]$/u.test(type.key));
  const routes = new Map(
    DOCUMENT_TYPE_ROUTES.map((entry) => [entry.type, entry]),
  );
  const noPage = types
    .filter(
      (type) =>
        // Stock closing is a card of the period closing page: no page of its own.
        type.key !== 'stockPeriodClosing' && !routes.get(type.key)?.record,
    )
    .map((type) => type.key);
  const noName: string[] = [];
  for (const type of types)
    if (!(await clientWord('vi-VN', type.title))) noName.push(type.key);
  expect({ noPage, noName }).toEqual({ noPage: [], noName: [] });
});

test('side by side steps, a step nobody can decide, a step skipped, and no flow at all', async ({
  app,
  testApp,
}) => {
  const { w, boss, item, customer } = await setup(app, testApp);
  expect(
    (
      await w.admin.fetch(
        '/org/units',
        send({ id: 'trong', title: 'Phòng trống' }),
      )
    ).status,
  ).toBeLessThan(300);
  const step_ = (
    id: string,
    next: string,
    who: unknown,
    whenEmpty: 'skip' | 'error',
  ) => ({
    id,
    kind: 'step',
    next,
    title: id,
    who: [who],
    whenEmpty,
    returnTo: 'submitter',
    resubmit: 'restart',
  });
  const save = async (nodes: unknown[]) => {
    const flow = await call(w.admin, '/approvals/types/salesOrder/flow');
    const saved = await call(
      w.admin,
      '/approvals/types/salesOrder/flow',
      send(
        {
          expectedVersion: (flow.body.data as unknown as { version: number })
            .version,
          definition: { schema: 2, nodes },
        },
        'PUT',
      ),
    );
    expect({ status: saved.status, error: saved.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  };
  const preview = async () => {
    const response = await call(
      w.admin,
      '/work/route/preview',
      send({
        type: 'salesOrder',
        values: { customer, transactionDate: today, grandTotal: 100_000 },
      }),
    );
    expect(response.status).toBe(200);
    return response.body.data as unknown as {
      blocked: boolean;
      approval: {
        steps: {
          node: string;
          status: string;
          after: number[];
          error: { code: string; unit: { id: string } | null } | null;
        }[];
      } | null;
    };
  };

  await save([
    { id: 'start', kind: 'start', next: 'p' },
    {
      id: 'p',
      kind: 'parallel',
      join: 'pj',
      whenAllEmpty: 'error',
      branches: [
        { key: 'a', active: true, next: 'sa' },
        { key: 'b', active: true, next: 'sb' },
      ],
    },
    step_('sa', 'pj', { kind: 'user', userIds: [boss] }, 'error'),
    step_('sb', 'pj', { kind: 'unitHead', unitId: 'trong' }, 'skip'),
    { id: 'pj', kind: 'join', of: 'p', next: 'se' },
    step_('se', 'end', { kind: 'unitHead', unitId: 'trong' }, 'error'),
    { id: 'end', kind: 'end' },
  ]);
  const road = await preview();
  expect(road.blocked).toBe(true);
  const at = new Map(road.approval!.steps.map((s) => [s.node, s]));
  expect(at.get('sa')!.status).toBe('waiting');
  expect(at.get('sb')!.status).toBe('skipped');
  expect(at.get('sb')!.error).toBeNull();
  expect(at.get('sb')!.after).toEqual(at.get('sa')!.after);
  expect(at.get('se')!.status).toBe('error');
  expect(at.get('se')!.error!.code).toBe('APPROVERS_NOT_FOUND');
  // Sending is refused for the same reason.
  const id = await create(
    w.admin,
    'salesOrder',
    { customer, transactionDate: today, deliveryDate: today },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 1,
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
  const sent = await step(w.admin, 'salesOrder', id, 'submit');
  expect(sent.status).toBeGreaterThanOrEqual(400);

  // Every step taken out: nothing to decide, sending approves at once.
  await save([
    { id: 'start', kind: 'start', next: 'end' },
    { id: 'end', kind: 'end' },
  ]);
  const none = await preview();
  expect(none.blocked).toBe(false);
  expect(none.approval?.steps ?? []).toEqual([]);
  expect((await step(w.admin, 'salesOrder', id, 'submit')).status).toBe(200);
});

test('how many statements each reading takes', async ({
  app,
  testApp,
  connection,
}) => {
  const { w, item, customer } = await setup(app, testApp);
  const knex = await connection.client<{
    on(event: 'query', listener: (query: { sql: string }) => void): void;
    off(event: 'query', listener: (query: { sql: string }) => void): void;
  }>();
  const metadata =
    /sqlite_schema|pragma_|__nocobase_collection_metadata|information_schema|pg_catalog|pg_class|pg_index|pg_attribute/u;
  const counted = async (run: () => Promise<{ status: number }>) => {
    let seen = 0;
    const listener = (query: { sql: string }) => {
      if (!metadata.test(query.sql)) seen += 1;
    };
    knex.on('query', listener);
    try {
      expect((await run()).status).toBe(200);
    } finally {
      knex.off('query', listener);
    }
    return seen;
  };
  const orders: string[] = [];
  for (let at = 0; at < 3; at += 1) {
    const id = await create(
      w.admin,
      'salesOrder',
      { customer, transactionDate: today, deliveryDate: today },
      {
        lines: {
          items: [
            {
              values: {
                itemCode: item,
                qty: 2,
                rate: 1000,
                warehouse: w.warehouse,
                deliveryDate: today,
              },
            },
          ],
          taxes: [],
        },
      },
    );
    expect((await step(w.admin, 'salesOrder', id, 'submit')).status).toBe(200);
    orders.push(id);
  }
  const counts: Record<string, number> = {};
  const measure = async (
    name: string,
    run: () => Promise<{ status: number }>,
  ) => {
    await run(); // warm
    counts[name] = await counted(run);
  };
  await measure('badge', () => call(w.admin, '/work/badge'));
  await measure('items, 1 row', () =>
    call(w.admin, '/work/items?view=queue&limit=1'),
  );
  await measure('items, 50 rows', () =>
    call(w.admin, '/work/items?view=queue&limit=50'),
  );
  counts.rows = (
    (await call(w.admin, '/work/items?view=queue&limit=50')).body
      .data as unknown as {
      items: unknown[];
    }
  ).items.length;
  if (process.env.WORK_SAMPLE_FILE) {
    const read = async (url: string, init?: Parameters<typeof call>[2]) =>
      (await call(w.admin, url, init)).body.data;
    (await import('node:fs')).writeFileSync(
      process.env.WORK_SAMPLE_FILE,
      JSON.stringify({
        items: await read('/work/items?view=queue&limit=2'),
        badge: await read('/work/badge'),
        preview: await read(
          '/work/route/preview',
          send({ type: 'salesOrder', id: orders[0] }),
        ),
        route: await read(`/work/route/salesOrder/${orders[0]}`),
      }),
    );
  }
  await measure('preview', () =>
    call(
      w.admin,
      '/work/route/preview',
      send({ type: 'salesOrder', id: orders[0] }),
    ),
  );
  await measure('route', () =>
    call(w.admin, `/work/route/salesOrder/${orders[0]}`),
  );
  process.stdout.write(`QUERY-COUNTS ${JSON.stringify(counts)}\n`);
});
