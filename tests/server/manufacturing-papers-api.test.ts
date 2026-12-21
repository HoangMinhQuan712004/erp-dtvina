// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  binQty,
  orderOf,
  settings,
  shop,
  transferRows,
  worldFor,
  type Shop,
} from './manufacturing-material-world.js';
import { strangerOf, type World } from './purchasing-cases.js';

/**
 * Sản xuất dots 3 and 5 through the real routes (the list "nối sau commit" of dot-5-nhap-thanh-pham.md, point 9): the papers are made with
 * `POST /documents/<type>/records`, put in force and cancelled with the transitions, and the work order moves by the engine. The
 * conditions of the rules themselves are in `manufacturing-material-papers.test.ts`, which writes the rows straight.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worldOf = worldFor('vn_tt99_2025');

/** The rows as the route takes them: each in its `values`. */
const rows = (list: readonly Row[]) => list.map((values) => ({ values }));

const open = async (w: World, s: Shop, type: string, body: Row) => {
  // A paper is made from its work order: the source puts it in the order's chain, which the engine reads.
  const made = await call(
    w.admin,
    `/documents/${type}/records`,
    send({ sources: [{ type: 'workOrder', id: s.order }], ...body }),
  );
  expect({ type, status: made.status, error: made.body.error }).toEqual({
    type,
    status: 201,
    error: undefined,
  });
  return made.body.data!.id;
};
const approve = async (w: World, type: string, id: string) => {
  const done = await step(w.admin, type, id, 'submit');
  expect({ type, status: done.status, error: done.body.error }).toEqual({
    type,
    status: 200,
    error: undefined,
  });
};

test('issue, entry and return through the routes: the ledger, the order and the engine follow each step; cancelling gives them back', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w);
  const [first, second] = s.materials as [string, string];
  expect((await orderOf(app, s.order)).status).toBe('approved');

  // The issue of what the order needs: the first approved paper puts the order to "Đang làm".
  const transfer = await open(w, s, 'manufactureTransfer', {
    values: { workOrderId: s.order },
    lines: { items: rows(transferRows(s, [4, 6])) },
  });
  await approve(w, 'manufactureTransfer', transfer);
  expect(await binQty(app, first, s.source)).toBe(96);
  expect(await binQty(app, second, s.wip)).toBe(6);
  expect((await orderOf(app, s.order)).status).toBe('active');

  // Cancelling it gives the stock back and the order goes to "Chưa bắt đầu".
  const cancelled = await step(
    w.admin,
    'manufactureTransfer',
    transfer,
    'cancel',
  );
  expect(cancelled.status).toBe(200);
  expect(await binQty(app, first, s.source)).toBe(100);
  expect((await orderOf(app, s.order)).status).toBe('approved');

  // Again, then the entries: 10 and 10 make the order's 20 and complete it.
  const again = await open(w, s, 'manufactureTransfer', {
    values: { workOrderId: s.order },
    lines: { items: rows(transferRows(s, [4, 6])) },
  });
  await approve(w, 'manufactureTransfer', again);
  const entryHead = {
    workOrderId: s.order,
    itemId: s.item,
    fromWarehouseId: s.wip,
    toWarehouseId: s.fg,
    fgCompletedQty: 10,
  };
  const one = await open(w, s, 'manufactureEntry', {
    values: entryHead,
    lines: {
      items: rows(
        s.materials.map((itemId, index) => ({
          itemId,
          qty: 2 + index,
          sourceWarehouseId: s.wip,
        })),
      ),
    },
  });
  await approve(w, 'manufactureEntry', one);
  expect(await binQty(app, s.item, s.fg)).toBe(10);
  expect(Number((await orderOf(app, s.order)).producedQty)).toBe(10);
  expect((await orderOf(app, s.order)).status).toBe('active');
  const two = await open(w, s, 'manufactureEntry', {
    values: entryHead,
    lines: {
      items: rows(
        s.materials.map((itemId, index) => ({
          itemId,
          qty: 2 + index,
          sourceWarehouseId: s.wip,
        })),
      ),
    },
  });
  await approve(w, 'manufactureEntry', two);
  expect((await orderOf(app, s.order)).status).toBe('completed');

  // The last entry cancelled opens the order again.
  expect((await step(w.admin, 'manufactureEntry', two, 'cancel')).status).toBe(
    200,
  );
  expect((await orderOf(app, s.order)).status).toBe('active');
  expect(await binQty(app, s.item, s.fg)).toBe(10);

  // A return waits for a finished order: the refusal is the reason of the rule, not a server error.
  const early = await call(
    w.admin,
    '/documents/manufactureTransfer/records',
    send({
      values: { workOrderId: s.order, isReturn: true },
      lines: {
        items: rows([
          {
            itemId: first,
            qty: 1,
            sourceWarehouseId: s.wip,
            targetWarehouseId: s.source,
          },
        ]),
      },
    }),
  );
  expect(early.status).toBe(201);
  const refused = await step(
    w.admin,
    'manufactureTransfer',
    early.body.data!.id,
    'submit',
  );
  expect({
    status: refused.status,
    reason: refused.body.error?.reason,
  }).toEqual({ status: 400, reason: 'ACCOUNTING_MFG_PAPER_RETURN_STATE' });
});

