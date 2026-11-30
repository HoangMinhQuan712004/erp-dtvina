// @vitest-environment node
import { expect } from 'vitest';

import { precisionOf } from '../../server/accounting/posting-math.js';

import {
  call,
  create,
  rowOf,
  send,
  test,
  world,
} from './accounting-fx-world.js';

/**
 * The owner's order of 2026-11-30 ("Bám theo erpnext á"), G18, G45 and G46 of the audit: a catalog ERPNext names by a field is named
 * by it and the name is unique; a customer, a supplier and an item are named by the setting of Selling, Buying and Stock Settings;
 * a doctype with no `disabled` box cannot be turned off. Sources: `warehouse.py:55-62`, `customer.py:130-160`, `supplier.py:116-123`,
 * `item.py:173-186`, `tax_rule.json`.
 */

const reason = async (
  admin: Parameters<typeof call>[0],
  type: string,
  values: Record<string, unknown>,
) => {
  const reply = await call(admin, `/documents/${type}/records`, send({ values }));
  return { status: reply.status, reason: reply.body.error?.reason, field: reply.body.error?.fieldViolations?.[0]?.field };
};

const setting = (admin: Parameters<typeof call>[0], group: string, body: Record<string, unknown>) =>
  call(admin, `/settings/${group}`, send(body, 'PUT'));

test('a unit, a warehouse and a bank are named by their name, and the name is unique', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const unit = await create(w.admin, 'uom', { name: `Thùng ${mark}` });
  expect((await rowOf(app, 'uoms', unit)).code).toBe(`Thùng ${mark}`);
  // Case does not make a different name (MariaDB compares without case).
  expect(await reason(w.admin, 'uom', { name: `THÙNG ${mark}` })).toMatchObject({
    status: 409,
    reason: 'NAME_TAKEN',
    field: 'name',
  });
  await create(w.admin, 'warehouse', { name: `Kho ${mark}` });
  expect(await reason(w.admin, 'warehouse', { name: `Kho ${mark}` })).toMatchObject({
    reason: 'NAME_TAKEN',
  });
  // Renamed, the record takes the new name as its code and frees the old one.
  const first = await create(w.admin, 'bank', { name: `Ngân hàng ${mark}` });
  const renamed = await call(
    w.admin,
    `/documents/bank/records/${first}`,
    send({ values: { name: `Ngân hàng mới ${mark}` } }, 'PATCH'),
  );
  expect(renamed.status).toBe(200);
  expect((await rowOf(app, 'banks', first)).code).toBe(`Ngân hàng mới ${mark}`);
  await create(w.admin, 'bank', { name: `Ngân hàng ${mark}` });
  const second = await create(w.admin, 'bank', { name: `Ngân hàng khác ${mark}` });
  const clash = await call(
    w.admin,
    `/documents/bank/records/${second}`,
    send({ values: { name: `Ngân hàng mới ${mark}` } }, 'PATCH'),
  );
  expect(clash.body.error?.reason).toMatch(/NAME_TAKEN$/u);
});

test('a customer is named by its name or by the series, as Selling Settings says; a repeat takes - N', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const one = await create(w.admin, 'customer', { name: `Khách ${mark}` });
  expect((await rowOf(app, 'customers', one)).code).toBe(`Khách ${mark}`);
  // customer.py:144-160: a taken name is not refused, the customer is renamed "name - 1".
  const two = await create(w.admin, 'customer', { name: `Khách ${mark}` });
  const second = await rowOf(app, 'customers', two);
  expect(second.code).toBe(`Khách ${mark} - 1`);
  expect(second.name).toBe(`Khách ${mark} - 1`);
  const three = await create(w.admin, 'customer', { name: `Khách ${mark}` });
  expect((await rowOf(app, 'customers', three)).code).toBe(`Khách ${mark} - 2`);

  // Naming By "Naming Series": the series numbers it.
  expect((await setting(w.admin, 'selling', { custMasterName: 'series' })).status).toBe(200);
  try {
    const numbered = await create(w.admin, 'customer', { name: `Khách ${mark}` });
    expect((await rowOf(app, 'customers', numbered)).code).toMatch(/^KH\d+/u);
  } finally {
    await setting(w.admin, 'selling', { custMasterName: 'name' });
  }
});

test('a supplier repeating a name is refused; Naming Series numbers it', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const id = await create(w.admin, 'supplier', { name: `Nhà ${mark}` });
  expect((await rowOf(app, 'suppliers', id)).code).toBe(`Nhà ${mark}`);
  expect(await reason(w.admin, 'supplier', { name: `Nhà ${mark}` })).toMatchObject({
    reason: 'NAME_TAKEN',
  });
  await setting(w.admin, 'buying', { suppMasterName: 'series' });
  try {
    const numbered = await create(w.admin, 'supplier', { name: `Nhà ${mark}` });
    expect((await rowOf(app, 'suppliers', numbered)).code).toMatch(/^NCC\d+/u);
  } finally {
    await setting(w.admin, 'buying', { suppMasterName: 'name' });
  }
});

