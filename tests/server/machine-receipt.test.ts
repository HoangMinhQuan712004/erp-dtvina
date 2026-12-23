// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { expect, vi } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import { call, connectionOf, create, send, type Row } from './accounting-fx-world.js';
import { books, today } from './purchasing-cases.js';
import { world } from './asset-stock-world.js';

/**
 * de-bai-noi-phan-he.md part B: with Kế toán off a machine is one switch on the item (no category, no naming series),
 * and confirming the receipt makes one draft card a machine received; cancelling it takes them away.
 */
vi.setConfig({ testTimeout: 280_000, hookTimeout: 280_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('Kế toán off: the flag alone makes a machine, its receipt makes a card a unit, and cancelling removes them', async ({
  app,
  testApp,
}) => {
  const k = await world(app, testApp);
  const db = connectionOf(app);
  await books(app, true, k.w.admin);
  // qt: the short forms too (`fullEntry` closed), where the switch is all an item says about being a machine.
  const query = connectionOf(app).query;
  await query
    .updateTable('featureToggles')
    .set({
      disabled: JSON.stringify(['accounting', 'foreignCurrency', 'fullEntry']),
      version: Date.now() % 1_000_000_000,
    })
    .where('id', '=', 'main')
    .execute();
  try {
    const machine = await create(k.w.admin, 'item', {
      name: `Máy ép ${randomUUID().slice(0, 8)}`,
      uom: k.w.uom,
      itemGroup: k.w.itemGroup,
      isFixedAsset: true,
    });
    const item = await db.query
      .selectFrom('items')
      .selectAll()
      .where('id', '=', machine)
      .executeTakeFirstOrThrow<Row>();
    expect(item.itemType).toBe('service');
    expect(Boolean(item.isStockItem)).toBe(false);
    expect(Boolean(item.autoCreateAssets)).toBe(true);

    const made = await call(
      k.w.admin,
      '/documents/purchaseReceipt/records',
      send({
        values: { supplier: k.w.supplier, postingDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: machine,
                qty: 2,
                rate: 480_000_000,
                assetLocation: k.hall,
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
    const id = String(made.body.data!.id);
    const step = (name: string) =>
      call(
        k.w.admin,
        `/documents/purchaseReceipt/records/${id}/transitions/${name}`,
        send({}),
      );
    const cards = () =>
      db.query
        .selectFrom('assets')
        .select(['id', 'status', 'location'])
        .where('purchaseReceipt', '=', id)
        .execute<Row>();
    const approved = await step('submit');
    expect({ status: approved.status, error: approved.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    expect((await cards()).map((card) => [card.status, card.location])).toEqual([
      ['draft', k.hall],
      ['draft', k.hall],
    ]);
    const cancelled = await step('cancel');
    expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    expect(await cards()).toHaveLength(0);

    // The same machine bought straight on an invoice, with no receipt before it.
    const billed = await call(
      k.w.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: { supplier: k.w.supplier, postingDate: today },
        lines: {
          items: [
            {
              values: {
                itemCode: machine,
                qty: 1,
                rate: 480_000_000,
                assetLocation: k.hall,
              },
            },
          ],
        },
      }),
    );
    expect({ status: billed.status, error: billed.body.error }).toEqual({
      status: 201,
      error: undefined,
    });
    const invoice = String(billed.body.data!.id);
    const bill = (name: string) =>
      call(
        k.w.admin,
        `/documents/purchaseInvoice/records/${invoice}/transitions/${name}`,
        send({}),
      );
    const billedCards = () =>
      db.query
        .selectFrom('assets')
        .select(['status', 'location', 'itemCode'])
        .where('purchaseInvoice', '=', invoice)
        .execute<Row>();
    const posted = await bill('submit');
    expect({ status: posted.status, error: posted.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    expect(await billedCards()).toEqual([
      { status: 'draft', location: k.hall, itemCode: machine },
    ]);
    const voided = await bill('cancel');
    expect({ status: voided.status, error: voided.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    expect(await billedCards()).toHaveLength(0);
  } finally {
    await books(app, false, k.w.admin);
  }
});
