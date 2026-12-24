// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  YEAR,
  amount,
  anonymous,
  call,
  connectionOf,
  create,
  glOf,
  rowOf,
  send,
  step,
  type Reply,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';

/**
 * Imported goods on the purchase invoice (docs/design/nhap-khau.md): the entries of examples A, B and C, the VAT that may not
 * be deducted, what is refused, the payment of the import VAT filled in after approval, and the 01/GTGT by the day it was paid.
 * Both charts: Circular 99 and Circular 133.
 */
const config = {
  app: { publicOrigin: 'http://localhost' },
  auth: { secret: 'test-auth-secret-at-least-32-characters' },
};
const test = createAppTest({ createServer: createStandaloneServer, config });

interface World {
  admin: Session;
  stranger: Session;
  acc: Record<string, string>;
  supplier: string;
  payable: string;
  item: string;
}

/** The Circular 133 chart needs an application of its own: a company loads one chart. */
const test133 = createAppTest({
  createServer: createStandaloneServer,
  config,
});

const built = new Map<string, Promise<World>>();
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  chart: 'vn_tt99_2025' | 'vn_tt133_2016' = 'vn_tt99_2025',
): Promise<World> {
  const kept = built.get(chart);
  if (kept) return kept;
  const making = (async (): Promise<World> => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    await foreignCurrencyOn(app);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: chart })))
        .status,
    ).toBe(200);
    for (const year of [YEAR - 1, YEAR])
      await create(admin, 'fiscalYear', {
        name: String(year),
        yearStartDate: `${year}-01-01`,
        yearEndDate: `${year}-12-31`,
      });
    const connection = connectionOf(app);
    const rows = await connection.query
      .selectFrom('accounts')
      .select(['id', 'accountNumber', 'parentAccount'])
      .execute<{
        id: string;
        accountNumber: string | null;
        parentAccount: string | null;
      }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    await connection.query
      .updateTable('currencies')
      .set({ active: true })
      .where('name', '=', 'USD')
      .execute();
    const payable = await create(admin, 'account', {
      name: 'Phải trả người bán bằng USD',
      accountNumber: '331U',
      parentAccount: rows.find((row) => row.id === acc['331'])!.parentAccount,
      accountType: 'payable',
      accountCurrency: 'USD',
    });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const item = await create(admin, 'item', {
      name: `Máy bơm ${mark}`,
      uom,
      itemGroup,
      // About the books, not stock: a stock item billed with no warehouse would be goods on their way.
      isStockItem: false,
    });
    const supplier = await create(admin, 'supplier', {
      name: 'Shenzhen Pumps',
    });
    const username = `stranger${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    expect(
      (
        await admin.fetch(
          '/users',
          send({
            name: 'stranger',
            username,
            email: `${username}@example.test`,
            password: 'Member-test-123!',
          }),
        )
      ).status,
    ).toBe(201);
    const stranger = await signIn(testApp, {
      username,
      password: 'Member-test-123!',
    });
    return { admin, stranger, acc, supplier, payable, item };
  })();
  built.set(chart, making);
  return making;
}

const day = (month: number, date = 5) =>
  `${YEAR}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;

const CUSTOMS = {
  customsDeclarationNo: '105678901230',
  customsExchangeRate: 26_150,
};

async function draft(
  w: World,
  values: Row = {},
  items: Row[] = [{ importDutyRate: 10, importVatRate: 10 }],
  lines: Row = {},
): Promise<Reply> {
  const posting = (values.postingDate as string | undefined) ?? day(3);
  return call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: posting,
        setPostingTime: true,
        currency: 'USD',
        conversionRate: 26_300,
        creditTo: w.payable,
        isImport: true,
        ...CUSTOMS,
        customsDeclarationDate: posting,
        ...values,
      },
      lines: {
        items: items.map((row) => ({
          values: {
            itemCode: w.item,
            qty: 1,
            rate: 10_000,
            expenseAccount: w.acc['156'],
            ...row,
          },
        })),
        ...lines,
      },
    }),
  );
}

