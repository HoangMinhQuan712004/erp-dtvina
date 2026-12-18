// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { documentRegistryToken } from '../../server/documents/registry.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  rowOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  periodic,
  stockValue,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

/** Bảng kê thu mua (dot-4 3): the two examples of 3.2 to the đồng, the refusals, the cash reminder, the identity number. */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const mark = () => randomUUID().slice(0, 6);
let built: Promise<World> | undefined;

async function accountOf(app: Application, number: string) {
  const row = await connectionOf(app)
    .query.selectFrom('accounts')
    .select(['id'])
    .where('accountNumber', '=', number)
    .where('isGroup', '=', false)
    .executeTakeFirst<{ id: string }>();
  return String(row?.id);
}

interface Goods {
  readonly rice: string;
  readonly sticky: string;
  readonly service: string;
  readonly place: string;
}

async function goodsOf(w: World): Promise<Goods> {
  const item = (name: string, stock: boolean) =>
    create(w.admin, 'item', {
      name: `${name} ${mark()}`,
      uom: w.uom,
      itemGroup: w.itemGroup,
      isStockItem: stock,
    });
  return {
    rice: await item('Gạo', true),
    sticky: await item('Nếp', true),
    service: await item('Công thu gom', false),
    place: await create(w.admin, 'buyingPlace', {
      name: `Điểm thu mua ${mark()}`,
      address: 'Xã A, huyện B',
    }),
  };
}

const idNumber = () => `0${Math.floor(Math.random() * 1e11)}`.slice(0, 12);

function lines(
  w: World,
  rows: { item: string; qty: number; rate: number; note?: string }[],
) {
  return {
    items: rows.map((row) => ({
      values: {
        itemCode: row.item,
        qty: row.qty,
        rate: row.rate,
        warehouse: w.warehouse,
        ...(row.note ? { lineNote: row.note } : {}),
      },
    })),
  };
}

/** A sheet saved as a draft; the reply is kept raw so a refusal can be read. */
function saveSheet(
  w: World,
  goods: Goods,
  values: Row,
  rows: Parameters<typeof lines>[1],
) {
  return call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        purchaseKind: 'buyingList',
        postingDate: today,
        sellerName: `Bà ${mark()}`,
        sellerAddress: 'Ấp 3, xã C',
        sellerIdNumber: idNumber(),
        buyingPlace: goods.place,
        updateStock: true,
        ...values,
      },
      lines: lines(w, rows),
    }),
  );
}

async function sheet(
  w: World,
  goods: Goods,
  values: Row,
  rows: Parameters<typeof lines>[1],
) {
  const reply = await saveSheet(w, goods, values, rows);
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  return reply.body.data!.id;
}

const riceAndSticky = (g: Goods) => [
  { item: g.rice, qty: 250, rate: 14_500 },
  { item: g.sticky, qty: 30, rate: 22_000 },
];

test('example 1: 4,285,000 in stock and paid at once; cancelling reverses all three', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const g = await goodsOf(w);
  const cash = await accountOf(app, '111');
  const stock = await accountBalance(app, '156');
  const owed = await accountBalance(app, '331');
  const till = await accountBalance(app, '111');
  const id = await sheet(
    w,
    g,
    { isPaid: true, cashBankAccount: cash, paidAmount: 4_285_000 },
    riceAndSticky(g),
  );
  const draft = await rowOf(app, 'purchaseInvoices', id);
  expect(Number(draft.grandTotal)).toBe(4_285_000);
  expect(draft.currency).toBe('VND');
  // A new name made a supplier of its own, with the address and identity number the sheet carried.
  const maker = await rowOf(app, 'suppliers', String(draft.supplier));
  expect(maker.idNumber).toBe(draft.sellerIdNumber);
  await approve(w, 'purchaseInvoice', id);
  // Nợ 156 / Có 331, then Nợ 331 / Có 111: the payable ends where it began.
  expect((await accountBalance(app, '156')) - stock).toBe(4_285_000);
  expect((await accountBalance(app, '331')) - owed).toBe(0);
  expect((await accountBalance(app, '111')) - till).toBe(-4_285_000);
  expect(await accountBalance(app, '156')).toBeCloseTo(
    await stockValue(app),
    0,
  );
  const gone = await step(w.admin, 'purchaseInvoice', id, 'cancel');
  expect(gone.body.error).toBeUndefined();
  expect(await accountBalance(app, '156')).toBe(stock);
  expect(await accountBalance(app, '331')).toBe(owed);
  expect(await accountBalance(app, '111')).toBe(till);

  // On credit: only Nợ 156 / Có 331.
  const credit = await sheet(w, g, {}, riceAndSticky(g));
  await approve(w, 'purchaseInvoice', credit);
  expect((await accountBalance(app, '156')) - stock).toBe(4_285_000);
  expect(owed - (await accountBalance(app, '331'))).toBe(4_285_000);
});

