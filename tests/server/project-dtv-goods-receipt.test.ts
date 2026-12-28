// @vitest-environment node
import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { step } from './accounting-fx-world.js';
import {
  draft,
  DTV_CONFIG,
  dtvWorld,
  figuresOf,
  newItem,
  newSupplier,
  ok,
  ordered,
  RECEIPT,
  received,
  slipRow,
  traces,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * Phiếu nhập kho (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3): the person sees one slip; the server writes the
 * core's purchase invoice in the same transaction, so stock, the order's progress and the debt are the core's own figures.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

test('nhập từng phần: tồn, đang về, nợ, trạng thái đơn đúng sau mỗi lần', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 100, rate: 1000 },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 0,
    incoming: 100,
    received: 0,
    payable: 0,
  });

  await received(w, [{ itemId: item, qty: 40 }], order);
  const first = await figuresOf(app, w, x);
  expect(first).toMatchObject({
    stock: 40,
    incoming: 60,
    received: 40,
    payable: 44_000,
    averageRate: 1000,
  });
  expect(first.orderStatus).not.toBe('completed');

  await received(w, [{ itemId: item, qty: 60 }], order);
  expect(await figuresOf(app, w, x)).toMatchObject({
    stock: 100,
    incoming: 0,
    received: 100,
    payable: 110_000,
    averageRate: 1000,
    orderStatus: 'completed',
  });
});

test('hỏng ở bước duyệt phiếu ngầm: không còn gì trong purchase_invoices, stock_ledger_entries', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty: 10, rate: 1000 },
  ]);
  const x = { item, supplier, purchaseOrder: order.id };
  const id = ok(
    await draft(w.admin, w, [{ itemId: item, qty: 4 }], order),
    201,
  );
  const before = {
    rows: await traces(app),
    figures: await figuresOf(app, w, x),
  };

  // The hidden invoice is written by then and about to be approved: the failure comes after the first write.
  let reached = false;
  const release = app.container
    .resolve(documentServiceToken)
    .useBeforeApproval('purchaseInvoice', async () => {
      reached = true;
      expect((await traces(app)).purchase_invoices).toBe(
        before.rows.purchase_invoices + 1,
      );
      throw new Error('hỏng giữa chừng');
    });
  try {
    const failed = await step(w.admin, RECEIPT, id, 'submit');
    expect(failed.status).toBeGreaterThanOrEqual(400);
  } finally {
    release();
  }
  expect(reached).toBe(true);
  expect(await traces(app)).toEqual(before.rows);
  expect(await figuresOf(app, w, x)).toEqual(before.figures);
  expect(await slipRow(app, id)).toMatchObject({
    status: 'draft',
    hidden_id: null,
  });

  // Nothing is stuck: the same slip goes through once the cause is gone.
  ok(await step(w.admin, RECEIPT, id, 'submit'), 200);
  expect((await figuresOf(app, w, x)).stock).toBe(4);
});