async function approved(
  w: World,
  values: Row = {},
  items?: Row[],
): Promise<string> {
  const made = await draft(w, values, items);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data!.id;
  const done = await step(w.admin, 'purchaseInvoice', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return id;
}

/** The ledger as `[account number, debit, credit]`, added up by account. */
async function ledger(app: Application, w: World, id: string) {
  const numberOf = new Map(
    Object.entries(w.acc).map(([number, account]) => [account, number]),
  );
  numberOf.set(w.payable, '331U');
  const sums = new Map<string, [number, number]>();
  for (const line of await glOf(app, id)) {
    if (line.isCancelled === true || line.isCancelled === 1) continue;
    const key = numberOf.get(String(line.account)) ?? String(line.account);
    const sum = sums.get(key) ?? [0, 0];
    sum[0] += amount(line.debit);
    sum[1] += amount(line.credit);
    sums.set(key, sum);
  }
  return Object.fromEntries(sums);
}

const balanced = async (app: Application, id: string) => {
  const lines = await glOf(app, id);
  expect(
    lines.reduce((sum, l) => sum + amount(l.debit) - amount(l.credit), 0),
  ).toBe(0);
};

const reason = (reply: Reply) => reply.body.error?.reason;

const patch = (w: World, id: string, values: Row, session = w.admin) =>
  call(
    session,
    `/documents/purchaseInvoice/records/${id}`,
    send({ values }, 'PATCH'),
  );

async function vatReturn(w: World, month: number) {
  const reply = await call(
    w.admin,
    '/accounting/reports/vatReturn',
    send({ periodKind: 'month', year: YEAR, period: month }),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const data = reply.body.data as unknown as {
    indicators: { key: string; value: number }[];
    warnings: { code: string; metadata?: Row }[];
  };
  return {
    ...Object.fromEntries(data.indicators.map((i) => [i.key, i.value])),
    unpaid: Number(
      data.warnings.find(
        (x) => x.code === 'ACCOUNTING_VAT_RETURN_IMPORT_UNPAID',
      )?.metadata?.count ?? 0,
    ),
  } as Record<string, number>;
}

test('example A: one approval books the goods owed, the taxes owed to the State and the cost', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const company = await rowOf(app, 'companies', 'main');
  expect(company.importDutyAccount).toBe(w.acc['3333']);
  expect(company.importVatAccount).toBe(w.acc['33312']);
  expect(company.importVatDeductibleAccount).toBe(w.acc['1331']);

  const id = await approved(w);
  expect(await ledger(app, w, id)).toEqual({
    '156': [289_150_000, 0],
    '331U': [0, 263_000_000],
    '3333': [0, 26_150_000],
    '1331': [28_765_000, 0],
    '33312': [0, 28_765_000],
  });
  await balanced(app, id);
  const head = await rowOf(app, 'purchaseInvoices', id);
  expect(amount(head.grandTotal)).toBe(10_000);
  expect(amount(head.outstandingAmount)).toBe(10_000);
  const party = (await glOf(app, id)).find((l) => l.account === w.payable)!;
  expect(amount(party.creditInAccountCurrency)).toBe(10_000);
  const row = await connectionOf(app)
    .query.selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .executeTakeFirstOrThrow<Row>();
  expect(amount(row.customsValue)).toBe(261_500_000);
  expect(amount(row.importDutyAmount)).toBe(26_150_000);
  expect(amount(row.importVatAmount)).toBe(28_765_000);
  // The payable ledger holds the goods only.
  const owed = await connectionOf(app)
    .query.selectFrom('paymentLedgerEntries')
    .selectAll()
    .where('voucherNo', '=', id)
    .execute<Row>();
  expect(owed.reduce((sum, l) => sum + amount(l.amount), 0)).toBe(263_000_000);

  const cancelled = await step(w.admin, 'purchaseInvoice', id, 'cancel');
  expect(cancelled.status).toBe(200);
  await balanced(app, id);
  const left = await glOf(app, id);
  for (const account of [w.acc['3333'], w.acc['33312'], w.acc['1331']])
    expect(
      left
        .filter((l) => l.account === account && !l.isCancelled)
        .reduce((sum, l) => sum + amount(l.debit) - amount(l.credit), 0),
    ).toBe(0);
});

test('VAT that may not be deducted goes into the cost; excise and environment tax post to their accounts', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const blocked = await approved(w, {}, [
    { importDutyRate: 10, importVatRate: 10, importVatDeductible: false },
  ]);
  expect(await ledger(app, w, blocked)).toEqual({
    '156': [317_915_000, 0],
    '331U': [0, 263_000_000],
    '3333': [0, 26_150_000],
    '33312': [0, 28_765_000],
  });
  const heavy = await approved(w, {}, [
    {
      rate: 1_000,
      importDutyRate: 20,
      exciseRate: 50,
      environmentTaxAmount: 1_000_000,
      importVatRate: 10,
    },
  ]);
  expect(await ledger(app, w, heavy)).toEqual({
    '156': [26_300_000 + 5_230_000 + 15_690_000 + 1_000_000, 0],
    '331U': [0, 26_300_000],
    '3333': [0, 5_230_000],
    '3332': [0, 15_690_000],
    '33381': [0, 1_000_000],
    '1331': [4_807_000, 0],
    '33312': [0, 4_807_000],
  });
  await balanced(app, heavy);
});

