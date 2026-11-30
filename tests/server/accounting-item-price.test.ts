// @vitest-environment node
import { expect } from 'vitest';

import { connectionOf, create, test, world } from './accounting-fx-world.js';

/** data-3 G19: the item's "Standard Selling Rate" makes the Item Price and is not kept (item.py `after_insert`, `add_price`). */

test('an item added with a Standard Selling Rate makes the Item Price in its default selling price list and keeps no rate', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const connection = connectionOf(app);
  const selling = await create(w.admin, 'priceList', {
    name: 'Bảng giá bán thử',
    selling: true,
  });
  const buying = await create(w.admin, 'priceList', {
    name: 'Bảng giá mua thử',
    selling: false,
    buying: true,
  });
  const uom = await create(w.admin, 'uom', { name: 'Hộp thử' });
  const group = await create(w.admin, 'itemGroup', { name: 'Nhóm giá thử' });
  const priced = async (list: string, item: string) =>
    connection.query
      .selectFrom('priceListLines')
      .select(['price'])
      .where('documentId', '=', list)
      .where('item', '=', item)
      .executeTakeFirst<{ price: unknown }>();
  // The item's own default price list, when it is a selling list.
  const own = await create(
    w.admin,
    'item',
    { name: 'Hàng có giá', uom, itemGroup: group, standardPrice: '125000' },
    { lines: { itemDefaults: [{ values: { defaultPriceList: selling } }] } },
  );
  expect(Number((await priced(selling, own))?.price)).toBe(125000);
  const stored = await connection.query
    .selectFrom('items')
    .select(['standardPrice'])
    .where('id', '=', own)
    .executeTakeFirstOrThrow<{ standardPrice: unknown }>();
  expect(stored.standardPrice).toBeNull();
  // A buying list is not where a selling rate goes (`get_selling_price_list`), and with no "Standard Selling" there is none.
  const other = await create(
    w.admin,
    'item',
    { name: 'Hàng giá mua', uom, itemGroup: group, standardPrice: '90000' },
    { lines: { itemDefaults: [{ values: { defaultPriceList: buying } }] } },
  );
  expect(await priced(buying, other)).toBeUndefined();
  // No rate typed: no price made.
  const free = await create(
    w.admin,
    'item',
    { name: 'Hàng chưa giá', uom, itemGroup: group },
    { lines: { itemDefaults: [{ values: { defaultPriceList: selling } }] } },
  );
  expect(await priced(selling, free)).toBeUndefined();
  // "Standard Selling", the list ERPNext's Selling Settings names, takes the rate of an item that names no list.
  const standard = await create(w.admin, 'priceList', {
    name: 'Standard Selling',
    selling: true,
  });
  const fallback = await create(w.admin, 'item', {
    name: 'Hàng giá chuẩn',
    uom,
    itemGroup: group,
    standardPrice: '70000',
  });
  expect(Number((await priced(standard, fallback))?.price)).toBe(70000);
});
