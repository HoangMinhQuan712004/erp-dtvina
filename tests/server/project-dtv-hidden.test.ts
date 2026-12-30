// @vitest-environment node
import { randomUUID } from 'node:crypto';

import type { Application } from '@nocobase/app-server/application';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';
import ExcelJS from 'exceljs';

import { closedBy } from '../../server/features/closed.js';
import { PROJECT_CEILING } from '../../server/features/project.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  TODAY,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import {
  DTV_CONFIG,
  dtvWorld,
  ISSUE,
  issued,
  newCustomer,
  newItem,
  newSupplier,
  ordered,
  personWith,
  RECEIPT,
  received,
  slipRow,
  sold,
  type DtvWorld,
} from './project-dtv-world.js';

/**
 * What DT Vina does not show (docs/superpowers/plans/2026-12-28-dtv-dot-0-nen.md, Task 6): the five papers of the core the
 * slips stand in for are closed, the vouchers the server writes behind a slip are never met as papers of their own, and
 * every figure that names one names the slip.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: DTV_CONFIG,
});

const CLOSED = [
  'deliveryNote',
  'salesInvoice',
  'purchaseReceipt',
  'purchaseInvoice',
  'manufactureConsumption',
];

let built: Promise<DtvWorld> | undefined;
const world = (
  app: Application,
  testApp: Parameters<typeof dtvWorld>[1],
): Promise<DtvWorld> => (built ??= dtvWorld(app, testApp));

const read = async (session: Session, path: string): Promise<unknown> => {
  const reply = await call(session, path);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data;
};

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Every string of an answer: a closed type named anywhere in it is found, whatever the shape. */
function strings(value: unknown, out = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    out.add(value);
    // SQLite keeps a JSON column as text, PostgreSQL answers it parsed.
    if (/^\s*[[{]/u.test(value)) strings(parsed(value), out);
  } else if (value && typeof value === 'object')
    for (const inner of Object.values(value)) strings(inner, out);
  return out;
}

/** What must not be met in an answer: a closed type, or a voucher the server wrote by itself. */
const closedIn = (value: unknown, ids: readonly string[] = []): string[] => {
  const found = strings(value);
  return [...CLOSED, ...ids].filter((word) => found.has(word));
};

/** Where in an answer a value stands. */
const pathsTo = (value: unknown, wanted: string, path = ''): string[] =>
  value === wanted
    ? [path]
    : value && typeof value === 'object'
      ? Object.entries(value).flatMap(([key, inner]) =>
          pathsTo(inner, wanted, `${path}/${key}`),
        )
      : [];

const refused = (reply: Reply) => [reply.status, reply.body.error?.reason];

async function bought(app: Application, w: DtvWorld, qty = 10, rate = 1000) {
  const item = await newItem(w);
  const supplier = await newSupplier(w);
  const order = await ordered(app, w, supplier, [
    { itemCode: item, qty, rate },
  ]);
  const slip = await received(w, [{ itemId: item, qty }], order);
  const row = await slipRow(app, slip);
  return {
    item,
    supplier,
    order,
    slip,
    number: String(row.number),
    hidden: String(row.hidden_id),
  };
}

async function delivered(app: Application, w: DtvWorld) {
  const item = await newItem(w);
  await received(w, [{ itemId: item, qty: 10, rate: 1000 }]);
  const customer = await newCustomer(w);
  const order = await sold(app, w, customer, [
    { itemCode: item, qty: 4, rate: 2000 },
  ]);
  const slip = await issued(w, [{ itemId: item, qty: 4 }], order);
  const row = await slipRow(app, slip, ISSUE);
  return {
    item,
    customer,
    order,
    slip,
    number: String(row.number),
    hidden: String(row.hidden_id),
  };
}

test('năm loại giấy của lõi đóng hẳn: đọc hay ghi đều 404', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  for (const type of CLOSED) {
    expect([
      type,
      ...refused(await call(w.admin, `/documents/${type}/records`)),
    ]).toEqual([type, 404, 'FEATURE_OFF']);
    expect([
      type,
      ...refused(
        await call(w.admin, `/documents/${type}/records`, send({ values: {} })),
      ),
    ]).toEqual([type, 404, 'FEATURE_OFF']);
  }
});