test('example B: not subject to VAT posts the goods and the duty only', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approved(w, {}, [
    { rate: 5_000, importDutyRate: 10, importVatRate: null },
  ]);
  expect(await ledger(app, w, id)).toEqual({
    '156': [144_575_000, 0],
    '331U': [0, 131_500_000],
    '3333': [0, 13_075_000],
  });
});

test('what is refused: no declaration, a VAT row of the supplier, a missing company account', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const bare = await draft(w, {
    customsDeclarationNo: null,
    customsDeclarationDate: null,
    customsExchangeRate: null,
  });
  expect(bare.status).toBe(201);
  const id = bare.body.data!.id;
  const submit = () => step(w.admin, 'purchaseInvoice', id, 'submit');
  expect(reason(await submit())).toBe('ACCOUNTING_PI_CUSTOMS_NO_REQUIRED');
  await patch(w, id, { customsDeclarationNo: '1' });
  expect(reason(await submit())).toBe('ACCOUNTING_PI_CUSTOMS_DATE_REQUIRED');
  await patch(w, id, { customsDeclarationDate: day(3) });
  expect(reason(await submit())).toBe('ACCOUNTING_PI_CUSTOMS_RATE_REQUIRED');
  await patch(w, id, { customsExchangeRate: 26_150 });
  await patch(w, id, { importVatPaidDate: day(4) });
  expect(reason(await submit())).toBe('ACCOUNTING_PI_IMPORT_RECEIPT_REQUIRED');
  await patch(w, id, { importTaxReceiptNo: 'GNT-1' });
  const kept = await connectionOf(app)
    .query.updateTable('companies')
    .set({ importDutyAccount: null })
    .where('id', '=', 'main')
    .execute();
  void kept;
  expect(reason(await submit())).toBe('ACCOUNTING_PI_IMPORT_ACCOUNT_REQUIRED');
  await connectionOf(app)
    .query.updateTable('companies')
    .set({ importDutyAccount: w.acc['3333'] })
    .where('id', '=', 'main')
    .execute();
  expect((await submit()).status).toBe(200);

  for (const head of ['1331', '33311']) {
    const reply = await draft(w, {}, undefined, {
      taxes: [
        {
          values: {
            chargeType: 'onNetTotal',
            accountHead: w.acc[head],
            rate: 10,
            description: 'VAT',
          },
        },
      ],
    });
    expect(reason(reply)).toBe('ACCOUNTING_PI_IMPORT_VAT_ROW');
  }
});