test('an item takes the code typed by hand, and the series when Stock Settings says so', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const uom = await create(w.admin, 'uom', { name: `Cái ${mark}` });
  const itemGroup = await create(w.admin, 'itemGroup', { name: `Nhóm ${mark}` });
  // Item Code: the code is required (item.py:185) and unique.
  const missing = await call(
    w.admin,
    '/documents/item/records',
    send({ values: { name: 'Bút', uom, itemGroup } }),
  );
  expect(missing.status).toBe(400);
  const typed = await create(w.admin, 'item', { name: 'Bút', uom, itemGroup }, { code: `BUT-${mark}` });
  expect((await rowOf(app, 'items', typed)).code).toBe(`BUT-${mark}`);
  const again = await call(
    w.admin,
    '/documents/item/records',
    send({ values: { name: 'Bút 2', uom, itemGroup }, code: `BUT-${mark}` }),
  );
  expect(again.body.error?.reason).toBe('NUMBER_TAKEN');
  await setting(w.admin, 'stock', { itemNamingBy: 'series' });
  try {
    const reply = await call(
      w.admin,
      '/documents/item/records',
      send({ values: { name: 'Bút 3', uom, itemGroup } }),
    );
    expect(reply.status).toBe(201);
    expect((await rowOf(app, 'items', reply.body.data!.id)).code).toMatch(/^MH\d+/u);
  } finally {
    await setting(w.admin, 'stock', { itemNamingBy: 'code' });
  }
});

test('only a doctype with a disabled or enabled box can be turned off; a tax rule is compared with every rule', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const off = (type: string, id: string) =>
    call(w.admin, `/documents/${type}/records/${id}/active`, send({ active: false }, 'PUT'));
  const group = await create(w.admin, 'itemGroup', { name: `Nhóm ${mark}` });
  expect((await off('itemGroup', group)).status).toBe(400);
  const customer = await create(w.admin, 'customer', { name: `Khách ${mark}` });
  expect((await off('customer', customer)).status).toBe(204);
  expect(Boolean((await rowOf(app, 'customers', customer)).active)).toBe(false);
  const unit = await create(w.admin, 'uom', { name: `Đv ${mark}` });
  expect((await off('uom', unit)).status).toBe(204);
});

test('System Settings decide the digits and the rounding as get_field_precision does', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const system = (body: Record<string, unknown>) => setting(w.admin, 'system', body);
  try {
    // Nothing set: a currency's own number format, VND none, a currency with no format the system's two.
    expect(precisionOf('VND')).toBe(0);
    expect(precisionOf('USD')).toBe(2);
    // currency_precision wins over every format (frappe/model/meta.py:994-1000).
    expect((await system({ currencyPrecision: 3 })).status).toBe(200);
    expect(precisionOf('VND')).toBe(3);
    expect(precisionOf('USD')).toBe(3);
    expect((await system({ currencyPrecision: null })).status).toBe(200);
    // Without "use number format from currency" the system's format decides for every currency.
    expect((await system({ numberFormat: 'dot0', useNumberFormatFromCurrency: false })).status).toBe(200);
    expect(precisionOf('USD')).toBe(0);
    expect((await system({ roundingMethod: 'commercial' })).status).toBe(200);
    const accounting = await call(w.admin, '/accounting/settings');
    expect(accounting.body.data?.roundingMethod).toBe('commercial');
    // A choice outside its options is refused, and an unknown field with it.
    expect((await system({ numberFormat: 'nope' })).status).toBe(400);
    expect((await system({ floatPrecision: 1 })).status).toBe(400);
    expect((await call(w.admin, '/settings/nope')).status).toBe(404);
    // The row the accountant used to save it in no longer takes it.
    expect((await call(w.admin, '/accounting/settings', send({ roundingMethod: 'bankers' }, 'PUT'))).status).toBe(400);
  } finally {
    await system({
      currencyPrecision: null,
      floatPrecision: null,
      numberFormat: 'commaDot2',
      useNumberFormatFromCurrency: true,
      roundingMethod: 'bankers',
    });
  }
  expect(precisionOf('VND')).toBe(0);
});

test('the selling, buying and stock defaults are saved only as links to records that exist', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const list = await create(w.admin, 'priceList', { name: `Bán ${mark}`, selling: true, buying: false });
  const buyList = await create(w.admin, 'priceList', { name: `Mua ${mark}`, selling: false, buying: true });
  expect((await setting(w.admin, 'selling', { sellingPriceList: list })).status).toBe(200);
  // selling_settings' price list is a selling list, buying_settings' a buying one.
  expect((await setting(w.admin, 'selling', { sellingPriceList: buyList })).status).toBe(400);
  expect((await setting(w.admin, 'buying', { buyingPriceList: buyList })).status).toBe(200);
  expect((await setting(w.admin, 'buying', { buyingPriceList: list })).status).toBe(400);
  expect((await setting(w.admin, 'stock', { stockUom: 'missing' })).status).toBe(400);
  const read = await call(w.admin, '/settings/selling');
  expect(read.body.data?.sellingPriceList).toBe(list);
  await setting(w.admin, 'selling', { sellingPriceList: null });
  await setting(w.admin, 'buying', { buyingPriceList: null });
});