test('a consumption paper is refused while the setting is off and taken while it is on', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w, { consumption: false });
  const [first] = s.materials as [string];
  await approve(
    w,
    'manufactureTransfer',
    await open(w, s, 'manufactureTransfer', {
      values: { workOrderId: s.order },
      lines: { items: rows(transferRows(s, [4, 6])) },
    }),
  );
  const body = {
    values: { workOrderId: s.order, fromWarehouseId: s.wip },
    lines: {
      items: rows([{ itemId: first, qty: 1, sourceWarehouseId: s.wip }]),
    },
  };
  const off = await open(w, s, 'manufactureConsumption', body);
  const refused = await step(w.admin, 'manufactureConsumption', off, 'submit');
  expect({
    status: refused.status,
    reason: refused.body.error?.reason,
  }).toEqual({ status: 400, reason: 'ACCOUNTING_MFG_PAPER_CONSUMPTION_OFF' });
  await settings(w, { materialConsumption: true });
  await approve(
    w,
    'manufactureConsumption',
    await open(w, s, 'manufactureConsumption', body),
  );
  expect(await binQty(app, first, s.wip)).toBe(3);
});

test('the routes ask for a session (401) and the right (403); the switch closes them (404); the money is the price group', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w);
  const paper = await open(w, s, 'manufactureTransfer', {
    values: { workOrderId: s.order },
    lines: { items: rows(transferRows(s, [4, 6])) },
  });
  expect(
    (await anonymous(testApp, '/documents/manufactureTransfer/records')).status,
  ).toBe(401);
  expect(
    (
      await anonymous(
        testApp,
        '/documents/manufactureEntry/records',
        send({ values: {} }),
      )
    ).status,
  ).toBe(401);

  // A person with no right on the papers.
  const stranger = await strangerOf(testApp, w);
  expect(
    (
      await call(
        stranger,
        '/documents/manufactureTransfer/records',
        send({ values: { workOrderId: s.order } }),
      )
    ).status,
  ).toBe(403);
  // A record the person may not see is not found, not refused.
  expect(
    (await step(stranger, 'manufactureTransfer', paper, 'submit')).status,
  ).toBe(404);

  // A person who may view and create the papers but has no group "Giá và chi phí" sees no money in them.
  const worker = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `mfg${randomUUID().slice(0, 8)}`;
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  await authz.permissionSets.create({
    key,
    grants: ['manufactureTransfer', 'manufactureEntry'].map((type) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: ['view', 'create'].map((action) => ({
        action,
        policy: action === 'create' ? { type: 'composite', scopes: {} } : all,
      })),
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: worker.userId },
  });
  await approve(w, 'manufactureTransfer', paper);
  const seen = await call(
    worker,
    `/documents/manufactureTransfer/records/${paper}`,
  );
  expect(seen.status).toBe(200);
  expect('totalAmount' in seen.body.data!).toBe(false);
  const lines = (seen.body.data as unknown as { lines: { items: Row[] } }).lines
    .items;
  expect(lines.every((row) => !('rate' in row) && !('amount' in row))).toBe(
    true,
  );
  const admin = await call(
    w.admin,
    `/documents/manufactureTransfer/records/${paper}`,
  );
  expect(Number(admin.body.data!.totalAmount)).toBe(10000);

  // The switch closes the routes.
  const state = (await call(w.admin, '/features/settings')).body
    .data as unknown as { version: number };
  const off = await call(
    w.admin,
    '/features/settings',
    send({ version: state.version, disabled: ['manufacturing'] }, 'PUT'),
  );
  expect(off.status).toBe(200);
  try {
    const closed = await call(w.admin, '/documents/manufactureEntry/records');
    expect([closed.status, closed.body.error?.reason]).toEqual([
      404,
      'FEATURE_OFF',
    ]);
  } finally {
    const now = (await call(w.admin, '/features/settings')).body
      .data as unknown as { version: number };
    await call(
      w.admin,
      '/features/settings',
      send({ version: now.version, disabled: [] }, 'PUT'),
    );
  }
});

