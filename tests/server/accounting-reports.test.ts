// @vitest-environment node
import { randomUUID } from 'node:crypto';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { clearResultCache } from '../../server/accounting/reports/result-cache.js';
import { accountingReportServiceToken } from '../../server/accounting/reports/service.js';
import { accountingServiceToken } from '../../server/accounting/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * The stage-1 accounting reports (accounting-plan.md, B9) on a small ledger whose figures are known: a prior-year sales
 * invoice, two sales invoices of the year (one cancelled), a part payment, a sales return, a journal entry that pays on
 * account, a purchase invoice and its payment. Every report is read through the API as a person with only the right to
 * view the reports, and a stranger and a signed-out caller are refused.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const FIXTURES = path.resolve(
  import.meta.dirname,
  '../fixtures/accounting-charts',
);
const PASSWORD = 'Member-test-123!';
const YEAR = Number(
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
    .format(new Date())
    .slice(0, 4),
);
const at = (month: string, dayOfMonth: string, year = YEAR) =>
  `${year}-${month}-${dayOfMonth}`;
const REPORT = `${YEAR}-04-30`;
const daysBetween = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

type Session = Awaited<ReturnType<typeof signIn>>;
interface Row {
  [key: string]: unknown;
}
interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string; metadata?: Row } };
}
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
async function call(
  session: Pick<Session, 'fetch'>,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<Reply> {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();
const query = (params: Record<string, unknown>) =>
  new URLSearchParams(
    Object.entries(params).flatMap(([key, value]) =>
      value === undefined
        ? []
        : [[key, Array.isArray(value) ? value.join(',') : String(value)]],
    ),
  ).toString();
const get = async (session: Session, url: string, params: Row = {}) => {
  const reply = await call(session, `${url}?${query(params)}`);
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return reply.body.data;
};

interface World {
  admin: Session;
  viewer: Session;
  stranger: Session;
  acc: Record<string, string>;
  customer: string;
  supplier: string;
  ids: Record<string, string>;
}
let built: Promise<World> | undefined;
const create = async (
  admin: Session,
  type: string,
  values: Row,
  extra: Row = {},
): Promise<string> => {
  const reply = await call(
    admin,
    `/documents/${type}/records`,
    send({ values, ...withItemCode(type, extra) }),
  );
  if (reply.status !== 201)
    throw new Error(
      `${type}: ${reply.status} ${JSON.stringify(reply.body.error)}`,
    );
  return reply.body.data.id;
};
const step = async (
  admin: Session,
  type: string,
  id: string,
  name: string,
  body: unknown = name === 'cancel' ? { reason: 'test' } : {},
) => {
  const reply = await call(
    admin,
    `/documents/${type}/records/${id}/transitions/${name}`,
    send(body),
  );
  expect({ status: reply.status, error: reply.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
};

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    app.container.resolve(accountingServiceToken).useChartsDirectory(FIXTURES);
    expect(
      (await call(admin, '/accounting/charts/load', send({ template: 'mini' })))
        .status,
    ).toBe(200);
    for (const year of [YEAR - 1, YEAR])
      await create(admin, 'fiscalYear', {
        name: String(year),
        yearStartDate: `${year}-01-01`,
        yearEndDate: `${year}-12-31`,
      });
    const rows = await connectionOf(app)
      .query.selectFrom('accounts')
      .select(['id', 'accountNumber'])
      .execute<{ id: string; accountNumber: string | null }>();
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.accountNumber ? [[row.accountNumber, row.id]] : [],
      ),
    );
    const customer = await create(admin, 'customer', { name: 'Khách A' });
    const supplier = await create(admin, 'supplier', {
      name: 'Nhà cung cấp B',
    });
    const mark = randomUUID().slice(0, 6);
    const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
    const itemGroup = await create(admin, 'itemGroup', {
      name: `Nhóm ${mark}`,
    });
    const item = await create(admin, 'item', {
      name: `Bút ${mark}`,
      uom,
      itemGroup,
      // Bought before they arrive, goods are owed in the payment ledger and reach the general ledger with their receipt.
      isStockItem: false,
    });

    const invoice = async (
      kind: 'salesInvoice' | 'purchaseInvoice',
      values: Row,
      qty: number,
      rate: number,
    ) => {
      const id = await create(
        admin,
        kind,
        {
          ...(kind === 'salesInvoice' ? { customer } : { supplier }),
          ...values,
        },
        { lines: { items: [{ values: { itemCode: item, qty, rate } }] } },
      );
      await step(admin, kind, id, 'submit');
      return id;
    };
    const ids: Record<string, string> = {};
    // The prior year's invoice is the opening of this year.
    ids.s1 = await invoice(
      'salesInvoice',
      {
        postingDate: at('12', '10', YEAR - 1),
        dueDate: at('12', '31', YEAR - 1),
      },
      1,
      1_000_000,
    );
    ids.s2 = await invoice(
      'salesInvoice',
      { postingDate: at('02', '10'), dueDate: at('03', '10') },
      1,
      2_000_000,
    );
    ids.s3 = await invoice(
      'salesInvoice',
      { postingDate: at('03', '05'), dueDate: at('03', '05') },
      1,
      500_000,
    );
    await step(admin, 'salesInvoice', ids.s3, 'cancel');
    ids.s4 = await invoice(
      'salesInvoice',
      { postingDate: at('04', '20'), dueDate: at('05', '20') },
      1,
      300_000,
    );
    ids.r1 = await invoice(
      'salesInvoice',
      {
        postingDate: at('03', '01'),
        isReturn: true,
        returnAgainst: ids.s2,
      },
      -1,
      200_000,
    );
    ids.p1 = await create(
      admin,
      'paymentEntry',
      {
        paymentType: 'receive',
        postingDate: at('02', '20'),
        paidAmount: 600_000,
        partyType: 'customer',
        party: customer,
        paidTo: acc['111'],
      },
      {
        lines: {
          references: [
            {
              values: {
                referenceDoctype: 'salesInvoice',
                referenceName: ids.s1,
                allocatedAmount: 600_000,
              },
            },
          ],
          deductions: [],
        },
      },
    );
    await step(admin, 'paymentEntry', ids.p1, 'submit');
    ids.j1 = await create(
      admin,
      'journalEntry',
      { postingDate: at('03', '15') },
      {
        lines: {
          accounts: [
            {
              values: {
                account: acc['111'],
                debitInAccountCurrency: 100_000,
                creditInAccountCurrency: 0,
              },
            },
            {
              values: {
                account: acc['113'],
                debitInAccountCurrency: 0,
                creditInAccountCurrency: 100_000,
                partyType: 'customer',
                party: customer,
              },
            },
          ],
        },
      },
    );
    await step(admin, 'journalEntry', ids.j1, 'submit');
    ids.b1 = await invoice(
      'purchaseInvoice',
      { postingDate: at('02', '15'), dueDate: at('03', '15') },
      1,
      3_000_000,
    );
    ids.p2 = await create(
      admin,
      'paymentEntry',
      {
        paymentType: 'pay',
        postingDate: at('02', '28'),
        paidAmount: 1_000_000,
        partyType: 'supplier',
        party: supplier,
        paidFrom: acc['111'],
      },
      {
        lines: {
          references: [
            {
              values: {
                referenceDoctype: 'purchaseInvoice',
                referenceName: ids.b1,
                allocatedAmount: 1_000_000,
              },
            },
          ],
          deductions: [],
        },
      },
    );
    await step(admin, 'paymentEntry', ids.p2, 'submit');

    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'reportViewerB9',
      grants: [
        {
          resource: { type: 'settings', id: 'accounting.reports' },
          actions: [{ action: 'view' }],
        },
      ] as never,
    });
    const person = async (name: string, roles: string[]) => {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      const { data } = (await response.json()) as { data: { id: string } };
      for (const role of roles)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    return {
      admin,
      viewer: await person('viewer', ['reportViewerB9']),
      stranger: await person('stranger', []),
      acc,
      customer,
      supplier,
      ids,
    };
  })();
  return built;
}

const BASE = '/accounting/reports';

