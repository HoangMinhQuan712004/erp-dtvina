import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  call,
  connectionOf,
  create,
  send,
  step,
  type Row,
  type Session,
} from './accounting-fx-world.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';

/**
 * Switching parts off, stage 2b (docs/design/tat-phan-he.md): a new installation whose project has neither Kế toán nor
 * Nhóm hàng. The company is declared with its name and tax code, every stock voucher posts underneath, and no answer
 * shows the books.
 */
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
}).format(new Date());
const lastYear = Number(today.slice(0, 4)) - 1;
const mark = randomUUID().slice(0, 6);

const appOf = (regime: 'TT99' | 'TT133') =>
  createAppTest({
    createServer: createStandaloneServer,
    config: {
      app: { publicOrigin: 'http://localhost' },
      auth: { secret: 'test-auth-secret-at-least-32-characters' },
      features: {
        disabled: ['accounting', 'itemGroup'],
        accountingRegime: regime,
      },
    },
  });

/** Words of the books nobody who keeps stock may read in a refusal. */
const BOOK_WORDS =
  /account|cost cent|fiscal|accounting period|tài khoản|trung tâm chi phí|năm tài chính|kỳ kế toán/iu;

const numberOf = (value: unknown) => Number(value ?? 0);
const round = (value: number) => Math.round(value * 100) / 100;

/** Debits equal credits, and the stock ledger's value is what the stock accounts hold. */
async function booksAgree(app: Application, after: string) {
  const knex = await connectionOf(app).client<Knex>();
  const gl = await knex('gl_entries as g')
    .join('accounts as a', 'a.id', 'g.account')
    .where('g.is_cancelled', false)
    .select('a.account_type as type', 'g.debit as debit', 'g.credit as credit');
  const debit = gl.reduce((sum, row) => sum + numberOf(row.debit), 0);
  const credit = gl.reduce((sum, row) => sum + numberOf(row.credit), 0);
  const stockAccounts = gl
    .filter((row) => row.type === 'stock')
    .reduce((sum, row) => sum + numberOf(row.debit) - numberOf(row.credit), 0);
  const ledger = await knex('stock_ledger_entries')
    .where('is_cancelled', false)
    .sum({ value: 'stock_value_difference' })
    .first();
  expect([after, round(debit)]).toEqual([after, round(credit)]);
  expect([after, round(stockAccounts)]).toEqual([
    after,
    round(numberOf(ledger?.value)),
  ]);
}

async function onHand(app: Application, item: string, warehouse: string) {
  const knex = await connectionOf(app).client<Knex>();
  const row = await knex('stock_bins')
    .where({ item_code: item, warehouse })
    .first('actual_qty', 'stock_value');
  return [numberOf(row?.actual_qty), round(numberOf(row?.stock_value))];
}

/** `TK D amount` lines of a voucher. */
async function entries(app: Application, id: string): Promise<string[]> {
  const knex = await connectionOf(app).client<Knex>();
  const rows = await knex('gl_entries as g')
    .join('accounts as a', 'a.id', 'g.account')
    .where('g.voucher_no', id)
    .where('g.is_cancelled', false)
    .select(
      'a.account_number as number',
      'g.debit as debit',
      'g.credit as credit',
    );
  return rows
    .map(
      (row) =>
        `${String(row.number)} ${numberOf(row.debit) ? `D ${numberOf(row.debit)}` : `C ${numberOf(row.credit)}`}`,
    )
    .sort();
}

async function voucher(
  app: Application,
  admin: Session,
  type: 'stockEntry' | 'stockReconciliation',
  values: Row,
  items: Row[],
) {
  const made = await call(
    admin,
    `/documents/${type}/records`,
    send({
      values: { postingDate: today, ...values },
      lines: { items: items.map((row) => ({ values: row })) },
    }),
  );
  expect([type, made.status, made.body.error]).toEqual([type, 201, undefined]);
  // What comes back names no account.
  expect(JSON.stringify(made.body.data)).not.toMatch(
    /expenseAccount|costCenter|shortageAccount|surplusAccount|itemGroup/u,
  );
  const id = made.body.data!.id;
  const done = await step(admin, type, id, 'submit');
  expect([type, done.status, done.body.error]).toEqual([type, 200, undefined]);
  await booksAgree(app, `${type} ${JSON.stringify(values)}`);
  return id;
}