test('năm loại đã đóng không có trong tìm kiếm, quyền, Excel, mẫu in, đánh số', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { number, hidden } = await bought(app, w);
  for (const path of [
    '/documents',
    '/erp/permissions/catalog',
    '/excel/types',
    '/print/targets',
    '/numbering/types',
    `/search?q=${number}`,
  ]) {
    const data = await read(w.admin, path);
    expect([path, closedIn(data, [hidden])]).toEqual([path, []]);
  }
  // The slips are there in their place.
  expect(strings(await read(w.admin, `/search?q=${number}`))).toContain(
    RECEIPT,
  );
});

test('nợ nhà cung cấp gọi đúng số phiếu nhập, và ai xem được phiếu nhập thì thấy nợ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { supplier, number, hidden, item } = await bought(app, w);
  const debts = async (session: Session) =>
    (await read(
      session,
      `/purchasing/payables?view=invoice&supplier=${supplier}`,
    )) as { rows: Row[]; totals: Row };
  const mine = await debts(w.admin);
  expect(mine.rows).toMatchObject([
    { voucherId: hidden, number, outstanding: 11000, grandTotal: 11000 },
  ]);
  expect(Number(mine.totals.debt ?? 0)).toBeGreaterThan(0);

  const buyer = await personWith(app, testApp, w, {
    [RECEIPT]: ['view', 'group.cost.view'],
    purchaseOrder: ['view', 'group.cost.view'],
    supplier: ['view'],
    'settings:purchasing.reports': ['view'],
  });
  expect((await debts(buyer)).rows).toMatchObject([
    { voucherId: hidden, number, outstanding: 11000 },
  ]);
  const page = (await read(
    buyer,
    `/purchasing/suppliers/${supplier}/overview`,
  )) as { counts?: Row };
  expect(strings(page)).toContain(number);
  const items = (await read(
    buyer,
    `/purchasing/suppliers/${supplier}/items/${item}`,
  )) as object;
  expect(strings(items)).toContain(number);

  // Someone who reads orders and not the slips sees no slip through the figures either.
  const other = await personWith(app, testApp, w, {
    purchaseOrder: ['view', 'group.cost.view'],
    supplier: ['view'],
    'settings:purchasing.reports': ['view'],
  });
  expect((await debts(other)).rows).toEqual([]);
});

test('nợ khách, giấy tờ của khách và hàng đã bán gọi đúng số phiếu xuất', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { customer, number, hidden, item } = await delivered(app, w);
  const rights = {
    [ISSUE]: ['view', 'group.price.view'],
    salesOrder: ['view', 'group.price.view'],
    customer: ['view'],
    'settings:sales.reports': ['view'],
  };
  const seller = await personWith(app, testApp, w, rights);
  for (const session of [w.admin, seller]) {
    const debts = (await read(
      session,
      `/sales/receivables?view=invoice&customer=${customer}`,
    )) as Row;
    expect(strings(debts)).toContain(number);
    expect(JSON.stringify(debts)).toContain('8000');
    const papers = (await read(
      session,
      `/sales/customers/${customer}/papers`,
    )) as { rows: Row[] };
    expect(papers.rows).toContainEqual(
      expect.objectContaining({ record: hidden, number, amount: 8000 }),
    );
    const goods = (await read(
      session,
      `/sales/customers/${customer}/soldItems`,
    )) as { rows: Row[] };
    expect(goods.rows).toMatchObject([{ item, qty: 4, value: 8000 }]);
  }
  const { [ISSUE]: _, ...withoutSlips } = rights;
  const other = await personWith(app, testApp, w, withoutSlips);
  const papers = await read(other, `/sales/customers/${customer}/papers`);
  expect(strings(papers)).not.toContain(number);
});

test('đã đặt, chưa xuất kho: cộng cả khách có đơn mà chưa có nợ', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const totals = async (session: Session, query = '') =>
    ((await read(session, `/sales/receivables${query}`)) as { totals: Row })
      .totals;
  // Somebody who owes, so that the order below is what the box would miss.
  await delivered(app, w);
  const before = await totals(w.admin);
  const customer = await newCustomer(w);
  await sold(app, w, customer, [
    { itemCode: await newItem(w), qty: 10, rate: 1000 },
  ]);
  // Only this box moves: the debt and the number of customers who owe stay.
  expect(await totals(w.admin)).toEqual({
    ...before,
    unbilled: Number(before.unbilled) + 10_000,
  });
  // Under a filter it is of the customers listed, as in the core.
  expect(await totals(w.admin, `?customer=${customer}`)).toMatchObject({
    unbilled: 0,
    customers: 0,
  });
  // Who reads only their own orders is not told of the others'.
  const seller = await personWith(app, testApp, w, {
    'salesOrder@personal': ['view', 'group.price.view'],
    'settings:sales.reports': ['view'],
  });
  expect((await totals(seller)).unbilled).toBe(0);
});