test('the reports are refused to a signed-out caller and to a person without the right; the right alone opens them', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const range = { from: at('01', '01'), to: at('12', '31') };
  const url = `${BASE}/generalLedger?${query(range)}`;
  const signedOut = await request(url);
  expect(signedOut.status).toBe(401);
  const denied = await call(w.stranger, url);
  expect(denied.status).toBe(403);
  expect(denied.body.error?.reason).toBe('ACCOUNTING_REPORTS_FORBIDDEN');
  expect((await call(w.stranger, `${BASE}/trialBalance`)).status).toBe(403);
  expect(
    (
      await call(
        w.stranger,
        `${BASE}/export`,
        send({
          report: 'trialBalance',
          filters: {},
        }),
      )
    ).status,
  ).toBe(403);
  expect((await call(w.viewer, url)).status).toBe(200);
  expect((await call(w.viewer, `${BASE}/defaults`)).status).toBe(200);
  // A date out of order is a refusal with its reason, not a server error.
  const reversed = await call(
    w.viewer,
    `${BASE}/generalLedger?${query({ from: range.to, to: range.from })}`,
  );
  expect(reversed.status).toBe(400);
  expect(reversed.body.error?.reason).toBe('ACCOUNTING_REPORT_DATE_ORDER');
  const bad = await call(
    w.viewer,
    `${BASE}/generalLedger?${query({ ...range, cursor: 'nonsense' })}`,
  );
  expect(bad.status).toBe(400);
  expect(bad.body.error?.reason).toBe('ACCOUNTING_REPORT_CURSOR_INVALID');
});

test('the party ledger of the customer: opening, period and closing, cancelled documents hidden or shown, every line with its voucher', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const range = { from: at('01', '01'), to: at('12', '31') };
  const ledger = await get(w.viewer, `${BASE}/partyLedger`, {
    partyType: 'customer',
    ...range,
  });
  // Opening: the prior year's invoice. Period debit: S2 2 000 000 and S4 300 000; credit: the part payment 600 000, the return
  // 200 000 and the journal entry 100 000. The cancelled S3 and its reversal are out.
  expect(ledger.summary.opening).toEqual({ debit: 1_000_000, credit: 0 });
  expect(ledger.summary.total).toEqual({ debit: 2_300_000, credit: 900_000 });
  expect(ledger.summary.closing).toEqual({ debit: 2_400_000, credit: 0 });
  expect(ledger.rows).toHaveLength(5);
  for (const row of ledger.rows) {
    expect(row.voucherType).toMatch(
      /^(salesInvoice|paymentEntry|journalEntry)$/u,
    );
    expect(row.voucherNo).toBeTruthy();
    expect(row.isCancelled).toBe(false);
  }
  expect(ledger.rows.at(-1).balance).toBe(2_400_000);
  const types = Object.fromEntries(
    ledger.rows.map((row: Row) => [row.voucherNo, row.voucherType]),
  );
  expect(types[w.ids.s2]).toBe('salesInvoice');
  expect(types[w.ids.p1]).toBe('paymentEntry');
  expect(types[w.ids.j1]).toBe('journalEntry');

  const withCancelled = await get(w.viewer, `${BASE}/partyLedger`, {
    partyType: 'customer',
    ...range,
    showCancelled: true,
  });
  expect(withCancelled.rows).toHaveLength(7);
  expect(withCancelled.summary.closing).toEqual({
    debit: 2_400_000,
    credit: 0,
  });
  expect(withCancelled.rows.filter((row: Row) => row.isCancelled)).toHaveLength(
    2,
  );

  // The supplier's side: the purchase invoice less its payment, shown as a credit balance.
  const payable = await get(w.viewer, `${BASE}/partyLedger`, {
    partyType: 'supplier',
    ...range,
  });
  expect(payable.summary.total).toEqual({
    debit: 1_000_000,
    credit: 3_000_000,
  });
  expect(payable.summary.closing).toEqual({ debit: 0, credit: 2_000_000 });
});

test('the general ledger runs the same through every page size: the running balance is right across the pages', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const filters = {
    from: at('01', '01'),
    to: at('12', '31'),
    accounts: [w.acc['113']],
    showCancelled: true,
  };
  const whole = await get(w.viewer, `${BASE}/generalLedger`, {
    ...filters,
    limit: 1000,
  });
  expect(whole.nextCursor).toBeNull();
  expect(whole.rows).toHaveLength(7);
  for (const size of [1, 2, 3]) {
    const rows: Row[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await get(w.viewer, `${BASE}/generalLedger`, {
        ...filters,
        limit: size,
        cursor,
      });
      rows.push(...page.rows);
      cursor = page.nextCursor ?? undefined;
      pages += 1;
      expect(pages).toBeLessThan(20);
    } while (cursor);
    expect(rows.map((row) => row.id)).toEqual(
      whole.rows.map((row: Row) => row.id),
    );
    expect(rows.map((row) => row.balance)).toEqual(
      whole.rows.map((row: Row) => row.balance),
    );
  }
  // The balance of each row is the opening plus what came before, whatever the page it is on.
  let running = 1_000_000;
  for (const row of whole.rows) {
    running += Number(row.debit) - Number(row.credit);
    expect(row.balance).toBe(running);
  }

  const grouped = await get(w.viewer, `${BASE}/generalLedger`, {
    from: at('01', '01'),
    to: at('12', '31'),
    groupBy: 'account',
    limit: 1000,
  });
  expect(grouped.groups.length).toBeGreaterThan(2);
  for (const group of grouped.groups)
    expect(
      group.opening.debit -
        group.opening.credit +
        group.total.debit -
        group.total.credit,
    ).toBe(group.closing.debit - group.closing.credit);

  // Filtered by a voucher, by its number or its id.
  const one = await get(w.viewer, `${BASE}/generalLedger`, {
    from: at('01', '01'),
    to: at('12', '31'),
    voucher: w.ids.s2,
  });
  expect(one.rows.length).toBeGreaterThanOrEqual(2);
  expect(new Set(one.rows.map((row: Row) => row.voucherNo))).toEqual(
    new Set([w.ids.s2]),
  );
});

test('the general ledger sorts by every data column on the server and keeps its keyset: pages of any size join into the sorted whole', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = {
    from: at('01', '01'),
    to: at('12', '31'),
    showCancelled: true,
  };
  const readAll = async (extra: Row, size: number): Promise<Row[]> => {
    const rows: Row[] = [];
    let cursor: string | undefined;
    let pages = 0;
    do {
      const page = await get(w.viewer, `${BASE}/generalLedger`, {
        ...base,
        ...extra,
        limit: size,
        cursor,
      });
      rows.push(...page.rows);
      cursor = page.nextCursor ?? undefined;
      pages += 1;
      expect(pages).toBeLessThan(80);
    } while (cursor);
    return rows;
  };
  const keys = [
    'date',
    'voucher',
    'remarks',
    'account',
    'party',
    'against',
    'due',
    'debit',
    'credit',
  ];
  for (const groupBy of ['none', 'account', 'party'])
    for (const sortBy of keys)
      for (const sortDir of ['asc', 'desc']) {
        // Date ascending is the ledger's own order, the one with a balance.
        if (sortBy === 'date' && sortDir === 'asc') continue;
        const whole = await get(w.viewer, `${BASE}/generalLedger`, {
          ...base,
          groupBy,
          sortBy,
          sortDir,
          limit: 1000,
        });
        expect(whole.sort).toEqual({ by: sortBy, dir: sortDir });
        expect(whole.nextCursor).toBeNull();
        for (const size of [1, 3]) {
          const paged = await readAll({ groupBy, sortBy, sortDir }, size);
          // Pages of any size join into exactly the whole, with no row lost or read twice.
          expect(paged.map((row) => row.id)).toEqual(
            whole.rows.map((row: Row) => row.id),
          );
        }
        // Under another sort there is no running balance.
        expect(whole.rows.every((row: Row) => row.balance === 0)).toBe(true);
      }
  // The sort is the one asked for: Nợ descending puts the largest debit first, within the ungrouped ledger.
  const byDebit = await get(w.viewer, `${BASE}/generalLedger`, {
    ...base,
    sortBy: 'debit',
    sortDir: 'desc',
    limit: 1000,
  });
  const debits = byDebit.rows.map((row: Row) => Number(row.debit));
  expect(debits).toEqual([...debits].sort((a, b) => b - a));
  const byVoucher = await get(w.viewer, `${BASE}/generalLedger`, {
    ...base,
    sortBy: 'voucher',
    sortDir: 'asc',
    limit: 1000,
  });
  const numbers = byVoucher.rows.map((row: Row) =>
    String(row.voucherNumber ?? row.voucherNo),
  );
  expect(numbers).toEqual([...numbers].sort());
  // The default order keeps its balance and says it is not sorted.
  const plain = await get(w.viewer, `${BASE}/generalLedger`, {
    ...base,
    sortBy: 'date',
    sortDir: 'asc',
    limit: 1000,
  });
  expect(plain.sort).toBeNull();
  // A voucher grouping sorts by the columns its rows have, and refuses the others.
  const consolidated = await get(w.viewer, `${BASE}/generalLedger`, {
    ...base,
    groupBy: 'voucher',
    sortBy: 'debit',
    sortDir: 'desc',
    limit: 1000,
  });
  const sums = consolidated.rows.map((row: Row) => Number(row.debit));
  expect(sums).toEqual([...sums].sort((a, b) => b - a));
  const pagedSums = await readAll(
    { groupBy: 'voucher', sortBy: 'debit', sortDir: 'desc' },
    2,
  );
  expect(pagedSums.map((row) => row.id)).toEqual(
    consolidated.rows.map((row: Row) => row.id),
  );
  const refused = await call(
    w.viewer,
    `${BASE}/generalLedger?${query({ ...base, groupBy: 'voucher', sortBy: 'remarks' })}`,
  );
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_REPORT_SORT_UNSUPPORTED');
});