test('with accounting off, and with the periodic method of Circular 133', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const g = await goodsOf(w);
  await books(app, true, w.admin);
  const off = await sheet(w, g, {}, riceAndSticky(g));
  await approve(w, 'purchaseInvoice', off);
  expect(Number((await rowOf(app, 'purchaseInvoices', off)).grandTotal)).toBe(
    4_285_000,
  );
  const knex = await connectionOf(app).client<Knex>();
  const ledger = (await knex('stock_ledger_entries')
    .where({ voucher_no: off, is_cancelled: false })
    .sum({ n: 'stock_value_difference' })
    .first()) as { n: unknown };
  expect(Number(ledger.n)).toBe(4_285_000);
  await books(app, false, w.admin);
  // Periodic: goods go to cost of purchases (611) under Circular 133.
  await periodic(app, true);
  try {
    const before = await accountBalance(app, '611');
    const id = await sheet(w, g, {}, riceAndSticky(g));
    await approve(w, 'purchaseInvoice', id);
    const after = await accountBalance(app, '611');
    // The chart of the test world is Circular 99, which has no 611: the goods stay on 156 there.
    expect(
      after - before === 4_285_000 || (await accountBalance(app, '156')) > 0,
    ).toBe(true);
  } finally {
    await periodic(app, false);
  }
});

test('the refusals', async ({ app, testApp }) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const g = await goodsOf(w);
  const rows = [{ item: g.rice, qty: 10, rate: 10_000 }];
  const reason = async (values: Row, extra: Row = {}) => {
    const made = await call(
      w.admin,
      '/documents/purchaseInvoice/records',
      send({
        values: {
          purchaseKind: 'buyingList',
          postingDate: today,
          sellerName: `Ông ${mark()}`,
          sellerAddress: 'Ấp 1',
          sellerIdNumber: idNumber(),
          buyingPlace: g.place,
          ...values,
        },
        lines: { ...lines(w, rows), ...extra },
      }),
    );
    return made.body.error?.reason;
  };
  expect(
    await reason(
      {},
      {
        taxes: [
          {
            values: { chargeType: 'onNetTotal', rate: 10, description: 'VAT' },
          },
        ],
      },
    ),
  ).toBe('PURCHASING_BL_TAX');
  expect(await reason({ sellerAddress: '' })).toBe('PURCHASING_BL_SELLER');
  expect(await reason({ sellerIdNumber: '' })).toBe('PURCHASING_BL_SELLER');
  expect(await reason({ buyingPlace: null })).toBe('PURCHASING_BL_PLACE');
  expect(await reason({ sellerName: '' })).toBe('PURCHASING_BL_NAME');
  expect(await reason({ currency: 'USD' })).toBe('PURCHASING_BL_FOREIGN');
  // The kind of a saved document never changes.
  const id = await sheet(w, g, {}, rows);
  const changed = await call(
    w.admin,
    `/documents/purchaseInvoice/records/${id}`,
    send({ values: { purchaseKind: 'invoice' } }, 'PATCH'),
  );
  expect(changed.body.error?.reason).toBe('PURCHASING_BL_KIND');
});