test('phiếu nhập không có nhà cung cấp không hiện thành một phiếu kho riêng', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const slip = await received(w, [{ itemId: item, qty: 5, rate: 1000 }]);
  const row = await slipRow(app, slip);
  const hidden = String(row.hidden_id);
  expect(row.hidden_type).toBe('stockEntry');
  // A stock paper somebody writes by hand stays in its list.
  const own = await create(
    w.admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-receipt', postingDate: TODAY },
    {
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 1,
              tWarehouse: w.warehouse,
              basicRate: 1000,
            },
          },
        ],
      },
    },
  );
  const list = strings(
    await read(w.admin, '/documents/stockEntry/records?limit=100'),
  );
  expect([list.has(own), list.has(hidden)]).toEqual([true, false]);
  expect(
    (await call(w.admin, `/documents/stockEntry/records/${hidden}`)).status,
  ).toBe(404);
  expect(
    (await step(w.admin, 'stockEntry', hidden, 'cancel')).status,
  ).toBeGreaterThanOrEqual(400);
  const found = strings(await read(w.admin, `/search?q=${String(row.number)}`));
  expect([found.has(slip), found.has(hidden)]).toEqual([true, false]);
  // The stock ledger names the slip.
  const ledger = (await read(
    w.admin,
    `/stock/reports/ledger?item=${item}&limit=50`,
  )) as { rows: Row[] };
  expect(ledger.rows).toMatchObject([
    { voucherNo: hidden, voucherNumber: row.number, inQty: 5 },
  ]);
  // Cancelled through its slip, it goes with it and still is no paper of the stock entries.
  expect((await step(w.admin, RECEIPT, slip, 'cancel')).status).toBe(200);
  const knex = await connectionOf(app).client<Knex>();
  expect(
    ((await knex('stock_entries').where({ id: hidden }).first()) as Row).status,
  ).toBe('cancelled');
  expect(
    strings(
      await read(
        w.admin,
        '/documents/stockEntry/records?limit=100&includeCancelled=true',
      ),
    ).has(hidden),
  ).toBe(false);
});

test('từ một chứng từ ẩn tìm ra phiếu của nó, chỉ cho người xem được phiếu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { slip, hidden } = await bought(app, w);
  const at = (type: string, id: string) =>
    `/dtv/goods/slipOf?type=${type}&id=${id}`;
  expect(await read(w.admin, at('purchaseInvoice', hidden))).toEqual({
    type: RECEIPT,
    id: slip,
  });
  // The type is part of the question: an id of another type finds nothing.
  expect(await read(w.admin, at('salesInvoice', hidden))).toBeNull();
  const stranger = await personWith(app, testApp, w, { item: ['view'] });
  expect(await read(stranger, at('purchaseInvoice', hidden))).toBeNull();
});

test('chứng từ liên quan của đơn là phiếu, không phải hóa đơn ngầm; nhật ký cũng gọi số phiếu', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const one = await bought(app, w);
  const two = await delivered(app, w);
  for (const [type, x] of [
    ['purchaseOrder', one],
    ['salesOrder', two],
  ] as const) {
    const page = (await read(
      w.admin,
      `/documents/${type}/records/${x.order.id}/page`,
    )) as { related: { ancestors: unknown[]; descendants: unknown[] } };
    // Not even as "a paper you may not see". The progress of the order keeps the core's names for its two parts.
    const { ancestors, descendants } = page.related;
    expect([type, closedIn([ancestors, descendants])]).toEqual([type, []]);
    // The history and the log of the order say the slip moved it, and the invoice behind it is named nowhere.
    expect([type, pathsTo(page, x.hidden)]).toEqual([type, []]);
    const causes = pathsTo(page, x.slip).filter((path) =>
      path.endsWith('/cause/id'),
    );
    expect(causes).toEqual(
      pathsTo(page, x.number)
        .filter((path) => path.endsWith('/cause/number'))
        .map((path) => path.replace(/number$/u, 'id')),
    );
    if (type === 'salesOrder') expect(causes.length).toBeGreaterThan(0);
    expect(JSON.stringify(page)).not.toContain('"forbidden":true');
    expect(strings(descendants)).toContain(x.number);
  }
  const knex = await connectionOf(app).client<Knex>();
  const events = (await knex('audit_events').where({
    object_id: one.hidden,
  })) as Row[];
  for (const event of events)
    expect(JSON.stringify(event)).not.toMatch(/HDM-|HD-\d/u);
});

