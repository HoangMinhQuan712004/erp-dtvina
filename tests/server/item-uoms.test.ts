// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { factorOf, priceOf } from '../../server/catalogs/uom.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  glOf,
  send,
  step,
  type Row,
  type Session,
  enableLegacyMethods,
} from './accounting-fx-world.js';

/**
 * Units of measure (docs/design/mua-hang-fields/dot-0-nen.md, mục 1): the order a factor is found in, the conversion table of an
 * item and the common one, a stock entry written in another unit, and the price of an item by unit.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
test.beforeEach(({ app }) => {
  enableLegacyMethods(app);
});

interface World {
  admin: Session;
  chai: string;
  thung: string;
  loc: string;
  ta: string;
  itemGroup: string;
  warehouse: string;
  other: string;
}

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
const mark = randomUUID().slice(0, 6);
let built: Promise<World> | undefined;

function world(testApp: Parameters<typeof signIn>[0]): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (
        await call(
          admin,
          '/accounting/charts/load',
          send({ template: 'vn_tt99_2025' }),
        )
      ).status,
    ).toBe(200);
    const year = Number(today.slice(0, 4));
    await create(admin, 'fiscalYear', {
      name: String(year),
      yearStartDate: `${year}-01-01`,
      yearEndDate: `${year}-12-31`,
    });
    return {
      admin,
      chai: await create(admin, 'uom', {
        name: `Chai ${mark}`,
        wholeNumber: true,
      }),
      thung: await create(admin, 'uom', { name: `Thùng ${mark}` }),
      loc: await create(admin, 'uom', { name: `Lốc ${mark}` }),
      ta: await create(admin, 'uom', { name: `Tá ${mark}` }),
      itemGroup: await create(admin, 'itemGroup', { name: `Nhóm ${mark}` }),
      warehouse: await create(admin, 'warehouse', { name: `Kho A ${mark}` }),
      other: await create(admin, 'warehouse', { name: `Kho B ${mark}` }),
    };
  })();
  return built;
}

const itemValues = (w: World) => ({
  name: `Nước ${randomUUID().slice(0, 8)}`,
  uom: w.chai,
  itemGroup: w.itemGroup,
});

const uomLines = (rows: readonly (readonly [string, number])[]) => ({
  lines: {
    uoms: rows.map(([uom, conversionFactor]) => ({
      values: { uom, conversionFactor },
    })),
  },
});

/** An item kept in bottles, a case of 24. */
const boxed = (w: World) =>
  create(w.admin, 'item', itemValues(w), uomLines([[w.thung, 24]]));

const entry = (
  w: World,
  type: 'receipt' | 'issue' | 'transfer',
  items: Row[],
) =>
  call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: `stock-entry-type-${type}`,
        postingDate: today,
      },
      lines: { items: items.map((values) => ({ values })) },
    }),
  );

const approve = async (w: World, id: string) => {
  const reply = await step(w.admin, 'stockEntry', id, 'submit');
  expect([reply.status, reply.body.error]).toEqual([200, undefined]);
};

async function lines(app: Application, id: string): Promise<Row[]> {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('stock_entry_items')
    .where({ document_id: id })
    .orderBy('sort')) as Row[];
}

async function ledger(app: Application, id: string): Promise<Row[]> {
  const knex = await connectionOf(app).client<Knex>();
  return (await knex('stock_ledger_entries')
    .where({ voucher_no: id, is_cancelled: false })
    .orderBy('seq')) as Row[];
}

const conversion = (w: World, fromUom: string, toUom: string, factor: number) =>
  call(w.admin, '/documents/uom/conversions', send({ fromUom, toUom, factor }));

const patch = (body: unknown) => ({ ...send(body), method: 'PATCH' });
const remove = () => ({ ...send(undefined), method: 'DELETE' });

