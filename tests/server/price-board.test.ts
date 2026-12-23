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
  connectionOf,
  create,
  send,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  makeOrder,
  makeReceipt,
  orderLines,
  strangerOf,
} from './purchasing-cases.js';

/**
 * "Bảng giá" of a project of short forms (`/api/priceBoard`) and the buying price a purchase line fills itself with
 * (`/api/purchasing/linePrices`): both over the price lists the documents read, with no price rule of their own.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: { disabled: ['fullEntry'], accountingRegime: 'TT99' },
  },
});

interface BoardRow {
  item: string;
  uom: string;
  stock: boolean;
  factor: number;
  buying: number | null;
  selling: number | null;
  stockSelling: number | null;
  lastRate: number | null;
}

const mark = () => randomUUID().slice(0, 8);

async function board(who: Session, query = '') {
  const read = await call(who, `/priceBoard${query}`);
  expect([read.status, read.body.error]).toEqual([200, undefined]);
  return read.body.data as unknown as {
    sides: Record<'buying' | 'selling', string>;
    lists: Record<'buying' | 'selling', string>;
    rows: BoardRow[];
    total: number;
  };
}

const save = (who: Session, changes: Row[]) =>
  call(who, '/priceBoard', send({ changes }, 'PATCH'));

test('the price board reads and writes the two lists of the settings, and purchase lines read the same prices', async ({
  app,
  testApp,
}) => {
  const w = await buildWorld(app, testApp, 'vn_tt99_2025');
  const code = mark();
  const box = await create(w.admin, 'uom', { name: `Thùng ${code}` });
  const item = await create(
    w.admin,
    'item',
    { name: `Sơn bảng ${code}`, uom: w.uom, itemGroup: w.itemGroup },
    { lines: { uoms: [{ values: { uom: box, conversionFactor: 24 } }] } },
  );
  const other = await create(w.admin, 'item', {
    name: `Khuôn bảng ${code}`,
    uom: w.uom,
    itemGroup: w.itemGroup,
  });
  const buying = await create(w.admin, 'priceList', {
    name: `Mua ${code}`,
    buying: true,
    selling: false,
  });
  const selling = await create(w.admin, 'priceList', {
    name: `Bán ${code}`,
    selling: true,
    buying: false,
  });
  // A project of short forms hides these settings (and refuses them over the API), so they are read and cleared here.
  const db = connectionOf(app).query;
  const named = async () => ({
    buying: (
      await db
        .selectFrom('buyingSettings')
        .select(['buyingPriceList'])
        .executeTakeFirst<Row>()
    )?.buyingPriceList,
    selling: (
      await db
        .selectFrom('sellingSettings')
        .select(['sellingPriceList'])
        .executeTakeFirst<Row>()
    )?.sellingPriceList,
  });
  await db
    .updateTable('buyingSettings')
    .set({ buyingPriceList: null, autoFillLastRate: true })
    .where('id', '=', 'main')
    .execute();
  await db
    .updateTable('sellingSettings')
    .set({ sellingPriceList: null })
    .where('id', '=', 'main')
    .execute();
  // Not named, and only one list in use for each side: that one answers, and the first price typed names it.
  await db
    .updateTable('priceLists')
    .set({ active: false })
    .where('id', 'not in', [buying, selling])
    .execute();
  expect((await board(w.admin)).lists).toEqual({ buying, selling });
  expect(await named()).toEqual({ buying: null, selling: null });
  for (const side of ['buying', 'selling'] as const) {
    const firstPrice = await save(w.admin, [
      { item: other, uom: w.uom, side, price: 5, expected: null },
    ]);
    expect([firstPrice.status, firstPrice.body.error]).toEqual([
      200,
      undefined,
    ]);
    expect((await named())[side]).toBe(side === 'buying' ? buying : selling);
    const cleared = await save(w.admin, [
      { item: other, uom: w.uom, side, price: null, expected: 5 },
    ]);
    expect(cleared.status).toBe(200);
  }

  const rowsOf = async (query = '') =>
    (await board(w.admin, `?q=${code}${query}`)).rows;

  // Every item has its stock-unit row, empty.
  const empty = await rowsOf();
  expect(
    empty.map((row) => [row.item, row.uom, row.buying, row.selling]),
  ).toEqual(
    expect.arrayContaining([
      [item, w.uom, null, null],
      [other, w.uom, null, null],
    ]),
  );
  expect(empty).toHaveLength(2);

  const first = await save(w.admin, [
    { item, uom: w.uom, side: 'buying', price: 900, expected: null },
    { item, uom: w.uom, side: 'selling', price: 1000, expected: null },
    { item, uom: box, side: 'selling', price: 23_000, expected: null },
  ]);
  expect([first.status, first.body.error]).toEqual([200, undefined]);
  // What was typed is what a quotation and a sales order show on choosing the item.
  const customer = await create(w.admin, 'customer', { name: `Khách ${code}` });
  for (const type of ['quotation', 'order'])
    expect(
      (
        await call(
          w.admin,
          `/sales/linePrices?type=${type}&customer=${customer}&lines=${item}:,${item}:${box}`,
        )
      ).body.data,
    ).toEqual({ [`${item}:`]: 1000, [`${item}:${box}`]: 23_000 });

  const filled = (await rowsOf()).filter((row) => row.item === item);
  expect(
    filled.map((row) => [row.uom, row.buying, row.selling, row.factor]),
  ).toEqual([
    [w.uom, 900, 1000, 1],
    [box, null, 23_000, 24],
  ]);

  // "Chưa có giá bán" leaves the item with a price out.
  expect(
    (await rowsOf('&missing=selling')).map((row) => row.item),
  ).toEqual([other]);

  // Someone who saw no price cannot write over the one saved since: nothing of that save is kept.
  const stale = await save(w.admin, [
    { item: other, uom: w.uom, side: 'selling', price: 5, expected: null },
    { item, uom: w.uom, side: 'selling', price: 1100, expected: null },
  ]);
  expect(stale.status).toBe(409);
  expect(stale.body.error).toMatchObject({ reason: 'PRICE_CHANGED' });
  expect(
    (await rowsOf()).map((row) => row.selling).filter((v) => v === 5),
  ).toEqual([]);

  // Clearing a box takes the price away; the other unit is then priced from the stock unit.
  const cleared = await save(w.admin, [
    { item, uom: box, side: 'selling', price: null, expected: 23_000 },
  ]);
  expect(cleared.status).toBe(200);

  // The buying price the form fills is the one the save writes.
  const supplier = w.supplier;
  const prices = async (lines: string, who: Session = w.admin) =>
    call(
      who,
      `/purchasing/linePrices?type=order&supplier=${supplier}&lines=${lines}`,
    );
  const read = await prices(`${item}:${w.uom},${item}:${box},${other}:${w.uom}`);
  expect([read.status, read.body.error]).toEqual([200, undefined]);
  expect(read.body.data).toEqual({
    [`${item}:${w.uom}`]: { rate: 900, listed: true },
    [`${item}:${box}`]: { rate: 21_600, listed: true },
  });
  const order = await makeOrder(w, [
    { itemCode: item, qty: 1, uom: box },
    { itemCode: other, qty: 2, rate: 700 },
  ]);
  expect(
    (await orderLines(app, order)).map((row) => Number(row.rate)),
  ).toEqual([21_600, 700]);

  // Without a listed price the last buying price fills the line, as the save does.
  await approve(w, 'purchaseOrder', order);
  const receipt = await makeReceipt(app, w, order, [{ from: 1, qty: 2 }]);
  await approve(w, 'purchaseReceipt', receipt);
  expect((await prices(`${other}:${w.uom}`)).body.data).toEqual({
    [`${other}:${w.uom}`]: { rate: 700, listed: false },
  });
  expect(
    (await rowsOf()).find((row) => row.item === other)?.lastRate,
  ).toBe(700);

  // A new price does not change an order already written.
  expect(
    (
      await save(w.admin, [
        { item, uom: w.uom, side: 'buying', price: 950, expected: 900 },
      ])
    ).status,
  ).toBe(200);
  expect(
    (await orderLines(app, order)).map((row) => Number(row.rate)),
  ).toEqual([21_600, 700]);

  // Not signed in, and signed in without the right.
  expect((await anonymous(testApp, '/priceBoard')).status).toBe(401);
  expect(
    (
      await anonymous(
        testApp,
        `/purchasing/linePrices?type=order&supplier=${supplier}&lines=${item}:`,
      )
    ).status,
  ).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/priceBoard')).status).toBe(403);
  expect((await prices(`${item}:`, stranger)).status).toBe(403);
  expect(
    (
      await save(stranger, [
        { item, uom: w.uom, side: 'buying', price: 1, expected: 950 },
      ])
    ).status,
  ).toBe(403);

  // Reading the price lists without changing them: the prices show, a save is refused.
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `gia${mark()}`;
  await authz.permissionSets.create({
    key,
    grants: ['priceList', 'item', 'uom'].map((type) => ({
      resource: { type: 'composite', id: registry.get(type)!.compositeId },
      actions: [
        {
          action: 'view',
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        },
      ],
    })),
  } as never);
  const viewer = await strangerOf(testApp, w);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: viewer.userId },
  });
  const seen = await call(viewer, '/priceBoard');
  if (seen.status === 200) {
    const sides = (seen.body.data as unknown as { sides: object }).sides;
    expect(Object.values(sides)).not.toContain('edit');
  } else expect(seen.status).toBe(403);
  expect(
    (
      await save(viewer, [
        { item, uom: w.uom, side: 'buying', price: 1, expected: 950 },
      ])
    ).status,
  ).toBe(403);
});