test('phép dò loại đóng nhìn cả trong cột JSON dạng chữ của SQLite', () => {
  const link = { source: { type: 'salesInvoice', id: 'x' } };
  expect(closedIn([{ payload: JSON.stringify(link) }])).toEqual([
    'salesInvoice',
  ]);
  expect(closedIn([{ payload: link }])).toEqual(['salesInvoice']);
  expect(closedIn([{ payload: '{not json' }])).toEqual([]);
});

/** Goods out of the warehouse, on a stock paper written by hand. */
const byHand = (
  w: DtvWorld,
  item: string,
  referenceNo: string,
): Promise<Reply> =>
  call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-issue',
        postingDate: TODAY,
      },
      referenceNo,
      lines: {
        items: [
          { values: { itemCode: item, qty: 1, sWarehouse: w.warehouse } },
        ],
      },
    }),
  );
const RESERVED = 'ACCOUNTING_DTV_REFERENCE_RESERVED';

test('không ai ghi được dấu của máy chủ vào phiếu kho: tạo và sửa đều bị từ chối', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const slip = await received(w, [{ itemId: item, qty: 5, rate: 1000 }]);
  for (const mark of [
    `${RECEIPT}:`,
    `${RECEIPT}:${slip}`,
    ` ${RECEIPT.toUpperCase()}:1`,
  ]) {
    const reply = await byHand(w, item, mark);
    expect([mark, ...refused(reply)]).toEqual([mark, 400, RESERVED]);
    // What a person is told names no type of the server's.
    expect(reply.body.error?.message).not.toMatch(/dtv|goods ?receipt/iu);
  }
  const own = await byHand(w, item, 'PX tay 1');
  expect(own.status).toBe(201);
  const path = `/documents/stockEntry/records/${own.body.data!.id}`;
  // The reference number is written once, with the paper: no edit carries one.
  for (const body of [
    { values: { referenceNo: `${RECEIPT}:1` } },
    { referenceNo: `${RECEIPT}:1` },
  ])
    expect((await call(w.admin, path, send(body, 'PATCH'))).status).toBe(400);
  expect(await read(w.admin, path)).toMatchObject({ referenceNo: 'PX tay 1' });
});

test('chuỗi có dấu ở giữa vẫn lưu, vẫn hiện trong danh sách, tìm kiếm và trang, và sao chép được', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const slip = await received(w, [{ itemId: item, qty: 5, rate: 1000 }]);
  const hidden = String((await slipRow(app, slip)).hidden_id);
  const own = await byHand(w, item, `xem ${RECEIPT}:1`);
  expect([own.status, own.body.error]).toEqual([201, undefined]);
  const { id } = own.body.data!;
  expect((await step(w.admin, 'stockEntry', id, 'submit')).status).toBe(200);
  const page = (await read(
    w.admin,
    `/documents/stockEntry/records/${id}`,
  )) as Row;
  expect(page.referenceNo).toBe(`xem ${RECEIPT}:1`);
  await read(w.admin, `/documents/stockEntry/records/${id}/page`);
  const found = strings(
    await read(w.admin, `/search?q=${encodeURIComponent(String(page.number))}`),
  );
  expect(found).toContain(id);
  const copy = await call(
    w.admin,
    `/documents/stockEntry/records/${id}/duplicate`,
    send({}),
  );
  expect([copy.status, copy.body.error]).toEqual([201, undefined]);
  const list = strings(
    await read(w.admin, '/documents/stockEntry/records?limit=100'),
  );
  expect([id, copy.body.data!.id, hidden].map((one) => list.has(one))).toEqual([
    true,
    true,
    false,
  ]);
});