test('a factor is the stock unit, the item’s own row, the common table one way or the other, else a refusal', async ({
  testApp,
  connection,
}) => {
  const w = await world(testApp);
  expect((await conversion(w, w.loc, w.chai, 6)).status).toBe(201);
  expect((await conversion(w, w.thung, w.chai, 20)).status).toBe(201);
  const item = await boxed(w);

  await expect(factorOf(connection, item, w.chai)).resolves.toEqual({
    stockUom: w.chai,
    factor: 1,
  });
  // The item's 24 wins over the common 20.
  await expect(factorOf(connection, item, w.thung)).resolves.toMatchObject({
    factor: 24,
  });
  await expect(factorOf(connection, item, w.loc)).resolves.toMatchObject({
    factor: 6,
  });
  await expect(factorOf(connection, item, w.ta)).rejects.toMatchObject({
    reason: 'ITEM_UOM_NOT_FOUND',
  });

  // Stock kept in packs: the common row "pack = 6 bottles" read the other way round.
  const packed = await create(w.admin, 'item', {
    ...itemValues(w),
    uom: w.loc,
  });
  expect((await factorOf(connection, packed, w.chai)).factor).toBeCloseTo(
    1 / 6,
    9,
  );

  const units = await call(w.admin, `/documents/item/units?ids=${item}`);
  expect(units.status).toBe(200);
  expect(
    (
      (units.body.data as unknown as Record<string, { units: unknown }>)[item]
        .units as { uom: string; factor: number; source: string }[]
    ).map((u) => [u.uom, u.factor, u.source]),
  ).toEqual([
    [w.chai, 1, 'stock'],
    [w.thung, 24, 'item'],
    [w.loc, 6, 'common'],
  ]);
});

test('the common table keeps one row per pair; its paths need the unit’s permissions', async ({
  testApp,
}) => {
  const w = await world(testApp);
  const made = await conversion(w, w.ta, w.chai, 12);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;

  for (const [from, to] of [
    [w.ta, w.chai],
    [w.chai, w.ta],
  ]) {
    const again = await conversion(w, from, to, 3);
    expect(again.status).toBe(409);
    expect(again.body.error?.reason).toBe('UOM_CONVERSION_DUPLICATE');
  }
  expect((await conversion(w, w.ta, w.ta, 3)).body.error?.reason).toBe(
    'UOM_CONVERSION_SAME',
  );
  expect((await conversion(w, w.ta, w.loc, 0)).status).toBe(400);

  const changed = await call(
    w.admin,
    `/documents/uom/conversions/${id}`,
    patch({ factor: 13 }),
  );
  expect(changed.body.data).toMatchObject({ factor: 13 });
  const listed = await call(
    w.admin,
    `/documents/uom/conversions?uom=${w.chai}`,
  );
  expect(listed.status).toBe(200);
  expect(
    (listed.body.data as unknown as { id: string }[]).map((row) => row.id),
  ).toContain(id);

  expect(
    (await anonymous(testApp, `/documents/uom/conversions?uom=${w.chai}`))
      .status,
  ).toBe(401);
  const username = `khongquyendvt${mark}`;
  const account = {
    name: username,
    username,
    email: `${username}@example.com`,
    password: 'Member-test-123!',
  };
  expect((await call(w.admin, '/users', send(account))).status).toBe(201);
  const member = await signIn(testApp, {
    username,
    password: 'Member-test-123!',
  });
  expect(
    (await call(member, `/documents/uom/conversions?uom=${w.chai}`)).status,
  ).toBe(403);
  expect(
    (
      await call(
        member,
        '/documents/uom/conversions',
        send({ fromUom: w.ta, toUom: w.loc, factor: 2 }),
      )
    ).status,
  ).toBe(403);
  expect(
    (await call(member, `/documents/uom/conversions/${id}`, remove())).status,
  ).toBe(403);
  expect(
    (await call(member, `/documents/item/units?ids=${await boxed(w)}`)).status,
  ).toBe(403);

  expect(
    (await call(w.admin, `/documents/uom/conversions/${id}`, remove())).status,
  ).toBe(200);
});

test('the conversion table of an item refuses the stock unit, a unit twice and a purchase unit with no factor', async ({
  testApp,
}) => {
  const w = await world(testApp);
  const refused = async (
    values: Row,
    rows: readonly (readonly [string, number])[],
  ) =>
    (
      await call(
        w.admin,
        '/documents/item/records',
        send({
          values: { ...itemValues(w), ...values },
          code: `U-${randomUUID().slice(0, 12)}`,
          ...uomLines(rows),
        }),
      )
    ).body.error?.reason;
  await expect(refused({}, [[w.chai, 1]])).resolves.toBe('ITEM_UOM_STOCK');
  await expect(
    refused({}, [
      [w.thung, 24],
      [w.thung, 12],
    ]),
  ).resolves.toBe('ITEM_UOM_DUPLICATE');
  await expect(refused({}, [[w.thung, 0]])).resolves.toBeDefined();
  await expect(refused({ purchaseUom: w.ta }, [[w.thung, 24]])).resolves.toBe(
    'ITEM_PURCHASE_UOM',
  );

  await create(
    w.admin,
    'item',
    { ...itemValues(w), purchaseUom: w.thung },
    uomLines([[w.thung, 24]]),
  );

  // The stock unit is locked once another unit is counted in it.
  const item = await boxed(w);
  const moved = await call(
    w.admin,
    `/documents/item/records/${item}`,
    patch({ values: { uom: w.loc } }),
  );
  expect(moved.body.error?.reason).toBe('ACCOUNTING_STOCK_ITEM_LOCKED');
});

