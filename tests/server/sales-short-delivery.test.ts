// @vitest-environment node
import { databaseManagerToken } from '@nocobase/db';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { deliveryPrint } from '../../server/print/stock-print.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  type Row,
} from './accounting-fx-world.js';
import { approve, buildWorld, strangerOf, today } from './purchasing-cases.js';

/**
 * The server side of the short delivery note (chủ dự án 2026-12-22): the lots a line may take, serial numbers hidden while
 * "Số sê-ri" is off, and the printed address when the note names none.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const day = (offset: number): string =>
  new Date(Date.parse(today) + offset * 86_400_000).toISOString().slice(0, 10);

test('the lots of a line, no serial column while the switch is off, and the address the paper prints', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  // "Hạn dùng" on, "Số sê-ri" off, as the project of the short forms has them.
  const query = app.container.resolve(databaseManagerToken).connection().query;
  const values = {
    disabled: '[]',
    enabled: JSON.stringify(['batchExpiry']),
    version: Date.now() % 1_000_000_000,
    updatedAt: new Date(),
  };
  const toggles = await query
    .selectFrom('featureToggles')
    .select(['id'])
    .where('id', '=', 'main')
    .execute();
  if (toggles.length)
    await query
      .updateTable('featureToggles')
      .set(values)
      .where('id', '=', 'main')
      .execute();
  else
    await query
      .insertInto('featureToggles')
      .values({ id: 'main', ...values })
      .execute();
  const item = await create(w.admin, 'item', {
    name: 'Sơn theo lô',
    uom: w.uom,
    itemGroup: w.itemGroup,
    isStockItem: true,
    hasBatchNo: true,
    hasExpiryDate: true,
    shelfLifeInDays: 365,
  });
  const lots = [
    ['LO-MUON', day(200)],
    ['LO-SOM', day(30)],
    ['LO-HET-HAN', day(-3)],
  ] as const;
  for (const [name, expiryDate] of lots)
    await create(w.admin, 'batch', { name, itemCode: item, expiryDate });
  const entry = await create(
    w.admin,
    'stockEntry',
    {
      stockEntryType: 'stock-entry-type-receipt',
      postingDate: day(-10),
      setPostingTime: true,
      toWarehouse: w.warehouse,
    },
    {
      lines: {
        items: lots.map(([batchNo]) => ({
          values: {
            itemCode: item,
            qty: 5,
            tWarehouse: w.warehouse,
            batchNo,
            basicRate: 1000,
          },
        })),
      },
    },
  );
  await approve(w, 'stockEntry', entry);

  const path = `/sales/deliveryLots?item=${item}&warehouse=${w.warehouse}`;
  const read = await call(w.admin, path);
  expect(read.status).toBe(200);
  // The one that expires first on top, the expired one left out, and no cost.
  expect(read.body.data).toEqual([
    { batchNo: 'LO-SOM', expiryDate: day(30), qty: 5 },
    { batchNo: 'LO-MUON', expiryDate: day(200), qty: 5 },
  ]);
  expect((await anonymous(testApp, path)).status).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, path)).status).toBe(403);

  for (const type of ['deliveryNote', 'salesInvoice']) {
    const described = await call(w.admin, `/documents/${type}`);
    const fields = (
      described.body.data as unknown as {
        lines: { key: string; fields: { name: string }[] }[];
      }
    ).lines.find((line) => line.key === 'items')!.fields;
    expect(fields.map((field) => field.name)).not.toContain('serialNo');
  }

  const connection = connectionOf(app);
  const printed = async (values: Row) =>
    (
      await deliveryPrint(
        connection,
        'deliveryNote',
        {
          id: 'none',
          status: 'draft',
          customerName: 'Công ty Sao Mai',
          lines: { items: [] },
          ...values,
        } as never,
        {} as never,
        'vi',
      )
    ).receiverPlace;
  expect(await printed({ customerAddress: '12 Lê Lợi, Huế' })).toBe(
    'Công ty Sao Mai, 12 Lê Lợi, Huế',
  );
  expect(
    await printed({
      customerAddress: '12 Lê Lợi, Huế',
      shippingAddress: 'Kho số 3',
    }),
  ).toBe('Công ty Sao Mai, Kho số 3');
});