test('a duplicate is another shipment; the amount typed by hand is kept', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approved(
    w,
    { importVatPaidDate: day(3, 20), importTaxReceiptNo: 'GNT-9' },
    [
      {
        importDutyRate: 10,
        importDutyAmount: 26_150_001,
        importVatRate: 10,
      },
    ],
  );
  const row = (invoice: string) =>
    connectionOf(app)
      .query.selectFrom('purchaseInvoiceItems')
      .selectAll()
      .where('documentId', '=', invoice)
      .executeTakeFirstOrThrow<Row>();
  expect(amount((await row(id)).importDutyAmount)).toBe(26_150_001);
  expect(amount((await row(id)).importVatAmount)).toBe(28_765_000);
  const copy = await call(
    w.admin,
    `/documents/purchaseInvoice/records/${id}/duplicate`,
    send({}),
  );
  expect({ status: copy.status, error: copy.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const head = await rowOf(app, 'purchaseInvoices', copy.body.data!.id);
  expect(head.customsDeclarationNo).toBeNull();
  expect(head.customsDeclarationDate).toBeNull();
  expect(head.importVatPaidDate).toBeNull();
  expect(head.importTaxReceiptNo).toBeNull();
  expect(amount(head.customsExchangeRate)).toBe(26_150);
  expect(amount((await row(String(head.id))).importDutyAmount)).toBe(
    26_150_001,
  );
  // Sửa đổi carries the declaration: it is the same shipment.
  expect((await step(w.admin, 'purchaseInvoice', id, 'cancel')).status).toBe(
    200,
  );
  const amendment = await call(
    w.admin,
    `/documents/purchaseInvoice/records/${id}/amendDraft`,
  );
  expect(
    (amendment.body.data as unknown as { values: Row }).values,
  ).toMatchObject({
    customsDeclarationNo: '105678901230',
    importTaxReceiptNo: 'GNT-9',
  });
});

test('the payment of the import VAT is filled in after approval and moves no entry; the 01/GTGT follows its day', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // Posted in June, paid in August: months no other test uses.
  const before = await vatReturn(w, 6);
  const id = await approved(w, { postingDate: day(6) });
  const entries = await glOf(app, id);

  const june = await vatReturn(w, 6);
  expect(june['23']).toBe(before['23']);
  expect(june.unpaid).toBe(before.unpaid + 1);
  // The list the warning opens holds the same invoices: one that is not subject to VAT has nothing to pay and stays out.
  const exempt = await approved(w, { postingDate: day(6) }, [
    { importDutyRate: 10, importVatRate: null },
  ]);
  const filter = JSON.stringify([
    { field: 'isImport', op: 'eq', value: true },
    { field: 'items.importVatAmount', op: 'gt', value: '0' },
    { field: 'importVatPaidDate', op: 'empty' },
  ]);
  const owing = await call(
    w.admin,
    `/documents/purchaseInvoice/records?${new URLSearchParams({ filter })}`,
  );
  const listed = (owing.body.data as unknown as { items: Row[] }).items.map(
    (item) => item.id,
  );
  expect(listed).toContain(id);
  expect(listed).not.toContain(exempt);

  expect(reason(await patch(w, id, { importVatPaidDate: day(8) }))).toBe(
    'ACCOUNTING_PI_IMPORT_RECEIPT_REQUIRED',
  );
  // Without the permission the record is not even there (the framework hides it).
  expect([403, 404]).toContain(
    (await patch(w, id, { importTaxReceiptNo: 'x' }, w.stranger)).status,
  );
  expect(
    (await anonymous(testApp, `/documents/purchaseInvoice/records/${id}`))
      .status,
  ).toBe(401);
  const paid = await patch(w, id, {
    importVatPaidDate: day(8),
    importTaxReceiptNo: 'GNT-2026-77',
  });
  expect({ status: paid.status, error: paid.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(await glOf(app, id)).toEqual(entries);
  const log = await connectionOf(app)
    .query.selectFrom('auditEvents')
    .selectAll()
    .where('objectId', '=', id)
    .execute<Row>();
  expect(JSON.stringify(log)).toContain('importTaxReceiptNo');

  const august = await vatReturn(w, 8);
  expect(august).toMatchObject({
    '23': 287_650_000,
    '23a': 287_650_000,
    '24': 28_765_000,
    '24a': 28_765_000,
    '25': 28_765_000,
  });
  expect((await vatReturn(w, 6))['23']).toBe(before['23']);
  // [22] of the month after carries what August could not deduct.
  expect((await vatReturn(w, 9))['22']).toBeGreaterThanOrEqual(28_765_000);

  const list = await call(
    w.admin,
    `/accounting/reports/taxStatement?kind=purchase&from=${day(8, 1)}&to=${day(8, 31)}`,
  );
  const rows = (list.body.data as unknown as { rows: Row[] }).rows;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    group: 'rate10',
    billNo: 'GNT-2026-77',
    billDate: day(8),
    invoiceDate: day(8),
    taxable: 287_650_000,
    tax: 28_765_000,
    note: '105678901230',
  });

  // A domestic invoice has no import VAT to pay.
  const domestic = await create(
    w.admin,
    'purchaseInvoice',
    { supplier: w.supplier, postingDate: day(3) },
    { lines: { items: [{ values: { itemCode: w.item, qty: 1, rate: 100 } }] } },
  );
  expect(
    (await step(w.admin, 'purchaseInvoice', domestic, 'submit')).status,
  ).toBe(200);
  expect(
    reason(
      await patch(w, domestic, {
        importVatPaidDate: day(8),
        importTaxReceiptNo: 'x',
      }),
    ),
  ).toBe('ACCOUNTING_PI_NOT_IMPORT');
});