test('ten cases received are 240 bottles worth what the lines say, and a changed factor leaves old vouchers alone', async ({
  testApp,
  app,
}) => {
  const w = await world(testApp);
  const item = await boxed(w);
  // Ten cases at 100,000 a case: the rate is kept per bottle.
  const made = await entry(w, 'receipt', [
    {
      itemCode: item,
      qty: 10,
      uom: w.thung,
      tWarehouse: w.warehouse,
      basicRate: 4166.6666667,
    },
  ]);
  expect(made.status).toBe(201);
  const id = made.body.data!.id;
  const [line] = await lines(app, id);
  expect(Number(line.transfer_qty)).toBe(240);
  expect(Number(line.conversion_factor)).toBe(24);
  expect(Number(line.amount)).toBe(1_000_000);

  // The factor was captured at the first save: a later change of the item's table does not move the draft or the books.
  const patched = await call(
    w.admin,
    `/documents/item/records/${item}`,
    patch(uomLines([[w.thung, 30]])),
  );
  expect(patched.status).toBe(200);
  await approve(w, id);
  const [row] = await ledger(app, id);
  expect(Number(row.actual_qty)).toBe(240);
  expect(Number(row.stock_value_difference)).toBe(1_000_000);
  const gl = (await glOf(app, id)) as Row[];
  expect(gl.reduce((all, one) => all + Number(one.debit ?? 0), 0)).toBe(
    1_000_000,
  );
  expect(gl.reduce((all, one) => all + Number(one.credit ?? 0), 0)).toBe(
    1_000_000,
  );

  // One case issued at the new factor is 30 bottles; a whole-number stock unit takes no part of a bottle.
  const issued = await entry(w, 'issue', [
    { itemCode: item, qty: 1, uom: w.thung, sWarehouse: w.warehouse },
  ]);
  expect(issued.status).toBe(201);
  expect(Number((await lines(app, issued.body.data!.id))[0].transfer_qty)).toBe(
    30,
  );
  await approve(w, issued.body.data!.id);
  expect(Number((await ledger(app, issued.body.data!.id))[0].actual_qty)).toBe(
    -30,
  );

  const half = await entry(w, 'issue', [
    { itemCode: item, qty: 0.01, uom: w.thung, sWarehouse: w.warehouse },
  ]);
  expect(half.body.error?.reason).toBe('ITEM_UOM_FRACTION');
  const unknown = await entry(w, 'issue', [
    { itemCode: item, qty: 1, uom: w.ta, sWarehouse: w.other },
  ]);
  expect(unknown.body.error?.reason).toBe('ITEM_UOM_NOT_FOUND');
});

test('a price is the line of the unit, else the stock unit’s price times the factor', async ({
  testApp,
  connection,
}) => {
  const w = await world(testApp);
  const item = await boxed(w);
  const list = (rows: Row[]) =>
    call(
      w.admin,
      '/documents/priceList/records',
      send({
        values: { name: `Giá ${randomUUID().slice(0, 8)}`, selling: true },
        lines: { items: rows.map((values) => ({ values })) },
      }),
    );
  const byStock = await list([{ item, price: 5000 }]);
  expect([byStock.status, byStock.body.error]).toEqual([201, undefined]);
  await expect(
    priceOf(connection, byStock.body.data!.id, item, w.thung),
  ).resolves.toBe(120000);
  await expect(
    priceOf(connection, byStock.body.data!.id, item, w.ta),
  ).resolves.toBeNull();

  const both = await list([
    { item, price: 5000 },
    { item, uom: w.thung, price: 110000 },
  ]);
  expect(both.status).toBe(201);
  await expect(
    priceOf(connection, both.body.data!.id, item, w.thung),
  ).resolves.toBe(110000);
  await expect(
    priceOf(connection, both.body.data!.id, item, w.chai),
  ).resolves.toBe(5000);

  const twice = await list([
    { item, price: 5000 },
    { item, uom: w.chai, price: 6000 },
  ]);
  expect(twice.body.error?.reason).toBe('DUPLICATE_LINE');
});