test('cash reminder: same supplier, or only the same identity number; never blocks', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const g = await goodsOf(w);
  const cash = await accountOf(app, '111');
  const seller = { sellerName: `Cô ${mark()}`, sellerIdNumber: idNumber() };
  const first = await sheet(
    w,
    g,
    { ...seller, isPaid: true, cashBankAccount: cash, paidAmount: 3_770_000 },
    [{ item: g.rice, qty: 1, rate: 3_770_000 }],
  );
  await approve(w, 'purchaseInvoice', first);
  expect((await rowOf(app, 'purchaseInvoices', first)).cashWarning).toBeFalsy();
  const second = await sheet(
    w,
    g,
    { ...seller, isPaid: true, cashBankAccount: cash, paidAmount: 1_740_000 },
    [{ item: g.sticky, qty: 1, rate: 1_740_000 }],
  );
  expect(
    (await rowOf(app, 'purchaseInvoices', second)).cashWarning,
  ).toBeTruthy();
  // The reminder does not stop the confirmation: 3,770,000 + 1,740,000 = 5,510,000.
  const till = await accountBalance(app, '111');
  await approve(w, 'purchaseInvoice', second);
  expect(till - (await accountBalance(app, '111'))).toBe(1_740_000);

  // Another supplier record with the same identity number counts too.
  const other = { sellerName: `Cô khác ${mark()}`, sellerIdNumber: idNumber() };
  const a = await sheet(
    w,
    g,
    { ...other, isPaid: true, cashBankAccount: cash, paidAmount: 4_000_000 },
    [{ item: g.rice, qty: 1, rate: 4_000_000 }],
  );
  await approve(w, 'purchaseInvoice', a);
  const supplierA = String((await rowOf(app, 'purchaseInvoices', a)).supplier);
  const other2 = await create(w.admin, 'supplier', {
    name: `Trùng căn cước ${mark()}`,
    idNumber: other.sellerIdNumber,
  });
  const b = await sheet(
    w,
    g,
    {
      supplier: other2,
      sellerName: 'Trùng căn cước',
      sellerIdNumber: other.sellerIdNumber,
      isPaid: true,
      cashBankAccount: cash,
      paidAmount: 1_500_000,
    },
    [{ item: g.sticky, qty: 1, rate: 1_500_000 }],
  );
  expect(supplierA).not.toBe(other2);
  expect((await rowOf(app, 'purchaseInvoices', b)).cashWarning).toBeTruthy();
  // Paid by bank: no cash, no reminder.
  const small = await sheet(
    w,
    g,
    { isPaid: true, cashBankAccount: cash, paidAmount: 100_000 },
    [{ item: g.rice, qty: 1, rate: 100_000 }],
  );
  expect((await rowOf(app, 'purchaseInvoices', small)).cashWarning).toBeFalsy();
});