test('không ai nhân bản hay sửa đổi được phiếu kho ngầm, kể cả khi phiếu đã hủy', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const slip = await received(w, [{ itemId: item, qty: 5, rate: 1000 }]);
  const row = await slipRow(app, slip);
  const hidden = String(row.hidden_id);
  const keeper = await personWith(app, testApp, w, {
    stockEntry: ['view', 'create', 'duplicate', 'group.cost.edit'],
  });
  const at = `/documents/stockEntry/records/${hidden}`;
  const knex = await connectionOf(app).client<Knex>();
  const papers = async () => (await knex('stock_entries').select('id')).length;
  const before = await papers();
  const refusedAll = async () => {
    for (const session of [w.admin, keeper])
      for (const reply of [
        await call(session, `${at}/duplicate`, send({})),
        await call(session, `${at}/amendDraft`),
        await call(
          session,
          '/documents/stockEntry/records',
          send({
            values: {
              stockEntryType: 'stock-entry-type-receipt',
              postingDate: TODAY,
            },
            amendedFrom: hidden,
          }),
        ),
      ]) {
        expect(refused(reply)).toEqual([400, 'ACCOUNTING_DTV_HIDDEN_COPY']);
        expect(
          (reply.body.error as { metadata?: Row } | undefined)?.metadata,
        ).toMatchObject({ number: row.number });
      }
  };
  await refusedAll();
  expect((await step(w.admin, RECEIPT, slip, 'cancel')).status).toBe(200);
  await refusedAll();
  expect(await papers()).toBe(before);
});

test('nhập Excel phiếu kho có dấu của máy chủ bị từ chối, dòng khác vẫn nhận', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  await received(w, [{ itemId: item, qty: 5, rate: 1000 }]);
  const knex = await connectionOf(app).client<Knex>();
  const named = async (table: string, id: string, column: string) =>
    String(((await knex(table).where({ id }).first()) as Row)[column]);
  const cells: Row = {
    stockEntryType: await named(
      'stock_entry_types',
      'stock-entry-type-issue',
      'name',
    ),
    postingDate: TODAY,
    'items.itemCode': await named('items', item, 'code'),
    'items.qty': 1,
    'items.sWarehouse': await named('warehouses', w.warehouse, 'code'),
  };
  const template = await w.admin.fetch(
    '/excel/types/stockEntry/template',
    send({ locale: 'vi-VN' }),
  );
  expect(template.status).toBe(200);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await template.arrayBuffer());
  const sheet = book.worksheets[0];
  const keys = (sheet.getRow(1).values as unknown[]).slice(1).map(String);
  expect(keys).toEqual(expect.arrayContaining(Object.keys(cells)));
  const marks = [`${RECEIPT}:`, `${RECEIPT}:9`, `xem ${RECEIPT}:9`];
  marks.forEach((referenceNo, at) => {
    const values: Row = { ...cells, referenceNo };
    keys.forEach((key, column) => {
      sheet.getRow(4 + at).getCell(column + 1).value = (values[key] ??
        null) as ExcelJS.CellValue;
    });
  });
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(await book.xlsx.writeBuffer())]),
    'import.xlsx',
  );
  form.append('locale', 'vi-VN');
  const sent = await w.admin.fetch('/excel/types/stockEntry/imports', {
    method: 'POST',
    headers: {
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: form,
  });
  const task = (await sent.json()) as { data: Row; error?: unknown };
  expect([sent.status, task.error]).toEqual([201, undefined]);
  const shown = (await read(
    w.admin,
    `/excel/imports/${String(task.data.id)}/preview`,
  )) as { items: { key: string; outcome: string; errors: Row[] }[] };
  expect(shown.items.map((one) => [one.key, one.outcome])).toEqual([
    [marks[0], 'failed'],
    [marks[1], 'failed'],
    [marks[2], 'created'],
  ]);
  expect(shown.items[1].errors).toMatchObject([
    { code: 'REJECTED', column: 'referenceNo' },
  ]);
  expect(String(shown.items[1].errors[0].value)).not.toMatch(/dtv/iu);
});

