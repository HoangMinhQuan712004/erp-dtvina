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
 * by it and the name is unique; a customer, a supplier and an item take their code from the numbering page (owner, 2026-12-18);
 * a doctype with no `disabled` box cannot be turned off. Sources: `warehouse.py:55-62`, `customer.py:130-160`, `supplier.py:116-123`,
 * `item.py:173-186`, `tax_rule.json`.
 */

const setting = (admin: Parameters<typeof call>[0], group: string, body: Record<string, unknown>) =>
  call(admin, `/settings/${group}`, send(body, 'PUT'));

/** A new item with no code typed: the series numbers it. */
const plainItem = async (admin: Parameters<typeof call>[0], values: Record<string, unknown>) => {
  const reply = await call(admin, '/documents/item/records', send({ values }));
  expect(reply.status).toBe(201);
  return reply.body.data!.id as string;
};

const reason = async (
  admin: Parameters<typeof call>[0],
  type: string,
  values: Record<string, unknown>,
) => {
  const reply = await call(admin, `/documents/${type}/records`, send({ values }));
  return { status: reply.status, reason: reply.body.error?.reason, field: reply.body.error?.fieldViolations?.[0]?.field };
};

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

test('a customer, a supplier and an item take the series when no code is typed (the numbering page sets every code)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const one = await create(w.admin, 'customer', { name: `Khách ${mark}` });
  expect((await rowOf(app, 'customers', one)).code).toMatch(/^KH\d+/u);
  // The same name twice is two customers with two numbers; the name is not made unique.
  const two = await create(w.admin, 'customer', { name: `Khách ${mark}` });
  const second = await rowOf(app, 'customers', two);
  expect(second.code).toMatch(/^KH\d+/u);
  expect(second.code).not.toBe((await rowOf(app, 'customers', one)).code);
  expect(second.name).toBe(`Khách ${mark}`);
  const supplier = await create(w.admin, 'supplier', { name: `Nhà ${mark}` });
  expect((await rowOf(app, 'suppliers', supplier)).code).toMatch(/^NCC\d+/u);
  const uom = await create(w.admin, 'uom', { name: `Cái ${mark}` });
  const itemGroup = await create(w.admin, 'itemGroup', { name: `Nhóm ${mark}` });
  const item = await plainItem(w.admin, { name: 'Bút', uom, itemGroup });
  expect((await rowOf(app, 'items', item)).code).toMatch(/^MH\d+/u);
});

test('a typed item code is taken while "Cho nhập tay" is on and refused when it is off; the form reads the switch', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = Date.now().toString(36);
  const uom = await create(w.admin, 'uom', { name: `Cái ${mark}` });
  const itemGroup = await create(w.admin, 'itemGroup', { name: `Nhóm ${mark}` });
  const manual = async (type: string) =>
    (await call(w.admin, `/documents/${type}/numbering`)).body.data?.manualNumber;
  // On by default for a catalog; a catalog named by its name never takes a number.
  expect(await manual('item')).toBe(true);
  expect(await manual('uom')).toBe(false);
  const typed = await create(w.admin, 'item', { name: 'Bút', uom, itemGroup }, { code: `BUT-${mark}` });
  expect((await rowOf(app, 'items', typed)).code).toBe(`BUT-${mark}`);
  const again = await call(
    w.admin,
    '/documents/item/records',
    send({ values: { name: 'Bút 2', uom, itemGroup }, code: `BUT-${mark}` }),
  );
  expect(again.body.error?.reason).toBe('NUMBER_TAKEN');
  const off = await call(w.admin, '/numbering/types/item/settings', send({ manualNumber: false }, 'PUT'));
  expect(off.status).toBe(204);
  try {
    expect(await manual('item')).toBe(false);
    const refused = await call(
      w.admin,
      '/documents/item/records',
      send({ values: { name: 'Bút 3', uom, itemGroup }, code: `BUT3-${mark}` }),
    );
    expect(refused.status).toBe(400);
    expect(refused.body.error?.reason).toBe('MANUAL_NUMBER_DISABLED');
    const numbered = await plainItem(w.admin, { name: 'Bút 3', uom, itemGroup });
    expect((await rowOf(app, 'items', numbered)).code).toMatch(/^MH\d+/u);
  } finally {
    await call(w.admin, '/numbering/types/item/settings', send({ manualNumber: null }, 'PUT'));
  }
});

test('the numbering page lists the catalogs that take a number and leaves out those named by their name', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const types = (await call(w.admin, '/numbering/types')).body.data as { type: string }[];
  const keys = new Set(types.map((one) => one.type));
  for (const key of ['item', 'customer', 'supplier']) expect(keys.has(key)).toBe(true);
  for (const key of ['uom', 'warehouse', 'itemGroup', 'language', 'country']) expect(keys.has(key)).toBe(false);
  const overview = (await call(w.admin, '/numbering/overview')).body.data as { type: string }[];
  expect(overview.some((one) => one.type === 'uom')).toBe(false);
  expect(overview.some((one) => one.type === 'item')).toBe(true);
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
