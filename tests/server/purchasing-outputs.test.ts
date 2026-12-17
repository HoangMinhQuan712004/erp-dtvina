// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, send, type Session } from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  newItem,
} from './purchasing-cases.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

/** The words of the default print of one document. */
async function printed(admin: Session, type: string, id: string) {
  const response = await admin.fetch(`/print/documents/${type}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      ids: [id],
      labels: {},
      output: 'pdf',
      letterhead: true,
    }),
  });
  expect(response.status).toBe(200);
  const dir = mkdtempSync(path.join(tmpdir(), 'purchasing-print-'));
  try {
    const file = path.join(dir, 'print.pdf');
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    return execFileSync('pdftotext', ['-layout', file, '-'], {
      encoding: 'utf8',
    }).replace(/[ \t]+/gu, ' ');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('the figures of the order form, the prints and the Excel file', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const brick = await newItem(w);
  const id = await makeOrder(w, [{ itemCode: brick, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', id);
  const draft = await makeReceipt(app, w, id, [{ qty: 4 }]);

  const pending = await call(
    w.admin,
    `/purchasing/orders/${id}/pendingReceipts`,
  );
  expect(pending.status).toBe(200);
  expect(pending.body.data).toMatchObject([
    { id: draft, status: 'draft', lines: [{ itemCode: brick, qty: 4 }] },
  ]);
  const before = await call(w.admin, `/purchasing/itemFacts?items=${brick}`);
  expect(before.body.data).toMatchObject([
    { itemCode: brick, stockQty: 0, incomingQty: 10, lastBaseRate: null },
  ]);
  await approve(w, 'purchaseReceipt', draft);
  const after = await call(
    w.admin,
    `/purchasing/itemFacts?items=${brick}&warehouse=${w.warehouse}`,
  );
  expect(after.body.data).toMatchObject([
    { stockQty: 4, incomingQty: 6, lastBaseRate: 1000 },
  ]);

  const receiptText = await printed(w.admin, 'purchaseReceipt', draft);
  expect(receiptText).toContain('PHIẾU NHẬP KHO');
  expect(receiptText).toContain('4.000');
  const orderText = await printed(w.admin, 'purchaseOrder', id);
  expect(orderText.toUpperCase()).toContain('ĐƠN MUA HÀNG');
  expect(orderText).toContain('10.000');

  const columns = ['number', 'supplier', 'grandTotal', 'progressReceived'].map(
    (field) => ({ field, title: field }),
  );
  const started = await call(
    w.admin,
    '/excel/types/purchaseOrder/exports',
    send({ mode: 'rows', ids: [id], columns }),
  );
  expect({ status: started.status, error: started.body.error }).toEqual({
    status: 202,
    error: undefined,
  });
  let task = started.body.data as unknown as { id: string; status: string };
  for (let turn = 0; turn < 600; turn += 1) {
    if (!['queued', 'running'].includes(task.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
    task = (await call(w.admin, `/excel/tasks/${task.id}`)).body
      .data as unknown as typeof task;
  }
  expect(task).toMatchObject({ status: 'completed', counts: { rows: 1 } });
});