async function scenario(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  regime: 'TT99' | 'TT133',
) {
  await foreignCurrencyOn(app);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);

  // The company: name and tax code only.
  const declared = await call(
    admin,
    '/erp/setup',
    send({ companyName: `Công ty ${mark}`, taxId: '0101234567' }),
  );
  expect([declared.status, declared.body.error]).toEqual([200, undefined]);
  expect(declared.body.data).toMatchObject({
    declared: true,
    guide: { state: 'open' },
  });
  const company = await connectionOf(app)
    .query.selectFrom('companies')
    .selectAll()
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Row>();
  const stockSettings = await connectionOf(app)
    .query.selectFrom('stockSettings')
    .select(['valuationMethod'])
    .where('id', '=', 'main')
    .executeTakeFirstOrThrow<Row>();
  expect([
    company.chartOfAccounts,
    stockSettings.valuationMethod,
    Boolean(company.enableItemWiseInventoryAccount),
  ]).toEqual([
    regime === 'TT99' ? 'vn_tt99_2025' : 'vn_tt133_2016',
    'Moving Average',
    true,
  ]);

  const shown = await call(admin, '/accounting/company');
  expect(shown.status).toBe(200);
  expect(shown.body.data).not.toHaveProperty('defaultInventoryAccount');

  const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
  const store = await create(admin, 'warehouse', { name: `Kho A ${mark}` });
  const shop = await create(admin, 'warehouse', { name: `Kho B ${mark}` });
  const transit = await create(admin, 'warehouse', {
    name: `Kho đang đi ${mark}`,
    warehouseType: 'Kho đang đi đường',
  });
  const item = await create(admin, 'item', { name: `Hàng ${mark}`, uom });
  const refused = await call(
    admin,
    '/documents/item/records',
    send({ values: { name: 'x', uom, itemGroup: 'x' }, code: 'X-1' }),
  );
  expect([refused.status, refused.body.error?.reason]).toEqual([
    400,
    'FIELD_NOT_ALLOWED',
  ]);
  const read = await call(admin, `/documents/item/records/${item}`);
  expect(read.body.data).not.toHaveProperty('itemGroup');
  expect(read.body.data).not.toHaveProperty('lines.taxes');

  const results: Record<string, string[]> = {};
  const note = async (name: string, id: string) => {
    results[name] = await entries(app, id);
  };

  const opening = await voucher(
    app,
    admin,
    'stockReconciliation',
    { purpose: 'openingStock' },
    [{ itemCode: item, warehouse: store, qty: 10, valuationRate: 100 }],
  );
  await note('Tồn đầu kỳ', opening);
  // An item nobody grouped is goods: 156 in both regimes.
  expect(results['Tồn đầu kỳ']).toEqual(['156 D 1000', '3388 C 1000']);
  expect(await onHand(app, item, store)).toEqual([10, 1000]);

  const receipt = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-receipt' },
    [{ itemCode: item, qty: 10, tWarehouse: store, basicRate: 200 }],
  );
  await note('Nhập kho', receipt);
  expect(await onHand(app, item, store)).toEqual([20, 3000]);

  const issue = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-issue' },
    [{ itemCode: item, qty: 4, sWarehouse: store }],
  );
  await note('Xuất kho', issue);
  expect(await onHand(app, item, store)).toEqual([16, 2400]);

  const moved = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-transfer' },
    [{ itemCode: item, qty: 2, sWarehouse: store, tWarehouse: shop }],
  );
  await note('Chuyển một bước', moved);
  expect(await onHand(app, item, shop)).toEqual([2, 300]);

  const sent = await voucher(
    app,
    admin,
    'stockEntry',
    { stockEntryType: 'stock-entry-type-transit', toWarehouse: shop },
    [{ itemCode: item, qty: 2, sWarehouse: store, tWarehouse: transit }],
  );
  await note('Chuyển hai bước, gửi', sent);
  const draft = await call(admin, `/stock/entries/${sent}/receive-draft`);
  expect(draft.status).toBe(200);
  const { header, items } = draft.body.data as unknown as {
    header: Row;
    items: Row[];
  };
  expect(header).not.toHaveProperty('costCenter');
  const received = await voucher(
    app,
    admin,
    'stockEntry',
    { ...header, toWarehouse: shop },
    items.map((row) => ({ ...row, tWarehouse: shop })),
  );
  await note('Chuyển hai bước, nhận', received);
  expect(await onHand(app, item, shop)).toEqual([4, 600]);
  expect(await onHand(app, item, store)).toEqual([12, 1800]);

  // With stock moved, the default method changes only from a set day.
  const locked = await call(
    admin,
    '/settings/stock',
    send({ valuationMethod: 'FIFO' }, 'PUT'),
  );
  expect([locked.status, locked.body.error?.reason]).toEqual([
    400,
    'ACCOUNTING_STOCK_METHOD_LOCKED',
  ]);

  const short = await voucher(
    app,
    admin,
    'stockReconciliation',
    { purpose: 'stockReconciliation' },
    [{ itemCode: item, warehouse: store, qty: 11 }],
  );
  await note('Kiểm kê thiếu', short);
  const over = await voucher(
    app,
    admin,
    'stockReconciliation',
    { purpose: 'stockReconciliation' },
    [{ itemCode: item, warehouse: store, qty: 13 }],
  );
  await note('Kiểm kê thừa', over);
  expect(await onHand(app, item, store)).toEqual([13, 1950]);

  const cancelled = await step(admin, 'stockEntry', issue, 'cancel');
  expect([cancelled.status, cancelled.body.error]).toEqual([200, undefined]);
  await booksAgree(app, 'cancel');
  expect((await onHand(app, item, store))[0]).toBe(17);

  // A voucher of the year before: its fiscal year is made on the way.
  const older = await voucher(
    app,
    admin,
    'stockEntry',
    {
      stockEntryType: 'stock-entry-type-receipt',
      setPostingTime: true,
      postingDate: `${lastYear}-06-15`,
    },
    [{ itemCode: item, qty: 1, tWarehouse: store, basicRate: 100 }],
  );
  await note('Phiếu lùi năm trước', older);
  const years = await connectionOf(app)
    .query.selectFrom('fiscalYears')
    .select(['name'])
    .orderBy('name')
    .execute<{ name: string }>();
  expect(years.map((row) => row.name)).toEqual([
    String(lastYear),
    String(lastYear + 1),
  ]);

  // Refusals a stock keeper meets speak of no book.
  const tooMany = await call(
    admin,
    '/documents/stockEntry/records',
    send({
      values: {
        stockEntryType: 'stock-entry-type-issue',
        postingDate: today,
      },
      lines: {
        items: [{ values: { itemCode: item, qty: 999, sWarehouse: store } }],
      },
    }),
  );
  const rejected = await step(
    admin,
    'stockEntry',
    tooMany.body.data!.id,
    'submit',
  );
  expect(rejected.status).toBeGreaterThanOrEqual(400);
  expect(rejected.body.error?.message).not.toMatch(BOOK_WORDS);

  // Shown to nobody: the entries a draft would make, the accounts of the panels.
  const preview = await call(
    admin,
    `/stock/entries/${tooMany.body.data!.id}/preview`,
  );
  expect(
    (preview.body.data as unknown as { entries: unknown[] }).entries,
  ).toEqual([]);
  const panel = await call(admin, `/stock/items/${item}/panel`);
  expect(panel.body.data).toMatchObject({
    stockAccount: null,
    groupName: null,
  });
  expect(
    (await call(admin, `/accounting/ledger/entries/stockEntry/${receipt}`))
      .status,
  ).toBe(404);

  const bought = await buying(app, testApp, admin, item, uom);

  return { item, store, receipt, results, bought };
}