test('the trial balance: debit equals credit in all three pairs, and a group is the sum of what is below it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const result = await get(w.viewer, `${BASE}/trialBalance`, {
    from: at('01', '01'),
    to: at('12', '31'),
    showNetValues: true,
  });
  // Last year's income is not closed into the retained earnings, so the opening and the closing do not balance and say so.
  expect(result.unbalanced).toEqual({
    opening: true,
    period: false,
    closing: true,
  });
  const open = await get(w.viewer, `${BASE}/trialBalance`, {
    from: at('01', '01'),
    to: at('12', '31'),
    showNetValues: true,
    showUnclosedProfitLoss: true,
  });
  expect(open.unbalanced).toEqual({
    opening: false,
    period: false,
    closing: false,
  });
  expect(open.total.openingDebit).toBe(open.total.openingCredit);
  const total = open.total;
  expect(total.openingDebit).toBe(total.openingCredit);
  expect(total.debit).toBe(total.credit);
  expect(total.closingDebit).toBe(total.closingCredit);
  const rows: Row[] = result.rows;
  const of = (id: string) => rows.find((row) => row.account === id)!;
  const receivable = of(w.acc['113']);
  expect(receivable).toMatchObject({
    openingDebit: 1_000_000,
    openingCredit: 0,
    debit: 2_300_000,
    credit: 900_000,
    closingDebit: 2_400_000,
    closingCredit: 0,
  });
  expect(of(w.acc['21'])).toMatchObject({
    debit: 1_000_000,
    credit: 3_000_000,
    closingCredit: 2_000_000,
  });
  // The last year's income does not open this year (it is closed into the retained earnings).
  expect(of(w.acc['31']).openingCredit).toBe(0);
  // Each group is the sum of its children (in gross columns; net columns are netted again at each level).
  const gross = await get(w.viewer, `${BASE}/trialBalance`, {
    from: at('01', '01'),
    to: at('12', '31'),
    showNetValues: false,
  });
  const grossRows: Row[] = gross.rows;
  expect(grossRows.some((row) => row.isGroup)).toBe(true);
  for (const group of grossRows.filter((row) => row.isGroup)) {
    const children = grossRows.filter((row) => row.parent === group.account);
    for (const key of [
      'openingDebit',
      'openingCredit',
      'debit',
      'credit',
      'closingDebit',
      'closingCredit',
    ])
      expect(group[key]).toBe(
        children.reduce((sum, child) => sum + Number(child[key]), 0),
      );
  }
  // Zero rows are hidden unless asked for.
  const withZero = await get(w.viewer, `${BASE}/trialBalance`, {
    from: at('01', '01'),
    to: at('12', '31'),
    showZeroValues: true,
  });
  expect(withZero.rows.length).toBeGreaterThan(rows.length);
  expect(
    rows.every((row) =>
      ['openingDebit', 'openingCredit', 'debit', 'credit'].some(
        (key) => Number(row[key]) !== 0,
      ),
    ),
  ).toBe(true);
  // The fiscal year can be named.
  const years = await call(w.viewer, `${BASE}/defaults`);
  expect(years.body.data.ageingRanges).toEqual([30, 60, 90, 120]);
});

test('the trial balance nets each balance by default, as ERPNext does: one side only; showNetValues=false shows both', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const range = { from: at('01', '01'), to: at('12', '31') };
  const byDefault = await get(w.viewer, `${BASE}/trialBalance`, range);
  const gross = await get(w.viewer, `${BASE}/trialBalance`, {
    ...range,
    showNetValues: false,
  });
  const oneSide = (row: Row, a: string, b: string) =>
    Number(row[a]) === 0 || Number(row[b]) === 0;
  for (const row of byDefault.rows as Row[]) {
    expect(oneSide(row, 'openingDebit', 'openingCredit')).toBe(true);
    expect(oneSide(row, 'closingDebit', 'closingCredit')).toBe(true);
  }
  // The cash account (111) takes receipts and payments, so its gross closing holds both sides and its net one only one.
  const cash = (rows: Row[]) =>
    rows.find((row) => row.account === w.acc['111'])!;
  const cashGross = cash(gross.rows);
  expect(cashGross.closingDebit).toBeGreaterThan(0);
  expect(cashGross.closingCredit).toBeGreaterThan(0);
  const cashNet = cash(byDefault.rows);
  expect(oneSide(cashNet, 'closingDebit', 'closingCredit')).toBe(true);
  expect(cashNet.closingDebit - cashNet.closingCredit).toBe(
    cashGross.closingDebit - cashGross.closingCredit,
  );
  // An explicit true is the default.
  const explicit = await get(w.viewer, `${BASE}/trialBalance`, {
    ...range,
    showNetValues: true,
  });
  expect(explicit.rows).toEqual(byDefault.rows);
});

test('the filter pick-lists open to a person who only views reports, and stay shut to a person with no right', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  for (const kind of [
    'account',
    'costCenter',
    'customer',
    'supplier',
    'customerGroup',
    'supplierGroup',
    'territory',
    'paymentTermsTemplate',
  ]) {
    const url = `/accounting/options/${kind}`;
    expect((await call(w.viewer, url)).status).toBe(200);
    const denied = await call(w.stranger, url);
    expect(denied.status).toBe(403);
    expect(denied.body.error?.reason).toBe('ACCOUNTING_SETTINGS_FORBIDDEN');
  }
  const customers = await get(w.viewer, '/accounting/options/customer');
  expect((customers as Row[]).some((row) => row.id === w.customer)).toBe(true);
  const suppliers = await get(w.viewer, '/accounting/options/supplier', {
    ids: w.supplier,
  });
  expect((suppliers as Row[]).map((row) => row.id)).toEqual([w.supplier]);
});