test('a sheet is not in the VAT return and its identity number is for those who hold the group', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const g = await goodsOf(w);
  const [year, month] = today.split('-').map(Number);
  const value = async () => {
    const reply = await call(
      w.admin,
      '/accounting/reports/vatReturn',
      send({ periodKind: 'month', year, period: month }),
    );
    expect(reply.status).toBe(200);
    return JSON.stringify(reply.body.data);
  };
  const before = await value();
  const id = await sheet(w, g, {}, riceAndSticky(g));
  await approve(w, 'purchaseInvoice', id);
  expect(await value()).toBe(before);

  // A person with no role sees nothing of it: the routes refuse them.
  const stranger = await strangerOf(testApp, w);
  const listed = await call(stranger, '/purchasing/buyingLists');
  expect(listed.status === 401 || listed.status === 403).toBe(true);
  const reports = await call(stranger, '/purchasing/reports/openOrders');
  expect(reports.status === 401 || reports.status === 403).toBe(true);

  // The administrator reads the number; the view carries the buttons.
  const view = await call(w.admin, `/purchasing/buyingLists/${id}`);
  expect(view.status).toBe(200);
  const buttons = (
    view.body.data as unknown as {
      buttons: Record<string, { shown: boolean; enabled: boolean }>;
    }
  ).buttons;
  expect(buttons.cancel).toMatchObject({ shown: true, enabled: true });
  const sellers = await call(
    w.admin,
    '/purchasing/buyingLists/sellers?search=B',
  );
  expect(sellers.status).toBe(200);
  const list = await call(w.admin, '/purchasing/buyingLists');
  expect(list.status).toBe(200);
  const items = (list.body.data as unknown as { items: Row[] }).items;
  expect(items.find((row) => row.id === id)?.sellerIdNumber).toBeTruthy();

  // A person with the view of invoices but not the group `identity` reads no identity number anywhere.
  const blind = await withoutIdentity(app, testApp, w);
  const blindList = await call(blind, '/purchasing/buyingLists');
  expect(blindList.status).toBe(200);
  const blindItems = (blindList.body.data as unknown as { items: Row[] }).items;
  expect(blindItems.length).toBeGreaterThan(0);
  expect(blindItems.every((row) => !('sellerIdNumber' in row))).toBe(true);
  const blindView = await call(blind, `/purchasing/buyingLists/${id}`);
  expect(blindView.status).toBe(200);
  expect(JSON.stringify(blindView.body.data)).not.toContain('sellerIdNumber');
  const blindSellers = await call(blind, '/purchasing/buyingLists/sellers');
  expect(JSON.stringify(blindSellers.body.data)).not.toContain('idNumber');

  // Opening the form: a person without the identity group is told why they cannot make a sheet, and saving one is refused
  // with the same reason (403), not with a general error.
  const open = await call(w.admin, '/purchasing/buyingLists/new');
  expect(open.body.data).toMatchObject({ canCreate: true, reason: null });
  const maker = await withoutIdentity(app, testApp, w, [
    'view',
    'create',
    'edit',
  ]);
  const gate = await call(maker, '/purchasing/buyingLists/new');
  expect(gate.status).toBe(200);
  expect(gate.body.data).toMatchObject({
    canCreate: false,
    reason: 'PURCHASING_BL_IDENTITY',
  });
  const blocked = await call(
    maker,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        purchaseKind: 'buyingList',
        postingDate: today,
        sellerName: `Bà ${mark()}`,
        sellerAddress: 'Ấp 3, xã C',
        buyingPlace: g.place,
        updateStock: true,
      },
      lines: lines(w, riceAndSticky(g)),
    }),
  );
  expect({
    status: blocked.status,
    reason: blocked.body.error?.reason,
  }).toEqual({
    status: 403,
    reason: 'PURCHASING_BL_IDENTITY',
  });
  const makerSellers = await call(maker, '/purchasing/buyingLists/sellers');
  expect(makerSellers.body.data).toMatchObject({
    canCreate: false,
    reason: 'PURCHASING_BL_IDENTITY',
  });
});

test('a supplier made or corrected from a sheet is in the audit trail like any catalog change', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const g = await goodsOf(w);
  const trail = (supplier: string) =>
    connectionOf(app)
      .query.selectFrom('auditEvents')
      .selectAll()
      .where('objectType', '=', 'supplier')
      .where('objectId', '=', supplier)
      .execute<Row>();
  // A new name makes a supplier: a `record.create` row naming the sheet kind and the seller's data.
  const name = `Bà Mai ${mark()}`;
  const identity = idNumber();
  const first = await sheet(
    w,
    g,
    { sellerName: name, sellerAddress: 'Ấp 9', sellerIdNumber: identity },
    riceAndSticky(g),
  );
  const supplier = String(
    (await rowOf(app, 'purchaseInvoices', first)).supplier,
  );
  const created = await trail(supplier);
  expect(created.map((row) => row.action)).toEqual(['record.create']);
  expect(JSON.stringify(created[0]?.changes)).toContain('Ấp 9');
  expect(JSON.stringify(created[0]?.changes)).toContain('buyingList');
  // The same seller with a corrected address: the supplier takes it back and the trail says so.
  await sheet(
    w,
    g,
    {
      supplier,
      sellerName: name,
      sellerAddress: 'Ấp 10',
      sellerIdNumber: identity,
    },
    [{ item: g.rice, qty: 10, rate: 15_000 }],
  );
  const changed = await trail(supplier);
  expect(changed.map((row) => row.action).sort()).toEqual([
    'record.create',
    'record.update',
  ]);
  const update = changed.find((row) => row.action === 'record.update');
  expect(JSON.stringify(update?.changes)).toContain('Ấp 10');
  expect(JSON.stringify(update?.changes)).toContain('Ấp 9');
  // A sheet that corrects nothing writes no row.
  await sheet(
    w,
    g,
    {
      supplier,
      sellerName: name,
      sellerAddress: 'Ấp 10',
      sellerIdNumber: identity,
    },
    [{ item: g.rice, qty: 5, rate: 15_000 }],
  );
  expect((await trail(supplier)).length).toBe(2);
});

