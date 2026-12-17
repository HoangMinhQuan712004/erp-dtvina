// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { postingServiceToken } from '../../server/accounting/posting.js';
import { documentRegistryToken } from '../../server/documents/registry.js';
import { lastMonthEnd, runTransit } from '../../server/purchasing/transit.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  rowOf,
  send,
  step,
  type Session,
} from './accounting-fx-world.js';
import {
  accountBalance,
  approve,
  books,
  buildWorld,
  entries,
  makeOrder,
  newItem,
  orderLines,
  receiptLines,
  stockValue,
  strangerOf,
  today,
  type World,
} from './purchasing-cases.js';

/**
 * The worked examples of docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md, section 6: an invoice after its
 * receipt, before it, with goods short, and receiving with the invoice.
 */

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const world = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

async function receive(
  app: Application,
  w: World,
  item: string,
  qty: number,
  rate: number,
  day: string = today,
) {
  const made = await call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: day,
        setPostingTime: day !== today,
        ...(day !== today ? { postingTime: '08:00:00' } : {}),
        setWarehouse: w.warehouse,
      },
      lines: {
        items: [
          {
            values: { itemCode: item, qty, rate, warehouse: w.warehouse },
          },
        ],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseReceipt', id);
  const [line] = await receiptLines(app, id);
  return { id, line: String(line.id) };
}

async function vat(app: Application) {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('accounts')
    .where({ account_number: '1331' })
    .first('id');
  return String(row.id);
}

async function sendInvoice(
  app: Application,
  w: World,
  items: Record<string, unknown>[],
  values: Record<string, unknown> = {},
) {
  const account = await vat(app);
  return call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: { supplier: w.supplier, postingDate: today, ...values },
      lines: {
        items: items.map((row) => ({ values: row })),
        taxes: [
          {
            values: {
              chargeType: 'onNetTotal',
              accountHead: account,
              rate: 10,
              description: 'VAT 10%',
            },
          },
        ],
      },
    }),
  );
}

async function invoice(
  app: Application,
  w: World,
  items: Record<string, unknown>[],
  values: Record<string, unknown> = {},
) {
  const made = await sendInvoice(app, w, items, values);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(w, 'purchaseInvoice', id);
  return id;
}

/** The payment ledger's balance of what is owed for each voucher. */
async function owed(app: Application, ...vouchers: string[]) {
  const knex = await connectionOf(app).client<Knex>();
  const rows = await knex('payment_ledger_entries')
    .whereIn('against_voucher_no', vouchers)
    .where({ delinked: false })
    .select('against_voucher_no', 'amount');
  return vouchers.map((id) =>
    rows
      .filter((row) => String(row.against_voucher_no) === id)
      .reduce((sum, row) => sum + Number(row.amount), 0),
  );
}

const balances = async (app: Application) => ({
  payable: -(await accountBalance(app, '331')),
  vat: await accountBalance(app, '133'),
  goods: await accountBalance(app, '156'),
  transit: await accountBalance(app, '151'),
  cost: await accountBalance(app, '632'),
  unknown: await accountBalance(app, '1381'),
});
const since = async (
  app: Application,
  before: Awaited<ReturnType<typeof balances>>,
) => {
  const now = await balances(app);
  return Object.fromEntries(
    Object.entries(now).map(([name, value]) => [
      name,
      value - before[name as keyof typeof before],
    ]),
  );
};