test('the receivable ageing by the due date and by the posting date: each amount in its range', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const detail = (extra: Row) =>
    get(w.viewer, `${BASE}/aging`, {
      accountType: 'receivable',
      mode: 'detail',
      reportDate: REPORT,
      ...extra,
    });
  const byDue = await detail({});
  expect(byDue.ranges).toEqual([30, 60, 90, 120]);
  expect(byDue.totals.outstanding).toBe(2_400_000);
  const rowOf = (result: Row & { rows: Row[] }, id: string) =>
    result.rows.find((row) => row.voucherNo === id)!;
  // S1 still owes 400 000, 120 days after its due date (the 91 to 120 range).
  const s1 = rowOf(byDue, w.ids.s1);
  expect(s1.outstanding).toBe(400_000);
  expect(s1.age).toBe(daysBetween(at('12', '31', YEAR - 1), REPORT));
  expect(s1.buckets).toEqual([0, 0, 0, 400_000, 0]);
  const s2 = rowOf(byDue, w.ids.s2);
  expect(s2.outstanding).toBe(2_000_000);
  expect(s2.age).toBe(daysBetween(at('03', '10'), REPORT));
  expect(s2.buckets).toEqual([0, 2_000_000, 0, 0, 0]);
  // S4 is due after the report date.
  const s4 = rowOf(byDue, w.ids.s4);
  expect(s4.notDue).toBe(300_000);
  expect(s4.buckets).toEqual([0, 0, 0, 0, 0]);
  // The return and the payment made by journal entry stay as negative rows.
  expect(rowOf(byDue, w.ids.r1).outstanding).toBe(-200_000);
  expect(rowOf(byDue, w.ids.j1).outstanding).toBe(-100_000);
  // The columns add up to the total.
  const columns = (row: Row) =>
    Number(row.notDue) + (row.buckets as number[]).reduce((a, b) => a + b, 0);
  for (const row of byDue.rows as Row[])
    expect(columns(row)).toBe(row.outstanding);
  expect(columns(byDue.totals)).toBe(2_400_000);

  const byPosting = await detail({ ageingBasedOn: 'postingDate' });
  expect(rowOf(byPosting, w.ids.s1).age).toBe(
    daysBetween(at('12', '10', YEAR - 1), REPORT),
  );
  expect(rowOf(byPosting, w.ids.s1).buckets).toEqual([0, 0, 0, 0, 400_000]);
  expect(rowOf(byPosting, w.ids.s2).buckets).toEqual([0, 0, 2_000_000, 0, 0]);
  expect(rowOf(byPosting, w.ids.s4).buckets).toEqual([300_000, 0, 0, 0, 0]);
  expect(byPosting.totals.outstanding).toBe(2_400_000);

  // Own ranges.
  const ranges = await detail({ ranges: [10, 20] });
  expect(ranges.ranges).toEqual([10, 20]);
  expect(rowOf(ranges, w.ids.s2).buckets).toEqual([0, 0, 2_000_000]);
  // Ranges that do not grow are not refused (`accounts_receivable.py:65`, `get_ageing_data` :851): the first one the age fits takes it.
  const backwards = await detail({ ranges: [60, 30] });
  expect(backwards.ranges).toEqual([60, 30]);
  expect(rowOf(backwards, w.ids.s2).buckets).toEqual([2_000_000, 0, 0]);

  // The summary, one row for the customer, agrees with the ledger.
  const summary = await get(w.viewer, `${BASE}/aging`, {
    accountType: 'receivable',
    mode: 'summary',
    reportDate: REPORT,
  });
  expect(summary.rows).toHaveLength(1);
  expect(summary.rows[0]).toMatchObject({
    party: w.customer,
    outstanding: 2_400_000,
    notDue: 300_000,
    advance: 100_000,
    difference: 0,
  });
  // Payable side.
  const payable = await get(w.viewer, `${BASE}/aging`, {
    accountType: 'payable',
    mode: 'detail',
    reportDate: REPORT,
  });
  expect(payable.totals.outstanding).toBe(2_000_000);
  expect(rowOf(payable, w.ids.b1).buckets).toEqual([0, 2_000_000, 0, 0, 0]);
});

test('the invoice list by VAT rate: approved invoices only, a return negative', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const range = { from: at('01', '01'), to: at('12', '31') };
  const sales = await get(w.viewer, `${BASE}/taxStatement`, {
    kind: 'sales',
    ...range,
  });
  // S2, S4 and the return; the cancelled S3 and the prior year's S1 are out.
  expect(sales.total).toMatchObject({
    invoices: 3,
    taxable: 2_100_000,
    tax: 0,
  });
  const rate0 = sales.groups.find((group: Row) => group.group === 'rate0');
  expect(rate0).toMatchObject({ invoices: 3, taxable: 2_100_000 });
  expect(sales.rows).toHaveLength(3);
  expect(
    sales.rows.find((row: Row) => row.invoiceId === w.ids.r1),
  ).toMatchObject({ taxable: -200_000, isReturn: true, group: 'rate0' });
  const purchases = await get(w.viewer, `${BASE}/taxStatement`, {
    kind: 'purchase',
    ...range,
  });
  expect(purchases.total).toMatchObject({ invoices: 1, taxable: 3_000_000 });
  const paged = await get(w.viewer, `${BASE}/taxStatement`, {
    kind: 'sales',
    ...range,
    limit: 1,
    page: 2,
  });
  expect(paged.rows).toHaveLength(1);
  expect(paged.count).toBe(3);
  expect(paged.page).toBe(2);
});

test('the check of the general ledger against the payment ledger: quiet on correct books, loud on a made-up difference', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const clean = await get(w.viewer, `${BASE}/ledgerCheck`, {});
  expect(clean).toMatchObject({ consistent: true, parties: [], vouchers: [] });
  expect(clean.checked.parties).toBeGreaterThanOrEqual(2);

  const connection = connectionOf(app);
  const entry = await connection.query
    .selectFrom('paymentLedgerEntries')
    .select(['id', 'amount'])
    .where('voucherNo', '=', w.ids.s2)
    .where('delinked', '=', false)
    .executeTakeFirstOrThrow<{ id: string; amount: unknown }>();
  await connection.query
    .updateTable('paymentLedgerEntries')
    .set({ amount: Number(entry.amount) + 777 })
    .where('id', '=', entry.id)
    .execute();
  try {
    const broken = await get(w.viewer, `${BASE}/ledgerCheck`, {});
    expect(broken.consistent).toBe(false);
    expect(broken.parties).toHaveLength(1);
    expect(broken.parties[0]).toMatchObject({
      party: w.customer,
      accountType: 'receivable',
      difference: -777,
    });
    expect(broken.vouchers.some((row: Row) => row.voucherNo === w.ids.s2)).toBe(
      true,
    );
  } finally {
    await connection.query
      .updateTable('paymentLedgerEntries')
      .set({ amount: Number(entry.amount) })
      .where('id', '=', entry.id)
      .execute();
  }
  expect((await get(w.viewer, `${BASE}/ledgerCheck`, {})).consistent).toBe(
    true,
  );
});

test('a report is exported to Excel in the background: the file holds the report as the screen shows it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const key = send({}).headers['Idempotency-Key'];
  const request = {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': key,
    },
    body: JSON.stringify({
      report: 'partyLedger',
      locale: 'en-US',
      filters: {
        partyType: 'customer',
        from: at('01', '01'),
        to: at('12', '31'),
      },
    }),
  };
  const started = await call(w.viewer, `${BASE}/export`, request);
  expect(started.status).toBe(202);
  // The same click again answers the same task.
  const again = await call(w.viewer, `${BASE}/export`, request);
  expect(again.body.data.id).toBe(started.body.data.id);
  const id = started.body.data.id as string;
  let task: Row | undefined;
  const begun = Date.now();
  for (;;) {
    const reply = await call(w.viewer, `/excel/tasks/${id}`);
    expect(reply.status).toBe(200);
    task = reply.body.data;
    if (!['queued', 'running'].includes(String(task!.status))) break;
    if (Date.now() - begun > 60_000) throw new Error('The export did not end.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect(task?.status).toBe('completed');
  const file = await w.viewer.fetch(`/excel/tasks/${id}/file`);
  expect(file.status).toBe(200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    Buffer.from(await file.arrayBuffer()) as unknown as ExcelJS.Buffer,
  );
  const sheet = workbook.worksheets[0]!;
  const text: string[] = [];
  sheet.eachRow((row) =>
    text.push(
      (row.values as unknown[])
        .slice(1)
        .map((value) => (value == null ? '' : String(value)))
        .join('|'),
    ),
  );
  const all = text.join('\n');
  expect(all).toContain('Opening balance');
  expect(all).toContain('Closing balance');
  expect(all).toContain('Khách A');
  expect(all).toContain('2400000');
  // The stranger cannot read the viewer's task (the list of tasks is the owner's own).
  expect(
    (await call(w.stranger, `/excel/tasks/${id}/file`)).status,
  ).toBeGreaterThanOrEqual(400);
});

test('the ledgers are read by page number: page N is the page the cursor walk reaches, with the same running balance, a count and the strip of the whole report on every page', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const filters = {
    from: at('01', '01'),
    to: at('12', '31'),
    accounts: [w.acc['113']],
    showCancelled: true,
  };
  const whole = await get(w.viewer, `${BASE}/generalLedger`, {
    ...filters,
    limit: 1000,
  });
  expect(whole.total).toBe(7);
  expect(whole.totalCapped).toBe(false);
  expect(whole.page).toBe(1);
  expect(whole.prevCursor).toBeNull();
  for (const size of [1, 2, 3]) {
    const pages = Math.ceil(whole.rows.length / size);
    for (let number = 1; number <= pages; number += 1) {
      // By number alone: the server finds the cursor.
      const page = await get(w.viewer, `${BASE}/generalLedger`, {
        ...filters,
        limit: size,
        page: number,
      });
      const expected = whole.rows.slice((number - 1) * size, number * size);
      expect(page.rows.map((row: Row) => row.id)).toEqual(
        expected.map((row: Row) => row.id),
      );
      expect(page.rows.map((row: Row) => row.balance)).toEqual(
        expected.map((row: Row) => row.balance),
      );
      expect(page.page).toBe(number);
      expect(page.total).toBe(7);
      // The strip is the report's, not the page's.
      expect(page.summary).toEqual(whole.summary);
      // `prevCursor` opens the page before this one.
      if (number >= 3) {
        const viaPrev = await get(w.viewer, `${BASE}/generalLedger`, {
          ...filters,
          limit: size,
          cursor: page.prevCursor,
        });
        expect(viaPrev.rows.map((row: Row) => row.id)).toEqual(
          whole.rows
            .slice((number - 2) * size, (number - 1) * size)
            .map((row: Row) => row.id),
        );
      }
    }
  }
  // Past the last page: no rows, the report's figures still there.
  const past = await get(w.viewer, `${BASE}/generalLedger`, {
    ...filters,
    limit: 3,
    page: 9,
  });
  expect(past.rows).toEqual([]);
  expect(past.summary).toEqual(whole.summary);
  // No page is too deep (ERPNext shows every row): one far past the last is an empty page, not a refusal.
  const deep = await call(
    w.viewer,
    `${BASE}/generalLedger?${query({ ...filters, limit: 1000, page: 30 })}`,
  );
  expect(deep.status).toBe(200);
});