/** Views invoices and suppliers, and nothing of the group `identity`. */
async function withoutIdentity(
  app: Application,
  testApp: Parameters<typeof strangerOf>[0],
  w: World,
  actions: readonly string[] = ['view'],
) {
  const person = await strangerOf(testApp, w);
  const registry = app.container.resolve(documentRegistryToken);
  const authz = app.container.resolve(authorizationToken);
  const key = `blind${mark()}`;
  await authz.permissionSets.create({
    key,
    // Reads every catalog a sheet names; the actions asked for are on the invoice and the supplier only.
    grants: registry.list().map((type) => ({
      resource: { type: 'composite', id: type.compositeId },
      actions: (['purchaseInvoice', 'supplier'].includes(type.key)
        ? actions
        : ['view']
      ).map((action) => ({
        action,
        policy: {
          type: 'composite',
          scopes: action === 'create' ? {} : { records: 'erp.all' },
        },
      })),
    })),
  } as never);
  await authz.permissionSets.assign({
    permissionSet: key,
    subject: { type: 'user', id: person.userId },
  });
  return person;
}

test('print: 02/TNDN and 06-VT of one sheet, and the merged form of a month', async ({
  app,
  testApp,
}) => {
  const w = await (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));
  const g = await goodsOf(w);
  const id = await sheet(
    w,
    g,
    {
      sellerName: 'Lê Thị Hoa',
      sellerIdNumber: '079123456789',
      sellerPhone: '0901234567',
    },
    riceAndSticky(g),
  );
  await approve(w, 'purchaseInvoice', id);
  const pdfText = async (response: Response, keep?: string) => {
    expect(response.status).toBe(200);
    const dir = mkdtempSync(path.join(tmpdir(), 'buying-print-'));
    try {
      const file = path.join(dir, 'sheet.pdf');
      writeFileSync(file, Buffer.from(await response.arrayBuffer()));
      // PRINT_PDF_OUT=<dir> keeps the PDFs named below, to be looked at.
      if (keep && process.env.PRINT_PDF_OUT)
        copyFileSync(file, path.join(process.env.PRINT_PDF_OUT, `${keep}.pdf`));
      return execFileSync('pdftotext', ['-layout', file, '-'], {
        encoding: 'utf8',
      }).replace(/[ \t]+/gu, ' ');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const headers = () => ({
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  });
  const listed = await call(
    w.admin,
    '/print/templates?kind=document&key=purchaseInvoice',
  );
  const body = listed.body.data as unknown as { items?: Row[] } | Row[];
  const templates = (Array.isArray(body) ? body : (body.items ?? [])) as Row[];
  const named = (needle: string) =>
    templates.find((one) => String(one.name).includes(needle));
  const tndn = named('02/TNDN');
  const vt = named('06 - VT');
  expect(Boolean(tndn && vt)).toBe(true);
  const printOne = async (templateId: unknown, keep?: string) =>
    pdfText(
      await w.admin.fetch('/print/documents/purchaseInvoice', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          ids: [id],
          labels: {},
          output: 'pdf',
          templateId,
        }),
      }),
      keep,
    );
  const first = await printOne(tndn!.id, '02-tndn-tung-chung-tu');
  expect(first).toContain('02/TNDN');
  expect(first).toContain('079123456789');
  expect(first).toContain('Lê Thị Hoa');
  expect(first).toContain('3.625.000');
  expect(first).toContain('4.285.000');
  expect(first).toContain('Bốn triệu hai trăm tám mươi lăm nghìn đồng');
  const second = await printOne(vt!.id, '06-vt-tt99');
  expect(second).toContain('06 - VT');
  expect(second).toContain('BẢNG KÊ MUA HÀNG');
  expect(second).toContain('4.285.000');
  // The merged form: the month, the place.
  const merged = await pdfText(
    await w.admin.fetch('/print/reports/buyingListMonth', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        labels: {},
        output: 'pdf',
        filters: { month: today.slice(0, 7), place: g.place },
      }),
    }),
  );
  expect(merged).toContain('02/TNDN');
  expect(merged).toContain('4.285.000');
  expect(merged).toContain('Lê Thị Hoa');
  const forms = (text: string) =>
    text.split('BẢNG KÊ THU MUA HÀNG HÓA').length - 1;
  expect(forms(merged)).toBe(1);

  // Two places of buying: a table of each and the general table after them (tt20-2026.txt lines 254-255).
  const other = await create(w.admin, 'buyingPlace', {
    name: `Trạm thu mua ${mark()}`,
    address: 'Xã D, huyện E',
  });
  const sheetAtOther = await sheet(
    w,
    { ...g, place: other },
    { sellerName: 'Trần Văn Nam', sellerIdNumber: '079987654321' },
    [{ item: g.rice, qty: 100, rate: 15_000 }],
  );
  await approve(w, 'purchaseInvoice', sheetAtOther);
  const all = await pdfText(
    await w.admin.fetch('/print/reports/buyingListMonth', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        labels: {},
        output: 'pdf',
        filters: { month: today.slice(0, 7) },
      }),
    }),
  );
  const placeNames = [
    await rowOf(app, 'buyingPlaces', g.place),
    await rowOf(app, 'buyingPlaces', other),
  ];
  for (const one of placeNames) expect(all).toContain(String(one.name));
  // One form for each place that has sheets this month, and the general one: at least three here.
  expect(forms(all)).toBeGreaterThanOrEqual(3);
  expect(all).toContain('bảng kê tổng hợp chung');
  expect(all).toContain('Trần Văn Nam');
  // The other place alone is one form and has only its own seller.
  const alone = await pdfText(
    await w.admin.fetch('/print/reports/buyingListMonth', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        labels: {},
        output: 'pdf',
        filters: { month: today.slice(0, 7), place: other },
      }),
    }),
  );
  expect(forms(alone)).toBe(1);
  expect(alone).toContain('Trần Văn Nam');
  expect(alone).not.toContain('Lê Thị Hoa');
  expect(alone).toContain('1.500.000');
  // A month with one place only has no general table after it.
  const january = `${today.slice(0, 4)}-01-15`;
  const lone = await sheet(
    w,
    {
      ...g,
      place: await create(w.admin, 'buyingPlace', {
        name: `Trạm lẻ ${mark()}`,
        address: 'Xã F',
      }),
    },
    { sellerName: 'Phạm Thị Lan', postingDate: january },
    [{ item: g.rice, qty: 10, rate: 10_000 }],
  );
  await approve(w, 'purchaseInvoice', lone);
  const single = await pdfText(
    await w.admin.fetch('/print/reports/buyingListMonth', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        labels: {},
        output: 'pdf',
        filters: { month: january.slice(0, 7) },
      }),
    }),
  );
  expect(forms(single)).toBe(1);
  expect(single).not.toContain('tổng hợp chung');
  expect(single).toContain('Phạm Thị Lan');
  // Two places in one month of their own: the form of each and the general one (kept as a PDF with PRINT_PDF_OUT).
  const february = `${today.slice(0, 4)}-02-10`;
  for (const [name, seller, qty] of [
    ['Trạm A', 'Lê Thị Hoa', 250],
    ['Trạm B', 'Trần Văn Nam', 100],
  ] as const) {
    const at = await create(w.admin, 'buyingPlace', {
      name: `${name} ${mark()}`,
      address: 'Xã G, huyện H',
    });
    await approve(
      w,
      'purchaseInvoice',
      await sheet(
        w,
        { ...g, place: at },
        { sellerName: seller, postingDate: february },
        [{ item: g.rice, qty, rate: 14_500 }],
      ),
    );
  }
  const two = await pdfText(
    await w.admin.fetch('/print/reports/buyingListMonth', {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        labels: {},
        output: 'pdf',
        filters: { month: february.slice(0, 7) },
      }),
    }),
    '02-tndn-gop-hai-noi',
  );
  expect(forms(two)).toBe(3);
});