test('6.1 and 6.2: the invoice price differs from the receipt', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  for (const [price, goods, tax, entry] of [
    [1100, 11000, 1100, ['1331 D 1100', '156 D 1000', '331 C 2100']],
    [900, 9000, 900, ['1331 D 900', '156 C 1000', '331 D 100']],
  ] as const) {
    const before = await balances(app);
    const item = await newItem(w);
    const receipt = await receive(app, w, item, 10, 1000);
    const bill = await invoice(app, w, [
      {
        itemCode: item,
        qty: 10,
        rate: price,
        purchaseReceiptItem: receipt.line,
      },
    ]);
    expect(await entries(app, bill)).toEqual(entry);
    expect(await since(app, before)).toMatchObject({
      payable: goods + tax,
      vat: tax,
      goods,
    });
    expect(await owed(app, bill, receipt.id)).toEqual([goods + tax, 0]);
    const [line] = await receiptLines(app, receipt.id);
    expect(Number(line.invoiced_qty)).toBe(10);
    expect(
      Number(
        (await rowOf(app, 'purchaseReceipts', receipt.id)).progressInvoiced,
      ),
    ).toBe(100);

    const cancelled = await step(w.admin, 'purchaseInvoice', bill, 'cancel');
    expect({
      status: cancelled.status,
      error: cancelled.body.error,
    }).toEqual({ status: 200, error: undefined });
    expect(await since(app, before)).toMatchObject({
      payable: 10000,
      vat: 0,
      goods: 10000,
    });
    expect(await owed(app, bill, receipt.id)).toEqual([0, 10000]);
    const [after] = await receiptLines(app, receipt.id);
    expect(Number(after.invoiced_qty)).toBe(0);
  }
  expect(await stockValue(app)).toBe(await accountBalance(app, '156'));
});

test('6.5: the invoice before the goods enters nothing yet', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const bill = await invoice(
    app,
    w,
    [{ itemCode: item, qty: 10, rate: 1000 }],
    { updateStock: false },
  );
  expect(await entries(app, bill)).toEqual([]);
  expect(await since(app, before)).toMatchObject({
    payable: 0,
    vat: 0,
    goods: 0,
  });
  expect(await owed(app, bill)).toEqual([11000]);
});

test('6.7: a hundred billed and ninety five received', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  for (const [handling, expected, total] of [
    ['await', { payable: 104500, vat: 9500, goods: 95000 }, 110000],
    ['supplierAdjusts', { payable: 105000, vat: 10000, goods: 95000 }, 105000],
    [
      'unknown',
      { payable: 110000, vat: 10000, goods: 95000, unknown: 5000 },
      110000,
    ],
  ] as const) {
    const item = await newItem(w);
    const before = await balances(app);
    const receipt = await receive(app, w, item, 95, 1000);
    const bill = await invoice(app, w, [
      {
        itemCode: item,
        qty: 100,
        rate: 1000,
        purchaseReceiptItem: receipt.line,
        missingHandling: handling,
      },
    ]);
    expect(await since(app, before)).toMatchObject(expected);
    expect(await owed(app, bill, receipt.id)).toEqual([total, 0]);
  }
});

test('goods bought directly enter the warehouse with the invoice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const bill = await invoice(
    app,
    w,
    [{ itemCode: item, qty: 4, rate: 500, warehouse: w.warehouse }],
    {},
  );
  expect(await entries(app, bill)).toEqual([
    '1331 D 200',
    '156 D 2000',
    '331 C 2200',
  ]);
  expect(await since(app, before)).toMatchObject({
    goods: 2000,
    payable: 2200,
  });
  expect(await stockValue(app)).toBe(await accountBalance(app, '156'));
  const cancelled = await step(w.admin, 'purchaseInvoice', bill, 'cancel');
  expect(cancelled.status).toBe(200);
  expect(await stockValue(app)).toBe(await accountBalance(app, '156'));
});

