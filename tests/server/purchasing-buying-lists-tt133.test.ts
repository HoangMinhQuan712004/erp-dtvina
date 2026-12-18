// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, create, send, step } from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  entries,
  periodic,
  stockRows,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * A buying list in a Circular 133 company that counts its stock periodically: the goods go to 611 (cost of purchases) and
 * not to 156, and cancelling takes all of it back (dot-4 3.2). The payment entry (Nợ 331 / Có 111) is the same under both
 * circulars and is proved in purchasing-buying-lists.test.ts; the cash account of this chart refuses a negative balance and
 * the world has no cash in it.
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const mark = () => randomUUID().slice(0, 6);

/** Gạo 250 kg at 14,500 and nếp 30 kg at 22,000: the 4,285,000 of the spec's first example. */
async function sheetOf(w: World, values: Record<string, unknown>) {
  const item = (name: string) =>
    create(w.admin, 'item', {
      name: `${name} ${mark()}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      isStockItem: true,
    });
  const [rice, sticky] = [await item('Gạo'), await item('Nếp')];
  const place = await create(w.admin, 'buyingPlace', {
    name: `Điểm thu mua ${mark()}`,
    address: 'Xã A',
  });
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        purchaseKind: 'buyingList',
        postingDate: today,
        sellerName: `Bà ${mark()}`,
        sellerAddress: 'Ấp 3, xã C',
        sellerIdNumber: `0${Math.floor(Math.random() * 1e11)}`.slice(0, 12),
        buyingPlace: place,
        updateStock: true,
        ...values,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: rice,
              qty: 250,
              rate: 14_500,
              warehouse: w.warehouse,
            },
          },
          {
            values: {
              itemCode: sticky,
              qty: 30,
              rate: 22_000,
              warehouse: w.warehouse,
            },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return made.body.data!.id;
}

test('TT133, periodic: Nợ 611 / Có 331; the goods are not on 156; cancelling reverses', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt133_2016'));
  await periodic(app, true);
  try {
    const goods611 = await accountBalance(app, '611');
    const goods156 = await accountBalance(app, '156');
    const owed = await accountBalance(app, '331');
    const id = await sheetOf(w, {});
    await approve(w, 'purchaseInvoice', id);
    expect(await entries(app, id)).toEqual(['331 C 4285000', '611 D 4285000']);
    expect((await accountBalance(app, '611')) - goods611).toBe(4_285_000);
    expect((await accountBalance(app, '156')) - goods156).toBe(0);
    expect(owed - (await accountBalance(app, '331'))).toBe(4_285_000);
    // The goods did enter the warehouse in quantity (periodic books no value to 156 but the ledger keeps the rows).
    expect((await stockRows(app, id)).length).toBeGreaterThan(0);

    // Cancelling takes all of it back.
    expect(
      (await step(w.admin, 'purchaseInvoice', id, 'cancel')).body.error,
    ).toBeUndefined();
    expect(await accountBalance(app, '611')).toBe(goods611);
    expect(await accountBalance(app, '331')).toBe(owed);
    expect(await stockRows(app, id)).toEqual([]);

    // With the books off the sheet still takes the goods in and the books wait.
    await books(app, true, w.admin);
    try {
      const off = await sheetOf(w, {});
      await approve(w, 'purchaseInvoice', off);
      expect((await stockRows(app, off)).length).toBeGreaterThan(0);
    } finally {
      await books(app, false, w.admin);
    }
  } finally {
    await periodic(app, false);
  }
});

test('TT133: the 06 - VT of a sheet is printed in the words of Circular 133', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt133_2016'));
  void app;
  const id = await sheetOf(w, {});
  await approve(w, 'purchaseInvoice', id);
  const listed = await call(
    w.admin,
    '/print/templates?kind=document&key=purchaseInvoice',
  );
  const body = listed.body.data as unknown as
    { items?: Record<string, unknown>[] } | Record<string, unknown>[];
  const templates = Array.isArray(body) ? body : (body.items ?? []);
  const vt = templates.filter((one) => String(one.name).includes('06 - VT'));
  expect(vt.length).toBeGreaterThan(0);
  for (const [at, one] of vt.entries()) {
    const response = await w.admin.fetch('/print/documents/purchaseInvoice', {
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
        templateId: one.id,
      }),
    });
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (process.env.PRINT_PDF_OUT)
      writeFileSync(
        path.join(process.env.PRINT_PDF_OUT, `06-vt-tt133-${at}.pdf`),
        bytes,
      );
    expect(bytes.subarray(0, 4).toString()).toBe('%PDF');
  }
});