/** A person who holds Mua hàng's rights and nothing else. */
async function buyer(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  admin: Session,
): Promise<Session> {
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const password = 'Member-test-123!';
  const made = await call(
    admin,
    '/users',
    send({
      name: `b${tag}`,
      username: `b${tag}`,
      email: `b${tag}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  const full = ['view', 'create', 'update', 'delete', 'submit', 'cancel'];
  const { permissionSets } = app.container.resolve(authorizationToken);
  await permissionSets.create({
    key: `b${tag}`,
    grants: [
      ...[
        'supplier',
        'purchaseInvoice',
        'paymentEntry',
        'paymentRequest',
        'purchaseTaxesAndChargesTemplate',
        'item',
        'uom',
      ].map((type) => ({
        resource: { type: 'composite', id: `doc.${type}` },
        // A catalog has no approval.
        actions: [
          ...(['purchaseInvoice', 'paymentEntry', 'paymentRequest'].includes(
            type,
          )
            ? full
            : full.slice(0, 4)),
          // Paying suppliers is a right of its own, apart from collecting from customers.
          ...(type === 'paymentEntry' ? ['pay'] : []),
          // A buyer works with money: without these the invoice keeps no rate and cannot be confirmed.
          ...(type === 'purchaseInvoice'
            ? ['group.cost.view', 'group.cost.edit']
            : []),
        ].map((action) => ({ action })),
      })),
      {
        resource: { type: 'settings', id: 'purchasing.reports' },
        actions: [{ action: 'view' }],
      },
      {
        resource: { type: 'settings', id: 'purchasing.reconciliation' },
        actions: [{ action: 'reconcile' }, { action: 'unreconcile' }],
      },
    ],
  } as never);
  await permissionSets.assign({
    permissionSet: `b${tag}`,
    subject: { type: 'user', id: made.body.data!.id },
  });
  return signIn(testApp, { username: `b${tag}`, password });
}

/** What an answer of Mua hàng may never carry while Kế toán is off. */
const BOOK_FIELDS =
  /"(creditTo|accountHead|expenseAccount|costCenter|paidFrom|paidTo|companyAccount|writeOffAccount|againstExpenseAccount|account|accountName|accountNumber)":/u;

/**
 * Mua hàng without Kế toán: a purchase invoice of a service and of goods kept off stock, its payment, its reports and the
 * reconciliation, all by a person who holds nothing of the books.
 */
async function buying(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  admin: Session,
  goods: string,
  uom: string,
) {
  const who = await buyer(app, testApp, admin);
  const seen: string[] = [];
  const ask = async (url: string, init?: Parameters<typeof call>[2]) => {
    const answer = await call(who, url, init);
    seen.push(JSON.stringify(answer.body));
    return answer;
  };
  const ok = async (url: string, init?: Parameters<typeof call>[2]) => {
    const answer = await ask(url, init);
    expect([url, answer.status < 300, answer.body.error]).toEqual([
      url,
      true,
      undefined,
    ]);
    return answer.body.data as unknown as Row;
  };
  const make = async (type: string, values: Row, lines?: Row) =>
    String(
      (
        await ok(
          `/documents/${type}/records`,
          send({ values, ...(lines ? { lines } : {}) }),
        )
      ).id,
    );
  const approve = async (type: string, id: string) => {
    const done = await step(who, type, id, 'submit');
    expect([type, done.status, done.body.error]).toEqual([
      type,
      200,
      undefined,
    ]);
  };

  const service = await create(admin, 'item', {
    name: `Dịch vụ ${mark}`,
    uom,
    isStockItem: false,
  });
  const supplier = await make('supplier', { name: `Nhà cung cấp ${mark}` });
  const template = await make(
    'purchaseTaxesAndChargesTemplate',
    { name: `VAT 10 ${mark}` },
    {
      taxes: [
        {
          values: {
            chargeType: 'onNetTotal',
            rate: 10,
            category: 'total',
            addDeductTax: 'add',
          },
        },
      ],
    },
  );
  // The goods come in with the invoice; with no warehouse they would be on their way and enter nothing yet.
  const received = (
    await call(
      admin,
      '/documents/warehouse/records',
      send({ values: { name: `Kho mua ${mark}` } }),
    )
  ).body.data!.id;
  const invoiceOf = async (postingDate: string) => {
    const id = await make(
      'purchaseInvoice',
      {
        supplier,
        postingDate,
        setPostingTime: true,
        taxesAndCharges: template,
      },
      {
        items: [
          { values: { itemCode: service, qty: 1, rate: 1000 } },
          {
            values: {
              itemCode: goods,
              qty: 2,
              rate: 500,
              warehouse: received,
            },
          },
        ],
      },
    );
    await approve('purchaseInvoice', id);
    return id;
  };
  const invoice = await invoiceOf(today);
  expect(await entries(app, invoice)).toEqual(
    expect.arrayContaining(['1331 D 200', '331 C 2200']),
  );
  const record = await ok(`/documents/purchaseInvoice/records/${invoice}`);
  expect(Number(record.outstandingAmount)).toBe(2200);
  const forms = await ok('/purchasing/formSettings');
  expect(typeof (forms.settings as Row).allowStale).toBe('boolean');
  await ok(`/purchasing/taxTemplate?party=${supplier}`);
  // The form says "Tỷ giá ngày …" from the day the answer names.
  expect(await ok('/purchasing/exchangeRate?from=USD&to=VND')).toHaveProperty(
    'rateDate',
  );
  await ok(`/purchasing/invoices/${invoice}/advances`);
  await ok(`/purchasing/invoices/${invoice}/hold`, send({ onHold: true }));
  await ok(`/purchasing/invoices/${invoice}/hold`, send({ onHold: false }));
  // A year nobody opened: the invoice makes it.
  await invoiceOf(`${lastYear}-12-20`);

  // Money to or from a supplier or a customer only (a customer pays Bán hàng).
  // A transfer between accounts moves both sides, and a buyer has no right to the collecting one.
  for (const [paymentType, status, reason] of [
    ['internalTransfer', 403, 'ACTION_DENIED'],
    ['pay', 400, 'PURCHASING_PAYMENT_KIND'],
  ] as const) {
    const refused = await ask(
      '/documents/paymentEntry/records',
      send({ values: { postingDate: today, paymentType, paidAmount: 10 } }),
    );
    expect([refused.status, refused.body.error?.reason]).toEqual([
      status,
      reason,
    ]);
  }
  // A cash payment: the account follows the kind of the mode of payment.
  const cash = await create(admin, 'modeOfPayment', {
    name: `Tiền mặt ${mark}`,
    modeType: 'cash',
  });
  const payment = await make('paymentEntry', {
    modeOfPayment: cash,
    paymentType: 'pay',
    partyType: 'supplier',
    party: supplier,
    postingDate: today,
    paidAmount: 500,
    receivedAmount: 500,
  });
  await approve('paymentEntry', payment);

  // Đối trừ: the payment on account pays the invoice, and lets it go again.
  const open = (await ok(
    `/purchasing/reconciliation/entries?party=${supplier}`,
  )) as unknown as { payments: Row[]; invoices: Row[] };
  expect([open.payments.length, open.invoices.length]).toEqual([1, 2]);
  const pairs = (await ok(
    '/purchasing/reconciliation/allocate',
    send({
      payments: open.payments,
      invoices: open.invoices.filter((row) => row.invoiceNumber === invoice),
    }),
  )) as unknown as Row[];
  await ok(
    '/purchasing/reconciliation/reconcile',
    send({
      party: supplier,
      allocations: pairs.map((row) => ({
        referenceType: row.referenceType,
        referenceName: row.referenceName,
        referenceRow: row.referenceRow,
        invoiceType: row.invoiceType,
        invoiceNumber: row.invoiceNumber,
        allocatedAmount: row.allocatedAmount,
        unreconciledAmount: row.unreconciledAmount,
      })),
    }),
  );
  const paid = await ok(`/documents/purchaseInvoice/records/${invoice}`);
  expect(Number(paid.outstandingAmount)).toBe(1700);
  const linked = (await ok(
    `/purchasing/unreconcile/linked?voucherNo=${payment}`,
  )) as unknown as Row[];
  expect(linked).toHaveLength(1);
  await ok(
    '/purchasing/unreconcile',
    send({
      voucherNo: payment,
      allocations: [
        { referenceDoctype: 'purchaseInvoice', referenceName: invoice },
      ],
    }),
  );
  expect(
    Number(
      (await ok(`/documents/purchaseInvoice/records/${invoice}`))
        .outstandingAmount,
    ),
  ).toBe(2200);

  await ok(`/purchasing/reports/aging?reportDate=${today}`);
  await ok(`/purchasing/reports/aging?reportDate=${today}&mode=summary`);
  await ok(`/purchasing/reports/supplierLedger?from=${today}&to=${today}`);

  // Phiếu đề nghị thanh toán of an invoice, and the payment it asks for.
  const asked = await ok(
    '/purchasing/paymentRequests/fromInvoice',
    send({ referenceName: invoice }),
  );
  await approve('paymentRequest', String(asked.id));
  await ok(`/purchasing/paymentRequests/${String(asked.id)}/paymentEntry`);

  // The new paths: nobody signed out, nobody without the item.
  const base = `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api`;
  const reports = `/purchasing/reports/aging?reportDate=${today}`;
  expect((await testApp.fetch(new Request(`${base}${reports}`))).status).toBe(
    401,
  );
  expect(
    (await testApp.fetch(new Request(`${base}/purchasing/formSettings`)))
      .status,
  ).toBe(401);
  const none = await person(testApp, admin);
  for (const url of [
    reports,
    `/purchasing/reconciliation/entries?party=${supplier}`,
    `/purchasing/unreconcile/linked?voucherNo=${payment}`,
    `/purchasing/taxTemplate?party=${supplier}`,
    `/purchasing/invoices/${invoice}/advances`,
    `/purchasing/paymentRequests/availableSchedules?referenceName=${invoice}`,
  ])
    expect([url, (await call(none, url)).status]).toEqual([url, 403]);

  // Nothing of the books in anything answered.
  for (const body of seen) expect(body).not.toMatch(BOOK_FIELDS);
  for (const body of seen)
    expect(body).not.toMatch(/tài khoản|cost cent|fiscal year/iu);

  return { invoice };
}

async function person(
  testApp: Parameters<typeof signIn>[0],
  admin: Session,
): Promise<Session> {
  const tag = randomUUID().replaceAll('-', '').slice(0, 8);
  const password = 'Member-test-123!';
  await call(
    admin,
    '/users',
    send({
      name: `n${tag}`,
      username: `n${tag}`,
      email: `n${tag}@example.test`,
      password,
    }),
  );
  return signIn(testApp, { username: `n${tag}`, password });
}

for (const regime of ['TT133', 'TT99'] as const) {
  const test = appOf(regime);
  test(
    `${regime}: without Kế toán and Nhóm hàng every stock voucher posts and nothing shows the books`,
    { timeout: 240_000 },
    async ({ app, testApp }) => {
      const world = await scenario(app, testApp, regime);
      // The invoices are in the hidden books: the payable, the input VAT and the expense.
      const booked = await entries(app, world.bought.invoice);
      expect(booked.join()).toContain('331 C 2200');
      expect(booked.join()).toContain('1331 D 200');
      expect(booked.join()).toContain('632 D');

      // Switching Kế toán on again is a change of the configuration: the same database, a server without that ceiling.
      const base = `http://localhost${testApp.publicBasePath.replace(/\/$/u, '')}/api`;
      const peer = await createStandaloneServer({
        viteDevUrl: false,
        configPath: testApp.config.path,
        env: {
          APP_STORAGE_DIR: path.join(
            testApp.config.directory,
            `storage-${mark}-${regime}`,
          ),
          SNOWFLAKE_WORKER_ID: '1',
          FEATURES_DISABLED: 'itemGroup',
        },
      });
      try {
        const signedIn = await peer.fetch(
          new Request(`${base}/auth/sign-in/username`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              origin: 'http://localhost',
            },
            body: JSON.stringify(DEFAULT_ADMIN_CREDENTIALS),
          }),
        );
        const cookie = signedIn.headers
          .getSetCookie()
          .map((value) => value.split(';')[0])
          .join('; ');
        // With Kế toán on the purchase form gets the default payable account it has to fill; off, the leak check above covers it.
        const forms = await peer.fetch(
          new Request(`${base}/purchasing/formSettings`, {
            headers: { cookie },
          }),
        );
        expect(
          ((await forms.json()) as { data: { company: Row } }).data.company,
        ).toHaveProperty('defaultPayableAccount');
        const response = await peer.fetch(
          new Request(
            `${base}/accounting/ledger/entries/stockEntry/${world.receipt}`,
            { headers: { cookie } },
          ),
        );
        expect(response.status).toBe(200);
        const read = JSON.stringify(await response.json());
        for (const line of world.results['Nhập kho'])
          expect(read).toContain(line.split(' ')[0]);
      } finally {
        await peer.close();
      }
    },
  );
}