/** Approves the draft a command of the invoice made. */
async function fromInvoice(
  w: World,
  invoiceId: string,
  command: 'receipt' | 'adjustment',
  body: Record<string, unknown> = {},
) {
  const made = await call(
    w.admin,
    `/purchasing/invoices/${invoiceId}/${command}`,
    send(body),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const id = made.body.data!.id;
  await approve(
    w,
    command === 'receipt' ? 'purchaseReceipt' : 'purchaseInvoice',
    id,
  );
  return id;
}

const shortBill = async (
  app: Application,
  w: World,
  handling: 'await' | 'supplierAdjusts',
) => {
  const item = await newItem(w);
  const before = await balances(app);
  const receipt = await receive(app, w, item, 95, 1000);
  const bill = await invoice(app, w, [
    {
      itemCode: item,
      qty: 100,
      rate: 1000,
      purchaseReceiptItem: receipt.line,
      missingHandling: handling,
    },
  ]);
  return { bill, receipt, before };
};

test('6.5: the goods of the invoice arrive later in the month', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const bill = await invoice(
    app,
    w,
    [{ itemCode: item, qty: 10, rate: 1000 }],
    { updateStock: false },
  );
  const receipt = await fromInvoice(w, bill, 'receipt', {
    setWarehouse: w.warehouse,
  });
  expect(await since(app, before)).toMatchObject({
    payable: 11000,
    vat: 1000,
    goods: 10000,
    transit: 0,
  });
  expect(await owed(app, bill, receipt)).toEqual([11000, 0]);
  expect(await stockValue(app)).toBe(await accountBalance(app, '156'));

  const cancelled = await step(w.admin, 'purchaseReceipt', receipt, 'cancel');
  expect(cancelled.status).toBe(200);
  expect(await since(app, before)).toMatchObject({
    payable: 0,
    vat: 0,
    goods: 0,
  });
  expect(await owed(app, bill)).toEqual([11000]);
});

test('6.6: goods not arrived at month end are on 151, once', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const bill = await invoice(
    app,
    w,
    [{ itemCode: item, qty: 10, rate: 1000 }],
    { updateStock: false, postingDate: lastMonthEnd(), setPostingTime: true },
  );
  const onTheWay = {
    payable: 11000,
    vat: 1000,
    goods: 0,
    transit: 10000,
  };
  expect(await since(app, before)).toMatchObject(onTheWay);

  const posting = app.container.resolve(postingServiceToken);
  expect(await runTransit(connectionOf(app), posting)).toEqual({
    made: [],
    refused: [],
  });
  expect(await since(app, before)).toMatchObject(onTheWay);
  expect(await owed(app, bill)).toEqual([11000]);

  const listed = await call(w.admin, '/purchasing/goodsInTransit');
  expect(listed.status).toBe(200);

  const receipt = await fromInvoice(w, bill, 'receipt', {
    setWarehouse: w.warehouse,
  });
  expect(await since(app, before)).toMatchObject({
    payable: 11000,
    vat: 1000,
    goods: 10000,
    transit: 0,
  });
  expect(await owed(app, bill, receipt)).toEqual([11000, 0]);

  expect(
    (await step(w.admin, 'purchaseReceipt', receipt, 'cancel')).status,
  ).toBe(200);
  expect(await since(app, before)).toMatchObject(onTheWay);
  expect((await step(w.admin, 'purchaseInvoice', bill, 'cancel')).status).toBe(
    200,
  );
  expect(await since(app, before)).toMatchObject({
    payable: 0,
    vat: 0,
    goods: 0,
    transit: 0,
  });
});

test('6.7: the missing goods awaited arrive', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { bill, receipt, before } = await shortBill(app, w, 'await');
  const rest = await fromInvoice(w, bill, 'receipt', {
    setWarehouse: w.warehouse,
  });
  expect(await since(app, before)).toMatchObject({
    payable: 110000,
    vat: 10000,
    goods: 100000,
  });
  expect(await owed(app, bill, receipt.id, rest)).toEqual([110000, 0, 0]);
  expect(await stockValue(app)).toBe(await accountBalance(app, '156'));
});

test('6.7: the supplier adjusts the invoice', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { bill, before } = await shortBill(app, w, 'supplierAdjusts');
  const adjustment = await fromInvoice(w, bill, 'adjustment', {
    billNo: 'DC-001',
  });
  expect(await entries(app, adjustment)).toEqual(['1331 C 500', '331 D 500']);
  expect(await since(app, before)).toMatchObject({
    payable: 104500,
    vat: 9500,
    goods: 95000,
  });
  expect(await owed(app, bill, adjustment)).toEqual([104500, 0]);
});