test('two approvals of the same paper at once: one wins, the stock moves once', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w);
  const paper = await open(w, s, 'manufactureTransfer', {
    values: { workOrderId: s.order },
    lines: { items: rows(transferRows(s, [4, 6])) },
  });
  const [a, b] = await Promise.all([
    step(w.admin, 'manufactureTransfer', paper, 'submit'),
    step(w.admin, 'manufactureTransfer', paper, 'submit'),
  ]);
  expect([a.status, b.status].filter((status) => status === 200)).toHaveLength(
    1,
  );
  expect(await binQty(app, s.materials[0]!, s.source)).toBe(96);
  expect(await binQty(app, s.materials[1]!, s.wip)).toBe(6);
});

test('return components made from a finished order through its source link: 201 while the order is completed, the rest of what was issued goes back (issue double, use the need, return the rest)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  // Twice the need may be issued (ERPNext `transfer_extra_materials_percentage`); the entry uses the need by the bill.
  const s = await shop(app, w, { extra: 100 });
  const [first, second] = s.materials as [string, string];
  const transfer = await open(w, s, 'manufactureTransfer', {
    values: { workOrderId: s.order },
    lines: { items: rows(transferRows(s, [8, 12])) },
  });
  await approve(w, 'manufactureTransfer', transfer);
  expect(await binQty(app, first, s.wip)).toBe(8);
  const entry = await open(w, s, 'manufactureEntry', {
    values: {
      workOrderId: s.order,
      itemId: s.item,
      fromWarehouseId: s.wip,
      toWarehouseId: s.fg,
      fgCompletedQty: 20,
    },
    lines: {
      items: rows(
        [first, second].map((itemId, index) => ({
          itemId,
          qty: 4 + 2 * index,
          sourceWarehouseId: s.wip,
        })),
      ),
    },
  });
  // While the order is open, the return is refused by its state, never offered.
  await approve(w, 'manufactureEntry', entry);
  expect((await orderOf(app, s.order)).status).toBe('completed');
  const back = await open(w, s, 'manufactureTransfer', {
    values: { workOrderId: s.order, isReturn: true },
    lines: {
      items: rows(
        [first, second].map((itemId, index) => ({
          itemId,
          qty: 4 + 2 * index,
          sourceWarehouseId: s.wip,
          targetWarehouseId: s.source,
        })),
      ),
    },
  });
  await approve(w, 'manufactureTransfer', back);
  expect(await binQty(app, first, s.wip)).toBe(0);
  expect(await binQty(app, second, s.wip)).toBe(0);
  expect(await binQty(app, first, s.source)).toBe(96);
  expect(await binQty(app, second, s.source)).toBe(94);
});