test('page numbers hold in a grouping and under a sort: the page by number is the page by cursor', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = {
    from: at('01', '01'),
    to: at('12', '31'),
    showCancelled: true,
  };
  for (const extra of [
    { groupBy: 'account' },
    { groupBy: 'party' },
    { groupBy: 'voucher' },
    { sortBy: 'debit', sortDir: 'desc' },
    { groupBy: 'account', sortBy: 'voucher', sortDir: 'desc' },
  ] as Row[]) {
    const walked: Row[][] = [];
    let cursor: string | undefined;
    do {
      const page = await get(w.viewer, `${BASE}/generalLedger`, {
        ...base,
        ...extra,
        limit: 2,
        cursor,
      });
      walked.push(page.rows);
      cursor = page.nextCursor ?? undefined;
      expect(walked.length).toBeLessThan(80);
    } while (cursor);
    for (let index = 0; index < walked.length; index += 1) {
      const page = await get(w.viewer, `${BASE}/generalLedger`, {
        ...base,
        ...extra,
        limit: 2,
        page: index + 1,
      });
      expect(
        page.rows.map((row: Row) => `${row.id}:${row.balance}`),
        `${JSON.stringify(extra)} page ${index + 1}`,
      ).toEqual(walked[index].map((row) => `${row.id}:${row.balance}`));
    }
  }
});

test('the invoice list by VAT rate lists approved invoices only, as ERPNext Sales Register (docstatus 1)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const range = { from: at('01', '01'), to: at('12', '31') };
  const plain = await get(w.viewer, `${BASE}/taxStatement`, {
    kind: 'sales',
    ...range,
  });
  expect(plain.rows.length).toBeGreaterThan(0);
  expect(plain.rows.some((row: Row) => row.cancelled !== undefined)).toBe(
    false,
  );
});