test('6.7: the supplier delivers the rest instead of adjusting', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { bill, before } = await shortBill(app, w, 'supplierAdjusts');
  const awaited = await call(
    w.admin,
    `/purchasing/invoices/${bill}/awaitMissing`,
    send({}),
  );
  expect({ status: awaited.status, error: awaited.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(await owed(app, bill)).toEqual([110000]);
  expect(await since(app, before)).toMatchObject({
    payable: 105000,
    vat: 10000,
  });
  await fromInvoice(w, bill, 'receipt', { setWarehouse: w.warehouse });
  expect(await since(app, before)).toMatchObject({
    payable: 110000,
    vat: 10000,
    goods: 100000,
  });
});

test('goods entered late, dated inside the month already on 151', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const day = lastMonthEnd();
  const bill = await invoice(
    app,
    w,
    [{ itemCode: item, qty: 10, rate: 1000 }],
    { updateStock: false, postingDate: day, setPostingTime: true },
  );
  const knex = await connectionOf(app).client<Knex>();
  const line = await knex('purchase_invoice_items')
    .where({ document_id: bill })
    .first('id');
  const made = await call(
    w.admin,
    '/documents/purchaseReceipt/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: day,
        setPostingTime: true,
        setWarehouse: w.warehouse,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: item,
              qty: 4,
              warehouse: w.warehouse,
              purchaseInvoiceItem: String(line.id),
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
  await approve(w, 'purchaseReceipt', made.body.data!.id);
  // Four came inside the month: only six are still on their way at its end.
  expect(await since(app, before)).toMatchObject({
    payable: 11000,
    vat: 1000,
    goods: 4000,
    transit: 6000,
  });
  expect(await owed(app, bill)).toEqual([11000]);
});

test('what was owed a supplier before the software, with accounting off too', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await books(app, true, w.admin);
  const made = await call(
    w.admin,
    '/purchasing/openingDebts',
    send({
      invoices: [
        {
          party: w.supplier,
          outstandingAmount: 750000,
          invoiceNumber: 'CU-0007',
        },
      ],
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const [row] = (made.body.data as unknown as { results: { id?: string }[] })
    .results;
  expect(row).toMatchObject({ ok: true });
  expect(await owed(app, String(row.id))).toEqual([750000]);
  await books(app, false, w.admin);
});

/** Five of the ten go out of the warehouse again. */
async function issue(w: World, item: string, qty: number, day: string) {
  const made = await call(
    w.admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-issue',
        postingDate: day,
        setPostingTime: day !== today,
        ...(day !== today ? { postingTime: '09:00:00' } : {}),
      },
      lines: {
        items: [{ values: { itemCode: item, qty, sWarehouse: w.warehouse } }],
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  await approve(w, 'stockEntry', made.body.data!.id);
}

test('6.3 and 6.4: half is gone when the invoice says more', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const before = await balances(app);
  const receipt = await receive(app, w, item, 10, 1000);
  await issue(w, item, 5, today);
  const bill = await invoice(app, w, [
    {
      itemCode: item,
      qty: 10,
      rate: 1100,
      purchaseReceiptItem: receipt.line,
    },
  ]);
  expect(await since(app, before)).toMatchObject({
    payable: 12100,
    vat: 1100,
    goods: 5500,
    cost: 5500,
  });
  expect(await owed(app, bill, receipt.id)).toEqual([12100, 0]);
  expect(await stockValue(app)).toBe(await accountBalance(app, '156'));
});

test('the commands of the invoice need a session and the rights', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const bill = await invoice(app, w, [{ itemCode: item, qty: 1, rate: 1000 }], {
    updateStock: false,
  });
  const signedOut = {
    fetch: (url: string, init?: RequestInit) =>
      testApp.fetch(
        new Request(
          `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api${url}`,
          init,
        ),
      ),
  } as unknown as World['admin'];
  const stranger = await strangerOf(testApp, w);
  for (const [url, init] of [
    [`/purchasing/invoices/sources?supplier=${w.supplier}`, undefined],
    [`/purchasing/invoices/${bill}/goods`, undefined],
    [`/purchasing/invoices/${bill}/preview`, undefined],
    [`/purchasing/invoices/${bill}/awaitMissing`, send({})],
    [`/purchasing/invoices/${bill}/adjustment`, send({})],
    [`/purchasing/invoices/${bill}/receipt`, send({})],
    ['/purchasing/goodsInTransit', undefined],
    [
      '/purchasing/openingDebts',
      send({ invoices: [{ party: w.supplier, outstandingAmount: 1 }] }),
    ],
  ] as const) {
    expect({ url, status: (await call(signedOut, url, init)).status }).toEqual({
      url,
      status: 401,
    });
    const refused = (await call(stranger, url, init)).status;
    expect({ url, refused: [403, 404].includes(refused) }).toEqual({
      url,
      refused: true,
    });
  }
});

test('6.4: the month of the receipt is closed when the invoice comes', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const day = lastMonthEnd();
  const before = await balances(app);
  const receipt = await receive(app, w, item, 10, 1000, day);
  await issue(w, item, 5, day);
  const knex = await connectionOf(app).client<Knex>();
  await knex('companies').update({ accounts_frozen_till_date: day });
  try {
    const bill = await invoice(app, w, [
      {
        itemCode: item,
        qty: 10,
        rate: 1100,
        purchaseReceiptItem: receipt.line,
      },
    ]);
    expect(await since(app, before)).toMatchObject({
      payable: 12100,
      vat: 1100,
      goods: 5500,
      cost: 5500,
    });
    // Nothing of the invoice is dated inside the closed month.
    const dated = await knex('gl_entries')
      .where({ voucher_no: bill })
      .where('posting_date', '<=', day);
    expect(dated).toHaveLength(0);
  } finally {
    await knex('companies').update({ accounts_frozen_till_date: null });
  }
});

test('a company taxed on revenue keeps the input tax in the goods', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const knex = await connectionOf(app).client<Knex>();
  await knex('companies').update({ vat_method: 'direct' });
  try {
    const item = await newItem(w);
    let before = await balances(app);
    const receipt = await receive(app, w, item, 10, 1000);
    const bill = await invoice(app, w, [
      {
        itemCode: item,
        qty: 10,
        rate: 1000,
        purchaseReceiptItem: receipt.line,
      },
    ]);
    expect(await since(app, before)).toMatchObject({
      payable: 11000,
      vat: 0,
      goods: 11000,
    });
    expect(await owed(app, bill, receipt.id)).toEqual([11000, 0]);

    before = await balances(app);
    await invoice(app, w, [
      { itemCode: item, qty: 2, rate: 1000, warehouse: w.warehouse },
    ]);
    expect(await since(app, before)).toMatchObject({
      payable: 2200,
      vat: 0,
      goods: 2200,
    });
    expect(await stockValue(app)).toBe(await accountBalance(app, '156'));
  } finally {
    await knex('companies').update({ vat_method: 'deduction' });
  }
});