test('VAT that is not deductible and goods not subject to VAT: [23a] stays within [23]', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await approved(
    w,
    {
      postingDate: day(10),
      importVatPaidDate: day(11),
      importTaxReceiptNo: 'GNT-3',
    },
    [
      { importDutyRate: 10, importVatRate: 10, importVatDeductible: false },
      { rate: 5_000, importDutyRate: 10, importVatRate: null },
    ],
  );
  expect(await vatReturn(w, 11)).toMatchObject({
    '23': 287_650_000,
    '23a': 287_650_000,
    '24': 28_765_000,
    '24a': 28_765_000,
    '25': 0,
  });
});

test('example C: a return of imported goods takes back the goods and no tax', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approved(
    w,
    {
      postingDate: day(1),
      importVatPaidDate: day(1),
      importTaxReceiptNo: 'GNT-4',
    },
    [{ qty: 10, rate: 1_000, importDutyRate: 10, importVatRate: 10 }],
  );
  const january = await vatReturn(w, 1);
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        supplier: w.supplier,
        postingDate: day(1, 20),
        setPostingTime: true,
        currency: 'USD',
        conversionRate: 26_300,
        creditTo: w.payable,
        isReturn: true,
        returnAgainst: id,
      },
      lines: {
        items: [
          {
            values: {
              itemCode: w.item,
              qty: -2,
              rate: 1_000,
              expenseAccount: w.acc['156'],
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
  const back = made.body.data!.id;
  expect((await step(w.admin, 'purchaseInvoice', back, 'submit')).status).toBe(
    200,
  );
  expect(await ledger(app, w, back)).toEqual({
    '156': [0, 52_600_000],
    '331U': [52_600_000, 0],
  });
  expect((await rowOf(app, 'purchaseInvoices', back)).isImport).toBeTruthy();
  expect(await vatReturn(w, 1)).toEqual(january);
});

test133(
  'Circular 133 posts example A to the same account numbers',
  async ({ app, testApp }) => {
    const w = await world(app, testApp, 'vn_tt133_2016');
    const id = await approved(w);
    // eslint-disable-next-line vitest/no-standalone-expect -- `test133` is `test` with the Circular 133 world.
    expect(await ledger(app, w, id)).toEqual({
      '156': [289_150_000, 0],
      '331U': [0, 263_000_000],
      '3333': [0, 26_150_000],
      '1331': [28_765_000, 0],
      '33312': [0, 28_765_000],
    });
  },
);