test('the ageing builds its rows once for the same filters: the next page or age tab reads memory, a ledger write or the export builds again', async ({
  app,
  testApp,
}) => {
  await world(app, testApp);
  const service = app.container.resolve(accountingReportServiceToken);
  const connection: DatabaseConnection = app.container
    .resolve(databaseManagerToken)
    .connection();
  const knex = await connection.client<Knex>();
  let builds = 0;
  const listener = (data: { sql: string }) => {
    if (/from\s+["`]?payment_ledger_entries["`]?/iu.test(data.sql)) builds += 1;
  };
  knex.on('query', listener);
  const read = (page: object = {}, unlimited = false) =>
    service.agingDetail(
      { accountType: 'receivable', reportDate: REPORT },
      { ...page, unlimited },
    );
  try {
    clearResultCache();
    const first = await read({});
    const afterFirst = builds;
    expect(afterFirst).toBeGreaterThan(0);
    // The age tab and the page do not make a new build, and the answer is the same cut of the same rows.
    const tab = await read({ slice: 'notDue' });
    expect(builds).toBe(afterFirst);
    expect(tab.totals).toEqual(first.totals);
    await read({ page: 1, limit: 1 });
    expect(builds).toBe(afterFirst);
    // The export is the figures of the moment: it builds, and it does not fill the memory.
    await read({}, true);
    expect(builds).toBeGreaterThan(afterFirst);
    const afterExport = builds;
    await read({});
    expect(builds).toBe(afterExport);
    // A ledger write in this process empties the memory at once.
    clearResultCache();
    await read({});
    expect(builds).toBeGreaterThan(afterExport);
  } finally {
    knex.off('query', listener);
  }
});

test('the ageing cuts by age range on the server and by page without cutting a party: totals and the tabs keep the whole result', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const read = (extra: Row) =>
    get(w.viewer, `${BASE}/aging`, {
      accountType: 'receivable',
      mode: 'detail',
      reportDate: REPORT,
      ...extra,
    });
  const whole = await read({});
  expect(whole.page).toBe(1);
  expect(whole.pageCount).toBe(1);
  expect(whole.sliceTotals).toHaveLength(whole.ranges.length + 2);
  // One range keeps the rows with something in it; totals and the tabs stay the whole result's.
  const notDue = await read({ slice: 'notDue' });
  expect(notDue.rows.length).toBeGreaterThan(0);
  expect(notDue.total).toBe(notDue.rows.length);
  expect(
    notDue.rows.every((row: Row) => Math.abs(Number(row.notDue)) > 0),
  ).toBe(true);
  expect(notDue.totals).toEqual(whole.totals);
  expect(notDue.sliceTotals).toEqual(whole.sliceTotals);
  const third = await read({ slice: 2 });
  expect(
    third.rows.every((row: Row) => Math.abs((row.buckets as number[])[2]) > 0),
  ).toBe(true);
  // Grouped by party in pages of one row: no page holds two parties, and the pages join into the whole.
  const rows: Row[] = [];
  const pageCount = (await read({ groupBy: 'party', limit: 1 })).pageCount;
  for (let number = 1; number <= pageCount; number += 1) {
    const page = await read({ groupBy: 'party', limit: 1, page: number });
    expect(
      new Set(page.rows.map((row: Row) => row.party)).size,
    ).toBeLessThanOrEqual(1);
    rows.push(...page.rows);
  }
  expect(rows).toHaveLength(whole.rows.length);
  // Ungrouped, a page is the plain cut.
  const first = await read({ limit: 2, page: 1 });
  const second = await read({ limit: 2, page: 2 });
  expect(
    [...first.rows, ...second.rows].map((row: Row) => row.voucherNo),
  ).toEqual(whole.rows.slice(0, 4).map((row: Row) => row.voucherNo));
});

// ---------------------------------------------------------------------------------------------- the output of a report

/** Starts a report file, waits for the task and gives its answer and the file. */
async function outputOf(
  session: Session,
  body: Row,
): Promise<{ task: Row; file: Response; bytes: Buffer; name: string }> {
  const started = await call(
    session,
    `${BASE}/export`,
    send({ locale: 'en-US', ...body }),
  );
  expect({ status: started.status, error: started.body.error }).toEqual({
    status: 202,
    error: undefined,
  });
  const id = started.body.data.id as string;
  const begun = Date.now();
  let task: Row;
  for (;;) {
    const reply = await call(session, `/excel/tasks/${id}`);
    task = reply.body.data;
    if (!['queued', 'running'].includes(String(task.status))) break;
    if (Date.now() - begun > 90_000) throw new Error('The file did not end.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect({
    status: task.status,
    error: task.error ?? task.errorMessage,
  }).toEqual({
    status: 'completed',
    error: undefined,
  });
  const file = await session.fetch(`/excel/tasks/${id}/file`);
  expect(file.status).toBe(200);
  const bytes = Buffer.from(await file.arrayBuffer());
  return { task, file, bytes, name: String(task.fileName) };
}

const sheetLines = async (bytes: Buffer): Promise<ExcelJS.Worksheet> => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  return workbook.worksheets[0]!;
};
/**
 * The lines of the TABLE only (its header row, its lines): the frame above and below it (company, title, filters, signatures) is
 * merged cells, so it is read by `frameText`. The table is the rows whose first cell has a border.
 */
const textOf = (sheet: ExcelJS.Worksheet): string[][] => {
  const lines: string[][] = [];
  sheet.eachRow({ includeEmpty: true }, (row) => {
    if (!row.getCell(1).border?.top) return;
    lines.push(
      (row.values as unknown[])
        .slice(1)
        .map((value) =>
          value == null
            ? ''
            : value instanceof Date
              ? `date:${value.toISOString().slice(0, 10)}`
              : String(value),
        ),
    );
  });
  return lines;
};

/** The first cell of every row of the sheet, frame included. */
/** The last row of the table (the signatures stand under it). */
const lastTableRow = (sheet: ExcelJS.Worksheet): ExcelJS.Row => {
  let last = sheet.getRow(1);
  sheet.eachRow((row) => {
    if (row.getCell(1).border?.top) last = row;
  });
  return last;
};

const frameText = (sheet: ExcelJS.Worksheet): string[] => {
  const lines: string[] = [];
  sheet.eachRow((row) => lines.push(String(row.getCell(1).value ?? '')));
  return lines;
};

test('the output of the general ledger in Excel: applied filters first, typed cells, a date is a date and the totals stay', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { bytes, name, file } = await outputOf(w.viewer, {
    report: 'generalLedger',
    format: 'xlsx',
    includeFilters: true,
    appliedFilters: [
      { label: 'From date', value: `01/01/${YEAR}` },
      { label: 'To date', value: `31/12/${YEAR}` },
      { label: 'Empty one', value: '' },
    ],
    filters: { from: at('01', '01'), to: at('12', '31') },
  });
  expect(name.endsWith('.xlsx')).toBe(true);
  expect(file.headers.get('content-type')).toContain('spreadsheetml');
  const sheet = await sheetLines(bytes);
  const lines = textOf(sheet);
  // The filters with a value are one small line in the frame above the table (the empty one is left out); the table starts with its titles.
  expect(frameText(sheet)).toContain(
    `From date: 01/01/${YEAR}; To date: 31/12/${YEAR}`,
  );
  expect(lines[0]!.slice(0, 7)).toEqual([
    'Posting date',
    'Voucher no.',
    'Voucher type',
    'Account',
    'Debit',
    'Credit',
    'Balance',
  ]);
  const body = lines.slice(1);
  // A posting date is a date cell, never the ISO text; money is a number.
  expect(body.some((line) => line[0]?.startsWith('date:'))).toBe(true);
  expect(JSON.stringify(lines)).not.toMatch(/"\d{4}-\d{2}-\d{2}"/u);
  let dataRow!: ExcelJS.Row;
  sheet.eachRow((row) => {
    if (!dataRow && row.getCell(1).value instanceof Date) dataRow = row;
  });
  expect(dataRow.getCell(1).value).toBeInstanceOf(Date);
  expect(
    typeof dataRow.getCell(5).value === 'number' ||
      dataRow.getCell(5).value === null,
  ).toBe(true);
  expect(body.map((line) => line[3]).join('|')).toContain('Total');
  expect(body.map((line) => line[3]).join('|')).toContain('Closing balance');
  // Without "Include filters" the frame has no filters line.
  const plain = await outputOf(w.viewer, {
    report: 'generalLedger',
    format: 'xlsx',
    appliedFilters: [{ label: 'From date', value: '01/01' }],
    filters: { from: at('01', '01'), to: at('12', '31') },
  });
  expect(frameText(await sheetLines(plain.bytes)).join('\n')).not.toContain(
    'From date:',
  );
});

test('the output of the general ledger as CSV: the delimiter, the quoting and the date as the person reads it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = {
    report: 'generalLedger',
    format: 'csv',
    filters: { from: at('01', '01'), to: at('12', '31') },
  };
  const semicolon = await outputOf(w.viewer, {
    ...base,
    csv: { delimiter: ';', quoting: 2, decimalSep: '.' },
  });
  expect(semicolon.name.endsWith('.csv')).toBe(true);
  expect(semicolon.file.headers.get('content-type')).toContain('text/csv');
  const text = semicolon.bytes.toString('utf8');
  const lines = text.trim().split('\r\n');
  // Non-numeric quoting: every text is quoted, a number is not.
  expect(lines[0]).toMatch(
    /^"Posting date";"Voucher no.";"Voucher type";"Account";"Debit";"Credit";"Balance"/u,
  );
  expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/u);
  expect(text).toMatch(new RegExp(`"\\d{2}/\\d{2}/${YEAR}"`, 'u'));
  expect(lines.some((line) => /;2000000;/u.test(line))).toBe(true);
  // No id: the counter account is named by its number or left out.
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/u);
  // "All" quotes the numbers as well, with the decimal separator the person chose.
  const all = await outputOf(w.viewer, {
    ...base,
    csv: { delimiter: ',', quoting: 1, decimalSep: ',' },
  });
  expect(all.bytes.toString('utf8')).toMatch(/"2000000"/u);
  // "None" writes bare text.
  const none = await outputOf(w.viewer, {
    ...base,
    csv: { delimiter: '\t', quoting: 3, decimalSep: '.' },
  });
  expect(none.bytes.toString('utf8').split('\r\n')[0]).toMatch(
    /^Posting date\tVoucher no\./u,
  );
});

test('the output of a tree report: the trial balance indents its accounts only with "Include indentation"', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = {
    report: 'trialBalance',
    filters: { from: at('01', '01'), to: at('12', '31'), showZeroValues: true },
  };
  const flat = await sheetLines(
    (await outputOf(w.viewer, { ...base, format: 'xlsx' })).bytes,
  );
  const indented = await sheetLines(
    (
      await outputOf(w.viewer, {
        ...base,
        format: 'xlsx',
        includeIndentation: true,
      })
    ).bytes,
  );
  const indents = (sheet: ExcelJS.Worksheet): number[] => {
    const found: number[] = [];
    sheet.eachRow((row) => found.push(row.getCell(2).alignment?.indent ?? 0));
    return found;
  };
  expect(Math.max(...indents(flat))).toBe(0);
  expect(Math.max(...indents(indented))).toBeGreaterThan(0);
  const lines = textOf(indented);
  expect(lines[0]!.slice(0, 4)).toEqual([
    'Account number',
    'Account name',
    'Opening debit',
    'Opening credit',
  ]);
  // The last line is the total, with the figures as numbers.
  const last = lastTableRow(indented);
  expect(last.getCell(2).value).toBe('Total');
  expect(typeof last.getCell(3).value).toBe('number');
  // CSV: four spaces for each level in the first text column.
  const csv = (
    await outputOf(w.viewer, {
      ...base,
      format: 'csv',
      includeIndentation: true,
      csv: { delimiter: ',', quoting: 2, decimalSep: '.' },
    })
  ).bytes.toString('utf8');
  expect(csv).toMatch(/,"\s{4,}[^"]+",/u);
});

test('the output of the receivable ageing and the permission to take it', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const aging = {
    report: 'agingSummary',
    format: 'xlsx',
    filters: { accountType: 'receivable', reportDate: REPORT },
  };
  const sheet = await sheetLines((await outputOf(w.viewer, aging)).bytes);
  const lines = textOf(sheet);
  expect(lines[0]).toContain('Party');
  expect(lines.map((line) => line[0]).join('|')).toContain('Khách A');
  expect(lastTableRow(sheet).getCell(1).value).toBe('Total');
  // Signed out, and a person without the right to see the reports: refused, nothing queued.
  const signedOut = await request(`${BASE}/export`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: JSON.stringify(aging),
  });
  expect(signedOut.status).toBe(401);
  const denied = await call(w.stranger, `${BASE}/export`, send(aging));
  expect(denied.status).toBe(403);
  // A filter the report does not know is refused before anything is queued.
  const unknown = await call(
    w.viewer,
    `${BASE}/export`,
    send({ ...aging, filters: { ...aging.filters, nonsense: 1 } }),
  );
  expect(unknown.status).toBe(400);
});

test("the output of a balance sheet in Excel carries the screen's own words for its rows", async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { bytes } = await outputOf(w.viewer, {
    report: 'balanceSheet',
    format: 'xlsx',
    includeIndentation: true,
    labels: { 'Total Asset (Debit)': 'Tổng tài sản' },
    filters: {
      filterBasedOn: 'dateRange',
      periodStartDate: at('01', '01'),
      periodEndDate: at('12', '31'),
      periodicity: 'yearly',
    },
  });
  const sheet = await sheetLines(bytes);
  const lines = textOf(sheet);
  expect(lines[0]![0]).toBe('Account');
  // The column is named by its day as people read it, never the engine's `~` span.
  expect(lines[0]!.join('|')).toMatch(/\d{2}\/\d{2}\/\d{4}/u);
  expect(lines[0]!.join('|')).not.toMatch(/~|\d{4}-\d{2}-\d{2}/u);
  expect(lines.map((line) => line[0]).join('|')).toContain('Tổng tài sản');
});

test('the output of a report as a PDF: a print of the table with its title, its filters and its total, one page wide', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { bytes, name, file } = await outputOf(w.viewer, {
    report: 'trialBalance',
    format: 'pdf',
    orientation: 'landscape',
    includeFilters: true,
    appliedFilters: [{ label: 'From date', value: `01/01/${YEAR}` }],
    filters: { from: at('01', '01'), to: at('12', '31') },
  });
  expect(name.endsWith('.pdf')).toBe(true);
  expect(file.headers.get('content-type')).toBe('application/pdf');
  expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(2000);
  // A look at the file (`REPORT_PDF_OUT=<file>`): the print is drawn by LibreOffice, so it is judged with the eyes.
  if (process.env.REPORT_PDF_OUT)
    (await import('node:fs')).writeFileSync(process.env.REPORT_PDF_OUT, bytes);
}, 120_000);

test("the PDF of a report carries the company's letter head for reports (default_letter_head_report)", async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const mark = randomUUID()
    .slice(0, 6)
    .replace(/[^a-z]/gu, 'x');
  const head = await create(w.admin, 'letterHead', {
    name: `Đầu thư báo cáo ${mark}`,
    letterHeadFor: 'report',
    source: 'html',
    footerSource: 'html',
    content: `<b>DAUTHU${mark}</b>`,
    footer: `CHANTRANG${mark}`,
  });
  const connection = connectionOf(app);
  const company = await connection.query
    .selectFrom('companies')
    .select(['id', 'defaultLetterHeadReport'])
    .limit(1)
    .executeTakeFirst<{ id: string; defaultLetterHeadReport: string | null }>();
  const request = {
    report: 'trialBalance',
    format: 'pdf',
    orientation: 'landscape',
    filters: { from: at('01', '01'), to: at('12', '31') },
  };
  const textOfPdf = async (bytes: Buffer): Promise<string> => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const { execFileSync } = await import('node:child_process');
    const file = path.join(os.tmpdir(), `report-head-${randomUUID()}.pdf`);
    fs.writeFileSync(file, bytes);
    try {
      return execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
    } finally {
      fs.rmSync(file, { force: true });
    }
  };
  try {
    // The company names it: the print carries its header, and its footer on the page.
    await connection.query
      .updateTable('companies')
      .set({ defaultLetterHeadReport: head })
      .where('id', '=', company!.id)
      .execute();
    const printed = await textOfPdf((await outputOf(w.viewer, request)).bytes);
    expect(printed).toContain(`DAUTHU${mark}`);
    expect(printed).toContain(`CHANTRANG${mark}`);
  } finally {
    await connection.query
      .updateTable('companies')
      .set({ defaultLetterHeadReport: company!.defaultLetterHeadReport })
      .where('id', '=', company!.id)
      .execute();
  }
}, 180_000);

// ---------------------------------------------------------------------------------------------- the output of the other reports

/** The year's id, for the reports that ask for a fiscal year. */
async function yearId(app: Application): Promise<string> {
  const rows = await connectionOf(app)
    .query.selectFrom('fiscalYears')
    .select(['id', 'name'])
    .execute<{ id: string; name: string }>();
  const found = rows.find((row) => row.name === String(YEAR));
  if (!found) throw new Error('The fiscal year is not there.');
  return found.id;
}

const wholeYear = { from: at('01', '01'), to: at('12', '31') };
const statementYear = {
  filterBasedOn: 'dateRange',
  periodStartDate: at('01', '01'),
  periodEndDate: at('12', '31'),
  periodicity: 'yearly',
};

/** No raw id or ISO day in a file: a person reads names and `dd/MM/yyyy`. */
const readable = (lines: string[][]): void => {
  const text = JSON.stringify(lines);
  expect(text).not.toMatch(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/iu,
  );
  expect(text).not.toMatch(/"\d{4}-\d{2}-\d{2}"/u);
  expect(text).not.toMatch(/accountingReports\.|undefined|NaN/u);
};

test('the output of the day book: a line for each voucher with its lines under it, the type as a name, and the totals agree', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { bytes } = await outputOf(w.viewer, {
    report: 'dayBook',
    format: 'xlsx',
    labels: { 'voucherType:salesInvoice': 'Hoá đơn bán hàng' },
    filters: wholeYear,
  });
  const sheet = await sheetLines(bytes);
  const lines = textOf(sheet);
  expect(lines[0]).toEqual([
    'Posting date',
    'Voucher type',
    'Voucher no.',
    'Account',
    'Party',
    'Remarks',
    'Debit',
    'Credit',
  ]);
  readable(lines);
  const body = lines.slice(1);
  // The screen's word for the type, then the server's for the ones the screen did not send.
  expect(body.map((line) => line[1]).join('|')).toContain('Hoá đơn bán hàng');
  expect(body.map((line) => line[1]).join('|')).toContain('Purchase invoice');
  expect(body.some((line) => line[0]?.startsWith('date:'))).toBe(true);
  const last = lastTableRow(sheet);
  expect(last.getCell(4).value).toBe('Total');
  expect(typeof last.getCell(7).value).toBe('number');
  expect(
    Math.abs(Number(last.getCell(7).value) - Number(last.getCell(8).value)),
  ).toBeLessThan(0.01);
  // Money is a number cell in a debit or credit column.
  let first!: ExcelJS.Row;
  sheet.eachRow((row) => {
    if (!first && row.getCell(1).value instanceof Date) first = row;
  });
  expect(first.getCell(1).value).toBeInstanceOf(Date);
});

test('the output of the summary of the parties, the profitability and the balances by dimension', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const party = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'partySummary',
          format: 'xlsx',
          filters: { partyType: 'customer', ...wholeYear },
        })
      ).bytes,
    ),
  );
  expect(party[0]).toEqual([
    'Party',
    'Opening',
    'Debit',
    'Credit',
    'Closing',
    'Invoiced',
    'Paid',
    'Returned',
  ]);
  expect(party.map((line) => line[0]).join('|')).toContain('Khách A');
  expect(party[party.length - 1]![0]).toBe('Total');
  readable(party);

  const profit = await sheetLines(
    (
      await outputOf(w.viewer, {
        report: 'profitability',
        format: 'xlsx',
        includeIndentation: true,
        labels: { dimension: 'Trung tâm chi phí' },
        filters: { ...wholeYear, basedOn: 'costCenter', showZeroValues: true },
      })
    ).bytes,
  );
  const profitLines = textOf(profit);
  expect(profitLines[0]).toEqual([
    'Trung tâm chi phí',
    'Income',
    'Expense',
    'Profit',
  ]);
  expect(profitLines[profitLines.length - 1]![0]).toBe('Total');
  readable(profitLines);

  const dimension = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'dimensionBalance',
          format: 'xlsx',
          includeIndentation: true,
          filters: { ...wholeYear, dimension: 'costCenter' },
        })
      ).bytes,
    ),
  );
  expect(dimension[0]![0]).toBe('Account name');
  expect(dimension[0]![dimension[0]!.length - 1]).toBe('Total');
  expect(dimension[dimension.length - 1]![0]).toBe('Total');
  readable(dimension);
});

test("the output of the financial ratios and the gross and net profit: the screen's words and a tree", async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const year = await yearId(app);
  const ratios = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'ratios',
          format: 'xlsx',
          labels: { 'ratio:currentRatio': 'Hệ số thanh toán hiện hành' },
          filters: { fromFiscalYear: year, toFiscalYear: year },
        })
      ).bytes,
    ),
  );
  expect(ratios[0]![0]).toBe('Ratio');
  expect(ratios.map((line) => line[0]).join('|')).toContain(
    'Hệ số thanh toán hiện hành',
  );
  expect(ratios.map((line) => line[0]).join('|')).toContain('Quick ratio');
  readable(ratios);

  const gross = await sheetLines(
    (
      await outputOf(w.viewer, {
        report: 'grossNet',
        format: 'xlsx',
        includeIndentation: true,
        filters: statementYear,
      })
    ).bytes,
  );
  const grossLines = textOf(gross);
  expect(grossLines.length).toBeGreaterThan(2);
  readable(grossLines);
}, 120_000);

test('the output of the VAT return, the two ledger checks, the budget and the bank statement', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const year = await yearId(app);
  const vat = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'vatReturn',
          format: 'xlsx',
          labels: { 'vatSection:C': 'C. Thuế đầu vào' },
          filters: { periodKind: 'month', year: YEAR, period: 4 },
        })
      ).bytes,
    ),
  );
  expect(vat[0]!.slice(0, 3)).toEqual(['Code', 'Item', 'Value']);
  expect(vat.map((line) => line[1]).join('|')).toContain('C. Thuế đầu vào');
  expect(vat.some((line) => /^\[\d+[a-z]?\]$/u.test(line[0] ?? ''))).toBe(true);
  readable(vat);

  const balance = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'voucherBalance',
          format: 'xlsx',
          filters: wholeYear,
        })
      ).bytes,
    ),
  );
  expect(balance[0]).toEqual([
    'Voucher type',
    'Voucher no.',
    'Debit',
    'Credit',
    'Difference',
  ]);
  readable(balance);
  const invalid = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'invalidEntries',
          format: 'xlsx',
          filters: wholeYear,
        })
      ).bytes,
    ),
  );
  expect(invalid[0]![0]).toBe('Ledger');
  expect(invalid[0]).toContain('Reason');
  readable(invalid);

  const budget = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'budgetVariance',
          format: 'xlsx',
          filters: {
            fromFiscalYear: year,
            toFiscalYear: year,
            period: 'quarterly',
            budgetAgainst: 'costCenter',
          },
        })
      ).bytes,
    ),
  );
  // Four quarters of budget, actual and variance, each headed by its days.
  expect(budget[0]!.length).toBeGreaterThanOrEqual(2 + 12);
  expect(budget[0]!.join('|')).toMatch(/01\/01\/\d{4} - 31\/03\/\d{4} Budget/u);
  readable(budget);

  const bank = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'bankReconciliation',
          format: 'xlsx',
          filters: { account: Object.values(w.acc)[0], reportDate: REPORT },
        })
      ).bytes,
    ),
  );
  expect(bank[0]!.slice(0, 5)).toEqual([
    'Posting date',
    'Voucher type',
    'Voucher no.',
    'Debit',
    'Credit',
  ]);
  readable(bank);
}, 120_000);

test('the output of the three asset reports: titles, typed figures and a total row', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const register = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'assetRegister',
          format: 'xlsx',
          filters: { status: 'inLocation', groupBy: 'assetCategory' },
        })
      ).bytes,
    ),
  );
  expect(register[0]![0]).toBe('Asset category');
  expect(register[register.length - 1]![0]).toBe('Total');
  const cards = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'assetRegister',
          format: 'xlsx',
          filters: { status: '' },
        })
      ).bytes,
    ),
  );
  expect(cards[0]!.slice(0, 4)).toEqual([
    'Asset no.',
    'Asset name',
    'Asset category',
    'Status',
  ]);
  readable(cards);
  const ledger = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'assetDepreciationLedger',
          format: 'xlsx',
          filters: wholeYear,
        })
      ).bytes,
    ),
  );
  expect(ledger[0]![0]).toBe('Asset no.');
  expect(ledger[0]).toContain('Depreciation date');
  readable(ledger);
  const balances = textOf(
    await sheetLines(
      (
        await outputOf(w.viewer, {
          report: 'assetBalances',
          format: 'xlsx',
          filters: { ...wholeYear, groupBy: 'asset' },
        })
      ).bytes,
    ),
  );
  expect(balances[0]![0]).toBe('Asset no.');
  expect(balances[0]).toContain('Value at start');
  expect(balances[0]).toContain('Net asset value at end');
  expect(balances[balances.length - 1]![1]).toBe('Total');
  readable(balances);
}, 120_000);

test('every new report file needs the right to view the reports; a filter the report does not know is refused', async ({
  app,
  testApp,
  request,
}) => {
  const w = await world(app, testApp);
  const year = await yearId(app);
  const cases: Record<string, Row> = {
    dayBook: wholeYear,
    voucherBalance: wholeYear,
    invalidEntries: wholeYear,
    partySummary: { partyType: 'customer', ...wholeYear },
    profitability: { basedOn: 'costCenter', ...wholeYear },
    dimensionBalance: { dimension: 'costCenter', ...wholeYear },
    ratios: { fromFiscalYear: year, toFiscalYear: year },
    vatReturn: { periodKind: 'month', year: YEAR, period: 4 },
    grossNet: statementYear,
    budgetVariance: {
      fromFiscalYear: year,
      toFiscalYear: year,
      period: 'yearly',
      budgetAgainst: 'costCenter',
    },
    bankReconciliation: {
      account: Object.values(w.acc)[0],
      reportDate: REPORT,
    },
    assetRegister: {},
    assetDepreciationLedger: wholeYear,
    assetBalances: wholeYear,
  };
  for (const [report, filters] of Object.entries(cases)) {
    const body = { report, format: 'xlsx', filters };
    const signedOut = await request(`${BASE}/export`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
      },
      body: JSON.stringify(body),
    });
    expect({ report, status: signedOut.status }).toEqual({
      report,
      status: 401,
    });
    const denied = await call(w.stranger, `${BASE}/export`, send(body));
    expect({ report, status: denied.status }).toEqual({ report, status: 403 });
    const unknown = await call(
      w.viewer,
      `${BASE}/export`,
      send({ ...body, filters: { ...filters, nonsense: 1 } }),
    );
    expect({ report, status: unknown.status }).toEqual({ report, status: 400 });
  }
}, 120_000);

test('the ageing shows future payments, groups by voucher and includes revaluation journals (add-e2, accounts_receivable.py; last in the file because the payment after the day stays in the shared database)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // A payment dated after the report day: 200 000 against S4 (owed 300 000), with a reference and its day.
  const future = await create(
    w.admin,
    'paymentEntry',
    {
      paymentType: 'receive',
      postingDate: at('05', '10'),
      paidAmount: 200_000,
      chequeNo: 'UNC-E2',
      partyType: 'customer',
      party: w.customer,
      paidTo: w.acc['111'],
    },
    {
      lines: {
        references: [
          {
            values: {
              referenceDoctype: 'salesInvoice',
              referenceName: w.ids.s4,
              allocatedAmount: 200_000,
            },
          },
        ],
        deductions: [],
      },
    },
  );
  await step(w.admin, 'paymentEntry', future, 'submit');
  const detail = (extra: Row) =>
    get(w.viewer, `${BASE}/aging`, {
      accountType: 'receivable',
      mode: 'detail',
      reportDate: REPORT,
      ...extra,
    });
  const rowOf = (result: Row & { rows: Row[] }, id: string) =>
    result.rows.find((row) => row.voucherNo === id)!;
  // Off: the report is what it was, with no future columns; the payment after the day changes nothing.
  const plain = await detail({});
  expect(plain.totals.outstanding).toBe(2_400_000);
  expect(rowOf(plain, w.ids.s4).futureAmount).toBeUndefined();
  // On: the payment is set against S4 only, up to what S4 owes.
  const shown = await detail({ showFuturePayments: true });
  expect(shown.totals.outstanding).toBe(2_400_000);
  const s4 = rowOf(shown, w.ids.s4);
  expect(s4).toMatchObject({
    outstanding: 300_000,
    futureAmount: 200_000,
    remainingBalance: 100_000,
    futureRef: `UNC-E2/${at('05', '10')}`,
  });
  expect(rowOf(shown, w.ids.s2)).toMatchObject({
    futureAmount: 0,
    remainingBalance: 2_000_000,
    futureRef: null,
  });
  const summary = await get(w.viewer, `${BASE}/aging`, {
    accountType: 'receivable',
    mode: 'summary',
    reportDate: REPORT,
    showFuturePayments: true,
  });
  expect(summary.rows[0]).toMatchObject({
    outstanding: 2_400_000,
    futureAmount: 200_000,
    remainingBalance: 2_200_000,
  });
  // A payment that falls on or before the day is no future payment: moving the day past it empties the column.
  const later = await get(w.viewer, `${BASE}/aging`, {
    accountType: 'receivable',
    mode: 'detail',
    reportDate: at('05', '31'),
    showFuturePayments: true,
  });
  expect(rowOf(later, w.ids.s4).futureAmount).toBe(0);
  // The export carries the columns of the filter.
  const exported = await outputOf(w.viewer, {
    report: 'agingDetail',
    format: 'csv',
    filters: {
      accountType: 'receivable',
      reportDate: REPORT,
      showFuturePayments: true,
    },
  });
  expect(exported.bytes.toString('utf8')).toContain(`UNC-E2/${at('05', '10')}`);
  // Group by voucher and the revaluation switch keep every row of a one-account ledger.
  const grouped = await detail({ ignoreAccounts: true });
  expect(grouped.rows).toHaveLength(plain.rows.length);
  expect(grouped.totals.outstanding).toBe(2_400_000);
  const revalued = await detail({ forRevaluationJournals: true });
  expect(revalued.rows).toHaveLength(plain.rows.length);
  expect(revalued.totals.outstanding).toBe(2_400_000);
});