test('bảng việc, trang đầu, ô việc và chuông không nhắc giao hàng hay lập hóa đơn', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  await received(w, [{ itemId: item, qty: 20, rate: 1000 }]);
  // Orders with everything still to come: the core would ask for a receipt, a delivery and an invoice.
  await ordered(app, w, await newSupplier(w), [
    { itemCode: item, qty: 5, rate: 1000 },
  ]);
  const customer = await newCustomer(w);
  await sold(app, w, customer, [{ itemCode: item, qty: 5, rate: 2000 }]);
  await bought(app, w);
  await delivered(app, w);
  for (const path of [
    '/sales/home/board',
    '/purchasing/home/board',
    '/stock/home/board',
    '/work/items',
    '/work/count',
    '/work/steps',
  ])
    expect([path, closedIn(await read(w.admin, path))]).toEqual([path, []]);
  const knex = await connectionOf(app).client<Knex>();
  const tables = (await knex.raw(
    connectionOf(app).dialect === 'postgres'
      ? "select table_name as name from information_schema.tables where table_schema = current_schema() and table_name like '%notification%'"
      : "select name from sqlite_master where type = 'table' and name like '%notification%'",
  )) as { rows?: { name: string }[] } & { name: string }[];
  for (const { name } of tables.rows ?? tables) {
    const rows = (await knex(name).select('*')) as Row[];
    expect([name, closedIn(rows)]).toEqual([name, []]);
  }
});

test('không có đường nào lập phiếu trả hay đối trừ vào một hóa đơn ngầm', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const one = await bought(app, w);
  const two = await delivered(app, w);
  const before = await vouchers(app);
  const tries: [string, unknown][] = [
    [
      '/documents/salesInvoice/records',
      {
        values: {
          customer: two.customer,
          isReturn: true,
          returnAgainst: two.hidden,
        },
      },
    ],
    [
      '/documents/purchaseInvoice/records',
      {
        values: {
          supplier: one.supplier,
          isReturn: true,
          returnAgainst: one.hidden,
        },
      },
    ],
    ['/sales/returns/preview', { type: 'salesInvoice', source: two.hidden }],
    ['/sales/returns', { type: 'salesInvoice', source: two.hidden }],
    [
      '/purchasing/returns/preview',
      { type: 'purchaseInvoice', source: one.hidden },
    ],
    [
      '/purchasing/reconciliation/reconcile',
      { partyType: 'supplier', party: one.supplier, allocations: [] },
    ],
    [
      '/purchasing/unreconcile',
      { voucherType: 'purchaseInvoice', voucherNo: one.hidden },
    ],
    [`/purchasing/invoices/${one.hidden}/adjustment`, {}],
    [`/purchasing/invoices/${one.hidden}/receipt`, {}],
  ];
  for (const [path, body] of tries) {
    const reply = await call(w.admin, path, send(body));
    expect([path, ...refused(reply)]).toEqual([path, 404, 'FEATURE_OFF']);
  }
  for (const path of [
    '/sales/returns',
    `/sales/returns/source?type=salesInvoice&id=${two.hidden}`,
    `/purchasing/returns/source?type=purchaseInvoice&id=${one.hidden}`,
    '/purchasing/reconciliation/entries',
  ])
    expect([path, ...refused(await call(w.admin, path))]).toEqual([
      path,
      404,
      'FEATURE_OFF',
    ]);
  expect(await vouchers(app)).toEqual(before);
});

async function vouchers(app: Application): Promise<Row[]> {
  const knex = await connectionOf(app).client<Knex>();
  const out: Row[] = [];
  for (const table of ['sales_invoices', 'purchase_invoices'])
    out.push(
      ...((await knex(table)
        .orderBy('id')
        .select('id', 'status', 'outstanding_amount')) as Row[]),
    );
  return out;
}

test('phần không đóng vẫn mở: phiếu kho tay, trả tiền qua API, thẻ công việc, bảo trì máy', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  for (const type of ['stockEntry', 'paymentEntry', 'salesOrder'])
    expect([
      type,
      (await call(w.admin, `/documents/${type}/records`)).status,
    ]).toEqual([type, 200]);
  // The setup of this world leaves production and assets off, so what the ceiling alone closes is read from the list.
  const { types } = closedBy(PROJECT_CEILING);
  for (const type of [
    'jobCard',
    'workOrder',
    'manufactureTransfer',
    'manufactureEntry',
    'asset',
    'assetMaintenance',
    'assetMaintenanceLog',
    'maintenanceTeam',
  ])
    expect([type, types.has(type)]).toEqual([type, false]);
  for (const type of CLOSED)
    expect([type, types.has(type)]).toEqual([type, true]);
});