test('the saved buying rules hold for the invoice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const settings = async (values: Record<string, unknown>) => {
    const saved = await call(w.admin, '/settings/buying', send(values, 'PUT'));
    expect({ status: saved.status, error: saved.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
  };
  const item = await newItem(w);
  // What refuses the invoice, at saving or at approval; one that passes is cancelled again.
  const refusal = async (row: Record<string, unknown>) => {
    const made = await sendInvoice(app, w, [row], { updateStock: false });
    if (made.body.error) return made.body.error.reason;
    const id = made.body.data!.id;
    const done = await step(w.admin, 'purchaseInvoice', id, 'submit');
    if (done.body.error) return done.body.error.reason;
    await step(w.admin, 'purchaseInvoice', id, 'cancel');
    return undefined;
  };

  await settings({ poRequired: true });
  expect(await refusal({ itemCode: item, qty: 1, rate: 1000 })).toBe(
    'PURCHASING_PI_PO_REQUIRED',
  );
  await settings({ poRequired: false, prRequired: true });
  expect(await refusal({ itemCode: item, qty: 1, rate: 1000 })).toBe(
    'PURCHASING_PI_PR_REQUIRED',
  );
  await settings({ prRequired: false });

  const order = await makeOrder(w, [{ itemCode: item, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', order);
  const [line] = await orderLines(app, order);
  const ordered = {
    itemCode: item,
    qty: 11,
    rate: 1000,
    purchaseOrder: order,
    purchaseOrderItem: String(line.id),
  };
  expect(await refusal(ordered)).toBe('PURCHASING_PI_OVER_ORDER');
  await settings({ overBillingAllowance: 10 });
  expect(await refusal(ordered)).toBeUndefined();
  await settings({
    overBillingAllowance: 0,
    maintainSameRate: true,
    maintainSameRateAction: 'block',
  });
  expect(await refusal({ ...ordered, qty: 1, rate: 1200 })).toBe(
    'PURCHASING_PI_RATE_DIFFERS',
  );
  await settings({ maintainSameRate: false });
});

test('the invoice screens keep to the unit and to the price group', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const order = await makeOrder(w, [{ itemCode: item, qty: 10, rate: 1000 }]);
  await approve(w, 'purchaseOrder', order);
  const [line] = await orderLines(app, order);
  await receive(app, w, item, 4, 1000);
  const bill = await invoice(
    app,
    w,
    [
      {
        itemCode: item,
        qty: 10,
        rate: 1000,
        purchaseOrder: order,
        purchaseOrderItem: String(line.id),
      },
    ],
    { updateStock: false },
  );

  const authz = app.container.resolve(authorizationToken);
  const registry = app.container.resolve(documentRegistryToken);
  const viewer = async (scope: string) => {
    const user = await strangerOf(testApp, w);
    const key = `invoiceView${randomUUID().slice(0, 8)}`;
    await authz.permissionSets.create({
      key,
      grants: ['purchaseInvoice', 'purchaseReceipt', 'purchaseOrder'].map(
        (type) => ({
          resource: {
            type: 'composite',
            id: registry.get(type)!.compositeId,
          },
          actions: [
            {
              action: 'view',
              policy: { type: 'composite', scopes: { records: scope } },
            },
          ],
        }),
      ) as never,
    });
    await authz.permissionSets.assign({
      permissionSet: key,
      subject: { type: 'user', id: user.userId },
    });
    return user;
  };
  const read = async (user: Session, path: string) => {
    const got = await call(user, path);
    expect(got.status).toBe(200);
    return JSON.stringify(got.body.data);
  };

  const outsider = await viewer('erp.unit');
  expect(
    await read(outsider, `/purchasing/invoices/sources?supplier=${w.supplier}`),
  ).toBe('{"receipts":[],"orders":[]}');
  expect(await read(outsider, '/purchasing/goodsInTransit')).toBe('[]');
  expect([403, 404]).toContain(
    (await call(outsider, `/purchasing/invoices/${bill}/goods`)).status,
  );

  const unpriced = await viewer('erp.all');
  const sources = await read(
    unpriced,
    `/purchasing/invoices/sources?supplier=${w.supplier}`,
  );
  expect(sources).toContain(item);
  expect(sources).not.toContain('"rate"');
  const goods = await read(unpriced, `/purchasing/invoices/${bill}/goods`);
  expect(goods).not.toContain('orderRate');
  const priced = await read(
    w.admin,
    `/purchasing/invoices/sources?supplier=${w.supplier}`,
  );
  expect(priced).toContain('"rate"');
});

test('the preview shows the entries of the approval and writes none', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const item = await newItem(w);
  const receipt = await receive(app, w, item, 10, 1000);
  const made = await sendInvoice(app, w, [
    { itemCode: item, qty: 10, rate: 1100, purchaseReceiptItem: receipt.line },
  ]);
  const id = made.body.data!.id;
  const preview = await call(w.admin, `/purchasing/invoices/${id}/preview`);
  expect(preview.status).toBe(200);
  expect(JSON.stringify(preview.body.data)).toContain('2100');
  expect(await entries(app, id)).toEqual([]);
  expect((await rowOf(app, 'purchaseInvoices', id)).status).toBe('draft');
});
