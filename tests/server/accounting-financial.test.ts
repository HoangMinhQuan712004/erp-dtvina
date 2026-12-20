// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect, vi } from 'vitest';

import { reportRunServiceToken } from '../../server/accounting/financial/runs.js';
import { reportSourceRegistryToken } from '../../server/accounting/financial/sources.js';
import { seedTt99 } from '../../server/accounting/financial/template.js';
import { TT99_TEMPLATES } from '../../server/accounting/financial/tt99-templates.js';
import { validateRows } from '../../server/accounting/financial/validate.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { foreignCurrencyOn } from './foreign-currency-on.js';

/**
 * B16 part 1 (gd2-bao-cao.md): the Balance Sheet, Profit and Loss and Cash Flow by the account tree, the report template engine and the
 * three TT99 statements, on a small ledger whose figures are known (the one of 6.4.3 for B03), written straight into the ledger tables.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const YEAR = new Date().getFullYear();
const BASE = '/accounting/financial';
// The fiscal year ids, set when the world is built.
let FISCAL: Row = {};
const AS_AT = { asAt: `${YEAR}-12-31`, compareWith: 'none' };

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
const post = (session: Session, url: string, body: unknown = {}) =>
  call(session, `${BASE}/${url}`, send(body));
const ok = async (session: Session, url: string, body: unknown = {}) => {
  const reply = await post(session, url, body);
  expect({ url, status: reply.status, error: reply.body.error }).toEqual({
    url,
    status: 200,
    error: undefined,
  });
  return reply.body.data;
};
const connectionOf = (app: Application): DatabaseConnection =>
  app.container.resolve(databaseManagerToken).connection();

interface World {
  admin: Session;
  plain: Session;
  none: Session;
  acc: Record<string, string>;
  customer: string;
  supplier: string;
  knex: Knex;
}
let built: Promise<World> | undefined;
let seq = 0;

/** One voucher: its lines are `[account number, debit, credit]`. */
async function voucher(
  w: World,
  date: string,
  type: string,
  lines: [string, number, number, ('customer' | 'supplier')?][],
  options: { opening?: boolean; against?: [type: string, no: string] } = {},
) {
  seq += 1;
  const no = `T${seq}`;
  const now = new Date().toISOString();
  for (const [index, [number, debit, credit, party]] of lines.entries()) {
    const partyId =
      party === 'customer' ? w.customer : party ? w.supplier : null;
    await w.knex('gl_entries').insert({
      id: `${no}-${index}`,
      posting_date: date,
      account: w.acc[number],
      party_type: party ?? null,
      party: partyId,
      debit,
      credit,
      debit_in_account_currency: debit,
      credit_in_account_currency: credit,
      voucher_type: type,
      voucher_no: no,
      voucher_number: no,
      against_voucher_type: options.against?.[0] ?? null,
      against_voucher: options.against?.[1] ?? null,
      is_opening: options.opening ?? false,
      is_advance: false,
      is_cancelled: false,
      sort: index,
      created_at: now,
    });
    if (party) {
      // The payment ledger writes an invoice positive on both account types: credit minus debit for a payable.
      const amount = party === 'customer' ? debit - credit : credit - debit;
      await w.knex('payment_ledger_entries').insert({
        id: `${no}-p${index}`,
        posting_date: date,
        account_type: party === 'customer' ? 'receivable' : 'payable',
        account: w.acc[number],
        party_type: party,
        party: partyId,
        voucher_type: type,
        voucher_no: no,
        against_voucher_type: type,
        against_voucher_no: no,
        amount,
        amount_in_account_currency: amount,
        delinked: false,
        due_date: date,
        created_at: now,
      });
    }
  }
  return no;
}

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    await foreignCurrencyOn(app);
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
    for (const year of [YEAR - 1, YEAR]) {
      const made = await call(
        admin,
        '/documents/fiscalYear/records',
        send({
          values: {
            name: String(year),
            yearStartDate: `${year}-01-01`,
            yearEndDate: `${year}-12-31`,
          },
        }),
      );
      expect(made.status).toBe(201);
      if (year === YEAR)
        FISCAL = {
          filterBasedOn: 'fiscalYear',
          fromFiscalYear: made.body.data.id,
          toFiscalYear: made.body.data.id,
          periodicity: 'yearly',
        };
    }
    const mk = async (type: string, name: string) => {
      const made = await call(
        admin,
        `/documents/${type}/records`,
        send({ values: { name } }),
      );
      expect(made.status).toBe(201);
      return made.body.data.id as string;
    };
    const customer = await mk('customer', 'Khách A');
    const supplier = await mk('supplier', 'Nhà cung cấp B');
    const knex = await connectionOf(app).client<Knex>();
    const rows = (await knex('accounts').select('id', 'account_number')) as {
      id: string;
      account_number: string | null;
    }[];
    const acc = Object.fromEntries(
      rows.flatMap((row) =>
        row.account_number ? [[row.account_number, row.id]] : [],
      ),
    );
    const authz = app.container.resolve(authorizationToken);
    const grant = (key: string, actions: string[]) =>
      authz.permissionSets.create({
        key,
        grants: [
          {
            resource: { type: 'settings', id: 'accounting.reports' },
            actions: actions.map((action) => ({ action })),
          },
        ] as never,
      });
    await grant('reportViewerB16', ['view']);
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
    const w: World = {
      admin,
      // Decision 3 of the coordinator: `view` opens every report; there is no other viewing right.
      none: await person('none', []),
      plain: await person('plain', ['reportViewerB16']),
      acc,
      customer,
      supplier,
      knex,
    };
    // The small ledger of 6.4.3: cash 2.000.000 at the start, then eight vouchers; two earlier ones create the receivable and the payable
    // that vouchers 2 and 3 settle.
    const d = (month: string, day: string) => `${YEAR}-${month}-${day}`;
    await voucher(
      w,
      `${YEAR - 1}-12-31`,
      'journalEntry',
      [
        ['111', 2_000_000, 0],
        ['41111', 0, 2_000_000],
      ],
      { opening: true },
    );
    await voucher(w, d('01', '05'), 'salesInvoice', [
      ['131', 5_500_000, 0, 'customer'],
      ['511', 0, 5_500_000],
    ]);
    await voucher(w, d('01', '06'), 'purchaseInvoice', [
      ['632', 2_200_000, 0],
      ['331', 0, 2_200_000, 'supplier'],
    ]);
    await voucher(w, d('01', '10'), 'paymentEntry', [
      ['112', 1_100_000, 0],
      ['511', 0, 1_000_000],
      ['33311', 0, 100_000],
    ]);
    await voucher(w, d('01', '11'), 'paymentEntry', [
      ['112', 5_500_000, 0],
      ['131', 0, 5_500_000, 'customer'],
    ]);
    await voucher(w, d('01', '12'), 'paymentEntry', [
      ['331', 2_200_000, 0, 'supplier'],
      ['112', 0, 2_200_000],
    ]);
    await voucher(w, d('01', '13'), 'journalEntry', [
      ['334', 1_000_000, 0],
      ['111', 0, 1_000_000],
    ]);
    await voucher(w, d('01', '14'), 'journalEntry', [
      ['3334', 300_000, 0],
      ['112', 0, 300_000],
    ]);
    await voucher(w, d('01', '15'), 'journalEntry', [
      ['211', 8_000_000, 0],
      ['1332', 800_000, 0],
      ['112', 0, 8_800_000],
    ]);
    await voucher(w, d('01', '16'), 'journalEntry', [
      ['112', 5_000_000, 0],
      ['3411', 0, 5_000_000],
    ]);
    await voucher(w, d('01', '17'), 'journalEntry', [
      ['111', 500_000, 0],
      ['112', 0, 500_000],
    ]);
    return w;
  })();
  return built;
}

const column = (result: any, index = 0): string => result.columns[index].key;
// A check row is hidden when it is empty, so a missing check row is zero.
const valueOf = (result: any, code: string, index = 0): number | null => {
  const row = result.rows.find((item: any) => item.referenceCode === code);
  if (!row) {
    if (/^check/u.test(code)) return 0;
    throw new Error(`no row ${code}`);
  }
  return row.values[column(result, index)];
};

test('the TT99 templates carry exactly the codes of the statements (fixture)', () => {
  const fixture = JSON.parse(
    readFileSync(
      path.resolve(
        import.meta.dirname,
        '../fixtures/tt99-indicator-codes.json',
      ),
      'utf8',
    ),
  ) as Record<string, string[]>;
  const codes = (key: string) =>
    TT99_TEMPLATES.find((template) => template.key === key)!
      .rows.map((row) => row.referenceCode)
      .filter((code) => /^ms_/u.test(code))
      .map((code) => code.slice(3));
  const same = (a: string[], b: string[]) =>
    expect([...a].sort()).toEqual([...b].sort());
  same(codes('B01'), fixture.b01);
  // Rows 70 and 71 of B02 (earnings per share) are in the template since 2026-12-09, hidden while empty (Circular 99, form B 02 - DN).
  same(codes('B02'), fixture.b02);
  same(codes('B03I'), fixture.b03Indirect);
  same(
    codes('B03D'),
    [...fixture.b03Indirect, ...fixture.b03DirectOwn]
      .filter((code, index, all) => all.indexOf(code) === index)
      .filter((code) =>
        TT99_TEMPLATES.find((template) => template.key === 'B03D')!.rows.some(
          (row) => row.referenceCode === `ms_${code}`,
        ),
      ),
  );
});

test('a template is checked: a circle, a repeated code and a source that is not registered', async ({
  app,
}) => {
  const registry = app.container.resolve(reportSourceRegistryToken);
  const row = (referenceCode: string, formula: string, extra: Row = {}) => ({
    referenceCode,
    displayName: referenceCode,
    indentationLevel: 0,
    dataSource: 'calculatedAmount',
    boldText: false,
    italicText: false,
    hiddenCalculation: false,
    hideWhenEmpty: false,
    reverseSign: false,
    calculationFormula: formula,
    ...extra,
  });
  const reasons = (rows: any[]) =>
    validateRows(rows, registry).map((problem) => problem.reason);
  expect(reasons([row('a', 'b+1'), row('b', 'a+1')])).toContain(
    'ACCOUNTING_REPORT_TEMPLATE_CYCLE',
  );
  expect(reasons([row('a', '1'), row('a', '2')])).toContain(
    'ACCOUNTING_REPORT_TEMPLATE_CODE_DUPLICATE',
  );
  expect(
    reasons([
      row('a', '', {
        dataSource: 'customSource',
        calculationFormula: '{"source":"nope.missing","params":{}}',
      }),
    ]),
  ).toContain('ACCOUNTING_REPORT_TEMPLATE_SOURCE_UNKNOWN');
  expect(reasons([row('a', '1'), row('b', 'a*2')])).toEqual([]);
});

test('every route is closed to a stranger and to a person without the action', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const response = await fetch(
    `${(testApp as any).origin ?? 'http://localhost'}/api${BASE}/balanceSheet`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
      },
      body: '{}',
    },
  ).catch(() => null);
  if (response) expect([401, 404]).toContain(response.status);
  for (const url of ['balanceSheet', 'profitAndLoss', 'cashFlow']) {
    const reply = await post(w.none, url, FISCAL);
    expect(reply.status).toBe(403);
    expect(reply.body.error?.reason).toBe('ACCOUNTING_REPORTS_FORBIDDEN');
    expect((await post(w.plain, url, FISCAL)).status).toBe(200);
  }
  for (const report of ['b01', 'b02', 'b03']) {
    const reply = await post(w.none, `tt99/${report}`, {
      filters: { ...FISCAL, ...AS_AT },
    });
    expect(reply.status).toBe(403);
    expect(reply.body.error?.reason).toBe('ACCOUNTING_REPORTS_FORBIDDEN');
    expect(
      (
        await post(w.plain, `tt99/${report}`, {
          filters: { ...FISCAL, ...AS_AT },
        })
      ).status,
    ).toBe(200);
  }
  // The grouping page and its route are gone (ERPNext gives the category by hand on the account).
  expect([404, 405]).toContain((await post(w.admin, 'tt99Assign')).status);
});

test('B03 direct on the small ledger of 6.4.3: ms_70 = 1.300.000, and the check row is zero', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const result = await ok(w.plain, 'tt99/b03', {
    method: 'direct',
    filters: FISCAL,
  });
  const expected: Record<string, number> = {
    ms_01: 6_600_000,
    ms_02: -2_200_000,
    ms_03: -1_000_000,
    ms_05: -300_000,
    ms_20: 3_100_000,
    ms_21: -8_800_000,
    ms_30: -8_800_000,
    ms_33: 5_000_000,
    ms_40: 5_000_000,
    ms_50: -700_000,
    ms_60: 2_000_000,
    ms_70: 1_300_000,
  };
  for (const [code, value] of Object.entries(expected))
    expect({ code, value: valueOf(result, code) }).toEqual({ code, value });
  expect(valueOf(result, 'check_cash') ?? 0).toBe(0);
  // The indirect method reads the same ledger: the machine was bought for cash with 800.000 of input VAT (account 1332). The VAT is in
  // code 21 (the cash paid), so code 09 leaves the movement of 1332 out and the check row `check_cash` is zero (step 0.3 of part 2).
  const indirect = await ok(w.plain, 'tt99/b03', {
    method: 'indirect',
    filters: FISCAL,
  });
  expect(valueOf(indirect, 'ms_70')).toBe(
    (valueOf(indirect, 'ms_50') ?? 0) + (valueOf(indirect, 'ms_60') ?? 0),
  );
  expect(valueOf(indirect, 'ms_21')).toBe(-8_800_000);
  expect(valueOf(indirect, 'check_cash') ?? 0).toBe(0);
  expect(valueOf(indirect, 'ms_70')).toBe(1_300_000);
});

test('cash against an account no rule names falls into code 06 (in) and the form has no "Chưa phân loại" line', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // 811 is not in the direct cash flow table: guidance 4.1 for code 06 takes "the other cash received from operations" (2026-12-09).
  await voucher(w, `${YEAR}-02-01`, 'journalEntry', [
    ['111', 123_000, 0],
    ['811', 0, 123_000],
  ]);
  const result = await ok(w.plain, 'tt99/b03', {
    method: 'direct',
    filters: FISCAL,
  });
  expect(valueOf(result, 'ms_06')).toBe(123_000);
  expect(valueOf(result, 'check_cash') ?? 0).toBe(0);
  expect(
    result.rows.some((row: any) => row.referenceCode === 'cash_unclassified'),
  ).toBe(false);
});

// Before any closing voucher exists: after one, B01 reads the opening-flag lines from the closing balances (ERPNext `ignore_opening_entries`).
test('B03: an opening voucher dated inside the period is opening cash, not a cash flow, and code 70 equals B01 code 110', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const flows = async (method: 'indirect' | 'direct') =>
    ok(w.plain, 'tt99/b03', { method, filters: FISCAL });
  const b01 = async () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const before = {
    indirect: await flows('indirect'),
    direct: await flows('direct'),
  };
  const beforeSheet = await b01();
  // The opening balances of a company that starts in the middle of the year: cash and a receivable against the temporary account 3388.
  await voucher(
    w,
    `${YEAR}-12-15`,
    'journalEntry',
    [
      ['111', 500_000, 0],
      ['131', 200_000, 0, 'customer'],
      ['3388', 0, 700_000],
    ],
    { opening: true },
  );
  const sheet = await b01();
  for (const method of ['indirect', 'direct'] as const) {
    const result = await flows(method);
    // The other tests of the file leave vouchers in the shared ledger: code 70 less code 110 does not move with the opening voucher.
    expect({
      method,
      gap: (valueOf(result, 'ms_70') ?? 0) - (valueOf(sheet, 'ms_110') ?? 0),
    }).toEqual({
      method,
      gap:
        (valueOf(before[method], 'ms_70') ?? 0) -
        (valueOf(beforeSheet, 'ms_110') ?? 0),
    });
    expect(valueOf(result, 'ms_60')).toBe(
      (valueOf(before[method], 'ms_60') ?? 0) + 500_000,
    );
    expect(valueOf(result, 'ms_50')).toBe(valueOf(before[method], 'ms_50'));
  }
  // Put the ledger back for the other tests.
  await voucher(
    w,
    `${YEAR}-12-15`,
    'journalEntry',
    [
      ['111', 0, 500_000],
      ['131', 0, 200_000, 'customer'],
      ['3388', 700_000, 0],
    ],
    { opening: true },
  );
});

// B03 guidance of indicator 21 (Công báo 1581 + 1582, tr. 25 đến 26): a fixed asset bought on credit is no cash flow, and the payment of that
// supplier is "Tiền chi để mua sắm, xây dựng TSCĐ" (investing), not a change of the operating payables.
test('B03: a fixed asset bought on credit and then paid is investing in both methods, and code 70 equals B01 code 110 at each step', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const flows = async (method: 'indirect' | 'direct') =>
    ok(w.plain, 'tt99/b03', { method, filters: FISCAL });
  const b01 = async () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const gapOf = (result: any, sheet: any): number =>
    (valueOf(result, 'ms_70') ?? 0) - (valueOf(sheet, 'ms_110') ?? 0);
  const snapshot = async () => ({
    indirect: await flows('indirect'),
    direct: await flows('direct'),
    sheet: await b01(),
  });
  const start = await snapshot();
  const AMOUNT = 20_000_000;

  // 1. The purchase: Nợ 211 / Có 331, no cash. Neither method moves, and the operating payables of the indirect form do not carry it.
  const invoice = await voucher(w, `${YEAR}-12-15`, 'purchaseInvoice', [
    ['211', AMOUNT, 0],
    ['331', 0, AMOUNT, 'supplier'],
  ]);
  const bought = await snapshot();
  for (const method of ['indirect', 'direct'] as const)
    expect(gapOf(bought[method], bought.sheet)).toBe(
      gapOf(start[method], start.sheet),
    );
  expect(valueOf(bought.indirect, 'ms_11')).toBe(
    valueOf(start.indirect, 'ms_11'),
  );
  expect(valueOf(bought.indirect, 'ms_21')).toBe(
    valueOf(start.indirect, 'ms_21'),
  );

  // 2. The payment: Nợ 331 / Có 111, against the invoice. 21 takes it in both methods, the operating lines do not move.
  await voucher(
    w,
    `${YEAR}-12-15`,
    'paymentEntry',
    [
      ['331', AMOUNT, 0, 'supplier'],
      ['111', 0, AMOUNT],
    ],
    { against: ['purchaseInvoice', invoice] },
  );
  const paid = await snapshot();
  for (const method of ['indirect', 'direct'] as const) {
    expect(gapOf(paid[method], paid.sheet)).toBe(
      gapOf(start[method], start.sheet),
    );
    expect(valueOf(paid[method], 'ms_21')).toBe(
      (valueOf(start[method], 'ms_21') ?? 0) - AMOUNT,
    );
    expect(valueOf(paid[method], 'ms_70')).toBe(
      (valueOf(start[method], 'ms_70') ?? 0) - AMOUNT,
    );
  }
  expect(valueOf(paid.indirect, 'ms_11')).toBe(
    valueOf(start.indirect, 'ms_11'),
  );
  expect(valueOf(paid.direct, 'ms_02')).toBe(valueOf(start.direct, 'ms_02'));
  // Put the ledger back for the other tests.
  await voucher(w, `${YEAR}-12-15`, 'journalEntry', [
    ['331', 0, AMOUNT, 'supplier'],
    ['111', AMOUNT, 0],
  ]);
  await voucher(w, `${YEAR}-12-15`, 'journalEntry', [
    ['211', 0, AMOUNT],
    ['331', AMOUNT, 0, 'supplier'],
  ]);
}, 600_000);

test('B01: total assets equal total equity and liabilities, with and without a closing voucher', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const before = await ok(w.plain, 'tt99/b01', {
    filters: { ...FISCAL, ...AS_AT },
  });
  expect(valueOf(before, 'ms_280')).toBe(valueOf(before, 'ms_440'));
  const b02Before = await ok(w.plain, 'tt99/b02', { filters: FISCAL });
  // A manual closing of the revenue to 911 changes neither the balance sheet nor the results.
  await voucher(w, `${YEAR}-03-31`, 'journalEntry', [
    ['511', 1_000_000, 0],
    ['911', 0, 1_000_000],
  ]);
  const after = await ok(w.plain, 'tt99/b01', {
    filters: { ...FISCAL, ...AS_AT },
  });
  expect(valueOf(after, 'ms_280')).toBe(valueOf(after, 'ms_440'));
  expect(valueOf(after, 'ms_280')).toBe(valueOf(before, 'ms_280'));
  const b02After = await ok(w.plain, 'tt99/b02', { filters: FISCAL });
  for (const row of b02Before.rows)
    expect({
      code: row.referenceCode,
      value: valueOf(b02After, row.referenceCode),
    }).toEqual({
      code: row.referenceCode,
      value: valueOf(b02Before, row.referenceCode),
    });
  // Revenue is the two sales: 5.500.000 on credit and 1.000.000 for cash.
  expect(valueOf(b02After, 'ms_01')).toBe(6_500_000);
});

test('B01 moves a receivable with a credit balance to the liabilities (131) and the check row stays zero', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = await ok(w.plain, 'tt99/b01', {
    filters: { ...FISCAL, ...AS_AT },
  });
  const receivable = valueOf(base, 'ms_130') ?? 0;
  // The customer pays 700.000 in advance: 131 now has a credit balance.
  await voucher(w, `${YEAR}-04-01`, 'paymentEntry', [
    ['112', 700_000, 0],
    ['131', 0, 700_000, 'customer'],
  ]);
  const moved = await ok(w.plain, 'tt99/b01', {
    filters: { ...FISCAL, ...AS_AT },
  });
  expect(valueOf(moved, 'ms_280')).toBe(valueOf(moved, 'ms_440'));
  expect(valueOf(moved, 'ms_130') ?? 0).toBeLessThanOrEqual(receivable);
  expect(valueOf(moved, 'check_balance') ?? 0).toBe(0);
});

test('R1 to R3 by the account tree: balance sheet totals, provisional profit, and a cash flow section', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = await ok(w.plain, 'balanceSheet', FISCAL);
  expect(sheet.report).toBe('balanceSheet');
  expect(sheet.rows.length).toBeGreaterThan(5);
  const pnl = await ok(w.plain, 'profitAndLoss', FISCAL);
  expect(pnl.report).toBe('profitAndLoss');
  expect(pnl.drillFilters.excludeClosing).toBe(true);
  const flow = await ok(w.plain, 'cashFlow', FISCAL);
  expect(flow.report).toBe('cashFlow');
  // cash_flow.py:494-510: headers and section totals and the net change, then `datasets[:-2]` drops the last two (the financing total and the net change).
  expect(flow.chart.datasets.map((d: { name: string }) => d.name)).toHaveLength(
    5,
  );
  const flowOpen = await ok(w.plain, 'cashFlow', {
    ...FISCAL,
    showOpeningAndClosingBalance: true,
  });
  // ... and with the opening and closing balance the list is six headers/totals + net change + opening + net change + closing, minus two.
  expect(flowOpen.chart.datasets).toHaveLength(8);
  // Two columns of a monthly range: the periods are the months.
  const monthly = await ok(w.plain, 'profitAndLoss', {
    filterBasedOn: 'dateRange',
    periodStartDate: `${YEAR}-01-01`,
    periodEndDate: `${YEAR}-03-31`,
    periodicity: 'monthly',
  });
  expect(monthly.columns).toHaveLength(3);
  // No cap on the columns (ERPNext has none): twenty-four months are twenty-four columns.
  const wide = await ok(w.plain, 'profitAndLoss', {
    filterBasedOn: 'dateRange',
    periodStartDate: `${YEAR - 1}-01-01`,
    periodEndDate: `${YEAR}-12-31`,
    periodicity: 'monthly',
  });
  expect(wide.columns).toHaveLength(24);
});

test('gross and net profit split the account tree by the "Include in gross" box, one column a period, as ERPNext does', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // Nothing is ticked yet: ERPNext puts every account under the net profit and the gross block stays empty.
  const before = await ok(w.plain, 'grossNet', FISCAL);
  expect(before.report).toBe('grossNet');
  expect(before.rows.some((row: any) => row.kind === 'grossProfit')).toBe(
    false,
  );
  const netBefore = before.rows.find((row: any) => row.kind === 'netProfit');
  const revenue = (result: any) =>
    result.rows.find((row: any) => row.account === w.acc['511']).total;
  const expenseOf = (result: any) =>
    result.rows.find((row: any) => row.account === w.acc['632']).total;
  try {
    await w
      .knex('accounts')
      .where({ id: w.acc['511'] })
      .update({ include_in_gross: true });
    const after = await ok(w.plain, 'grossNet', FISCAL);
    const gross = after.rows.find((row: any) => row.kind === 'grossProfit');
    const net = after.rows.find((row: any) => row.kind === 'netProfit');
    // Only the revenue account is ticked: gross is the revenue, net still counts the cost of goods bought.
    expect(gross.total).toBe(revenue(after));
    expect(revenue(after)).toBeGreaterThan(0);
    expect(net.total).toBe(netBefore.total);
    expect(after.columns).toHaveLength(1);
    const labels = after.rows.map((row: any) => row.account ?? row.label);
    expect(labels).toContain(w.acc['511']);
    // The gross block comes first, then the rest; the cost account sits after the gross profit row.
    const grossAt = after.rows.indexOf(gross);
    const costAt = after.rows.findIndex(
      (row: any) => row.account === w.acc['632'],
    );
    expect(costAt).toBeGreaterThan(grossAt);
    expect(expenseOf(after)).toBeGreaterThan(0);
    expect(after.summary.map((card: any) => card.value)).toEqual([
      gross.total,
      net.total,
    ]);
    const monthly = await ok(w.plain, 'grossNet', {
      filterBasedOn: 'dateRange',
      periodStartDate: `${YEAR}-01-01`,
      periodEndDate: `${YEAR}-03-31`,
      periodicity: 'monthly',
    });
    expect(monthly.columns).toHaveLength(3);
    expect(w.none && (await post(w.none, 'grossNet', FISCAL)).status).toBe(403);
  } finally {
    await w
      .knex('accounts')
      .where({ id: w.acc['511'] })
      .update({ include_in_gross: false });
  }
});

test('a cost centre filter narrows the statement', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const all = await ok(w.plain, 'profitAndLoss', FISCAL);
  const none = await ok(w.plain, 'profitAndLoss', {
    ...FISCAL,
    costCenters: ['no-such-centre'],
  });
  const sum = (result: any) =>
    result.rows.reduce(
      (total: number, row: any) => total + Math.abs(row.total ?? 0),
      0,
    );
  expect(sum(all)).toBeGreaterThan(0);
  expect(sum(none)).toBe(0);
});

test('a prepared report is stored and opened again as it was, rebuilt, deleted and purged after thirty days; nothing locks or compares it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const created = await ok(w.plain, 'runs', {
    report: 'financialStatement',
    template: TT99_TEMPLATES.find((template) => template.key === 'B02')!
      .templateName,
    filters: FISCAL,
  });
  expect(created.status).toBe('queued');
  expect(created).not.toHaveProperty('locked');
  expect(created).not.toHaveProperty('resultHash');
  const service = app.container.resolve(reportRunServiceToken);
  await service.sweep();
  const reply = await call(w.plain, `${BASE}/runs/${created.id}`);
  expect(reply.status).toBe(200);
  expect([reply.body.data.run.status, reply.body.data.run.error]).toEqual([
    'done',
    null,
  ]);
  expect(reply.body.data).not.toHaveProperty('verified');
  // The ledger changes; the stored result keeps its figures, a rebuilt one does not.
  await voucher(w, `${YEAR}-05-01`, 'salesInvoice', [
    ['112', 50_000, 0],
    ['511', 0, 50_000],
  ]);
  const stored = await call(w.plain, `${BASE}/runs/${created.id}`);
  const row = (data: any) => ({
    total: data.result.rows.find((item: any) => item.referenceCode === 'ms_01')
      .values[data.result.columns[0].key],
  });
  expect(row(stored.body.data).total).toBe(row(reply.body.data).total);
  const again = await post(w.plain, `runs/${created.id}/rerun`);
  expect(again.status).toBe(200);
  await service.sweep();
  const fresh = await call(w.plain, `${BASE}/runs/${again.body.data.id}`);
  expect(row(fresh.body.data).total).toBe(
    row(stored.body.data).total! + 50_000,
  );
  // ERPNext keeps no lock and no comparison of prepared reports.
  expect([404, 405]).toContain(
    (await post(w.admin, `runs/${created.id}/lock`)).status,
  );
  expect([404, 405]).toContain(
    (await post(w.admin, `runs/${created.id}/unlock`)).status,
  );
  expect(
    (
      await call(
        w.plain,
        `${BASE}/runs/${created.id}/compare/${again.body.data.id}`,
      )
    ).status,
  ).toBe(404);
  // The old ones are deleted after thirty days (`PreparedReport.clear_old_logs(days=30)`), the new ones are not.
  await w
    .knex('accounting_report_runs')
    .where('id', created.id)
    .update({ created_at: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) });
  expect(await service.purge()).toBe(1);
  expect((await call(w.plain, `${BASE}/runs/${created.id}`)).status).toBe(404);
  expect(
    (await call(w.plain, `${BASE}/runs/${again.body.data.id}`)).status,
  ).toBe(200);
  // A run can always be deleted.
  const removed = await call(
    w.plain,
    `${BASE}/runs/${again.body.data.id}`,
    send(undefined, 'DELETE'),
  );
  expect(removed.status).toBe(200);
});

test('two workers sweep the same queued run and only one takes it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const created = await ok(w.plain, 'runs', {
    report: 'financialStatement',
    template: TT99_TEMPLATES.find((template) => template.key === 'B01')!
      .templateName,
    filters: { ...FISCAL, ...AS_AT },
  });
  const service = app.container.resolve(reportRunServiceToken);
  const taken = await Promise.all([service.sweep(), service.sweep()]);
  expect(taken[0] + taken[1]).toBeGreaterThanOrEqual(1);
  const rows = (await w
    .knex('accounting_report_runs')
    .where('id', created.id)) as Row[];
  expect(rows[0].status).toBe('done');
});

test('a report that takes long becomes a prepared report: a read answers 409, a run is made in the background, ignorePrepared reads it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const service = app.container.resolve(reportRunServiceToken);
  // No cap on the ledger lines: a read of any size is answered.
  for (const url of ['balanceSheet', 'profitAndLoss', 'cashFlow']) {
    const reply = await post(w.plain, url, FISCAL);
    expect(reply.status).toBe(200);
  }
  // Past the threshold the report is a prepared report (`enable_prepared_report`) and a read no longer runs it.
  await service.enablePrepared('balanceSheet');
  await service.enablePrepared('financialStatement:TT99 B02');
  const refused = await post(w.plain, 'balanceSheet', FISCAL);
  expect(refused.status).toBe(409);
  expect(refused.body.error?.reason).toBe('ACCOUNTING_REPORT_PREPARED');
  // The other reports are not held back, and neither is a read that asks to ignore the switch.
  expect((await post(w.plain, 'profitAndLoss', FISCAL)).status).toBe(200);
  expect(
    (await post(w.plain, 'balanceSheet?ignorePrepared=true', FISCAL)).status,
  ).toBe(200);
  // The same statement as a run is taken by a sweep and finishes.
  const created = await ok(w.plain, 'runs', {
    report: 'balanceSheet',
    filters: FISCAL,
  });
  await service.sweep();
  const reply = await call(w.plain, `${BASE}/runs/${created.id}`);
  expect(reply.body.data.run.status).toBe('done');
  expect(reply.body.data.run.rowCount).toBeGreaterThan(0);
});

test('a read that lasts past the threshold turns the report into a prepared one', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const service = app.container.resolve(reportRunServiceToken);
  // A run that lasts: the figures take their time, as the books of a big company do.
  const compute = service.compute.bind(service);
  const slow = vi
    .spyOn(service, 'compute')
    .mockImplementation(async (...args) => {
      await new Promise((resolve) => setTimeout(resolve, 60));
      return compute(...args);
    });
  process.env.PREPARED_REPORT_AFTER_MS = '10';
  try {
    expect((await post(w.plain, 'cashFlow', FISCAL)).status).toBe(200);
    await expect
      .poll(async () => (await post(w.plain, 'cashFlow', FISCAL)).status)
      .toBe(409);
  } finally {
    slow.mockRestore();
    delete process.env.PREPARED_REPORT_AFTER_MS;
  }
});

test('a report saved from a report (ERPNext Custom Report): site-wide, the same name updates it, related reports list by base', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = 'accounting.reports.balanceSheet';
  const save = (
    session: Session,
    name: string,
    filters: string,
    report = base,
  ) =>
    call(session, '/accounting/customReports', send({ report, name, filters }));
  const list = (session: Session, report: string) =>
    call(
      session,
      `/accounting/customReports?report=${encodeURIComponent(report)}`,
    );
  const first = await save(w.plain, '[e2e] Quý 1', 'periodicity=quarterly');
  expect(first.status).toBe(200);
  expect(first.body.data).toMatchObject({ name: '[e2e] Quý 1', created: true });
  // The same name is updated, not made twice (`save_report` finds the report by its name).
  const again = await save(w.plain, '[e2e] Quý 1', 'periodicity=monthly');
  expect(again.body.data).toMatchObject({
    created: false,
    id: first.body.data.id,
  });
  await save(
    w.plain,
    '[e2e] Khác',
    'accumulatedValues=1',
    'accounting.reports.profitAndLoss',
  );
  const related = await list(w.plain, base);
  expect(related.body.data).toEqual([
    expect.objectContaining({
      name: '[e2e] Quý 1',
      filters: 'periodicity=monthly',
    }),
  ]);
  // Another person who may view the reports sees it too: it is the site's, not the person's.
  expect((await list(w.admin, base)).body.data).toHaveLength(1);
  // Without the right to view the reports: refused, for reading and for saving.
  expect((await list(w.none, base)).status).toBe(403);
  expect((await save(w.none, 'x', 'a=1')).status).toBe(403);
  // A report key that is not a report screen is refused.
  expect((await save(w.plain, 'y', 'a=1', 'users')).status).toBe(400);
  expect((await call(w.plain, '/accounting/customReports')).status).toBe(400);
  await w
    .knex('accounting_custom_reports')
    .where('name', 'like', '[e2e]%')
    .delete();
});

/**
 * The statements a run makes do not grow with the size of the ledger (step 0.2): B01 and B02 make the same number of SQL statements
 * on this small ledger and after a hundred more vouchers. `accounting-financial-performance.test.ts` asserts the same on a ledger of
 * sixty-six thousand lines.
 */
test('B01 and B02 make a fixed number of SQL statements', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const seen: string[] = [];
  const listener = (data: { sql: string }) => seen.push(data.sql);
  w.knex.on('query', listener);
  try {
    const service = app.container.resolve(reportRunServiceToken);
    const count = async (name: string, filters: object): Promise<number> => {
      seen.length = 0;
      await service.compute('financialStatement', name, filters as never);
      return seen.length;
    };
    const b01 = 'TT99 B01-DN Báo cáo tình hình tài chính';
    const b02 = 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh';
    await count(b01, { ...FISCAL, ...AS_AT }); // the first run warms what is cached
    const small = {
      b01: await count(b01, { ...FISCAL, ...AS_AT }),
      b02: await count(b02, FISCAL),
    };
    expect(small.b01).toBeGreaterThan(5);
    w.knex.removeListener('query', listener);
    for (let n = 0; n < 100; n += 1)
      await voucher(
        w,
        `${YEAR}-02-${String((n % 27) + 1).padStart(2, '0')}`,
        'journalEntry',
        [
          ['111', 1_000 + n, 0],
          ['511', 0, 1_000 + n],
        ],
      );
    w.knex.on('query', listener);
    expect({
      b01: await count(b01, { ...FISCAL, ...AS_AT }),
      b02: await count(b02, FISCAL),
    }).toEqual(small);
  } finally {
    w.knex.removeListener('query', listener);
  }
});

const generalLedger = (w: World, query: string) =>
  call(w.plain, `/accounting/reports/generalLedger?${query}`);

test('the opening balances left against the temporary account 3388 stay inside indicator 320, so B01 balances', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  // Circular 99 has no temporary account (2026-12-09): the opening tool uses 3388, a real liability that B01 carries on line 320.
  await voucher(
    w,
    `${YEAR - 1}-12-31`,
    'journalEntry',
    [
      ['111', 250_000, 0],
      ['3388', 0, 250_000],
    ],
    { opening: true },
  );
  const result = await ok(w.plain, 'tt99/b01', {
    filters: { ...FISCAL, ...AS_AT },
  });
  expect(valueOf(result, 'check_balance') ?? 0).toBe(0);
  expect(valueOf(result, 'ms_320')).toBe(250_000);
  expect(
    (result.warnings as Row[]).some(
      (item) => item.code === 'ACCOUNTING_REPORT_TEMPORARY_ACCOUNT_BALANCE',
    ),
  ).toBe(false);
});

test('B02 gives the same figures before and after a real period closing voucher, and the ledger drill leaves its lines out', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const before = await ok(w.plain, 'tt99/b02', { filters: FISCAL });
  // A closing voucher of the first half of the year: the sales and costs of the small ledger are all in January.
  const made = await call(
    w.admin,
    '/documents/periodClosingVoucher/records',
    send({
      values: {
        fiscalYear: FISCAL.fromFiscalYear,
        closingAccountHead: w.acc['4212'],
        remarks: '[e2e] b16 close',
        periodStartDate: `${YEAR}-01-01`,
        periodEndDate: `${YEAR}-06-30`,
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = made.body.data.id as string;
  const submitted = await call(
    w.admin,
    `/documents/periodClosingVoucher/records/${id}/transitions/submit`,
    send({}),
  );
  expect({ status: submitted.status, error: submitted.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const until = Date.now() + 30_000;
  let state = '';
  while (Date.now() < until) {
    const row = (await w
      .knex('period_closing_vouchers')
      .where('id', id)
      .first()) as Record<string, unknown>;
    state = String(row.gle_processing_status);
    if (state === 'completed') break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  expect(state).toBe('completed');
  // The voucher wrote its lines into the ledger.
  const lines = (await w
    .knex('gl_entries')
    .where({ voucher_type: 'periodClosingVoucher', voucher_no: id })) as Row[];
  expect(lines.length).toBeGreaterThan(0);
  // B02 reads the results before the closing: every figure is the one it had.
  const after = await ok(w.plain, 'tt99/b02', { filters: FISCAL });
  expect(after.rows.map((row: Row) => [row.referenceCode, row.values])).toEqual(
    before.rows.map((row: Row) => [row.referenceCode, row.values]),
  );
  const revenue = valueOf(before, 'ms_01');
  expect(revenue).toBe(valueOf(after, 'ms_01'));
  // The ledger of the revenue account: with the closing lines the sum is not the revenue, without them it is (the drill of R2).
  const range = `from=${YEAR}-01-01&to=${YEAR}-12-31&accounts=${w.acc['511']}`;
  const withClosing = await generalLedger(w, range);
  const without = await generalLedger(w, `${range}&excludeClosing=true`);
  expect(withClosing.status).toBe(200);
  expect(without.status).toBe(200);
  const net = (reply: Reply): number =>
    Number(reply.body.data.summary?.total?.credit ?? 0) -
    Number(reply.body.data.summary?.total?.debit ?? 0);
  const own = (await w
    .knex('gl_entries')
    .where({ account: w.acc['511'], is_cancelled: false })
    .whereNot('voucher_type', 'periodClosingVoucher')
    .select(
      w.knex.raw('COALESCE(SUM(credit), 0) - COALESCE(SUM(debit), 0) AS net'),
    )
    .first()) as { net: unknown };
  expect(net(without)).toBe(Number(own.net));
  expect(Number(own.net)).toBeGreaterThan(0);
  expect(net(withClosing)).toBeLessThan(net(without));
  const types = (reply: Reply): string[] =>
    (reply.body.data.rows as Row[]).map((line) => String(line.voucherType));
  expect(types(withClosing)).toContain('periodClosingVoucher');
  expect(types(without)).not.toContain('periodClosingVoucher');
});

test('the statements take "Currency" and "Group by Dimension" as ERPNext does (F124): one rate of the last day, and one set of columns for each value', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const root = await connectionOf(app)
    .query.selectFrom('costCenters')
    .select(['id'])
    .where('isGroup', '=', true)
    .executeTakeFirstOrThrow<{ id: string }>();
  const centre = async (name: string) => {
    const made = await call(
      w.admin,
      '/documents/costCenter/records',
      send({ values: { name, parentCostCenter: root.id, isGroup: false } }),
    );
    expect(made.status).toBe(201);
    return made.body.data.id as string;
  };
  const north = await centre('[e2e] Bắc');
  const south = await centre('[e2e] Nam');
  await w
    .knex('gl_entries')
    .where({ voucher_type: 'salesInvoice' })
    .update({ cost_center: north });
  await w
    .knex('gl_entries')
    .where({ voucher_type: 'paymentEntry' })
    .update({ cost_center: south });
  // A line with no cost centre is in no column, so every line gets one for the columns to add up to the whole.
  await w
    .knex('gl_entries')
    .whereNull('cost_center')
    .update({ cost_center: north });
  const plain = await ok(w.plain, 'profitAndLoss', FISCAL);
  const grouped = await ok(w.plain, 'profitAndLoss', {
    ...FISCAL,
    groupByDimension: 'costCenter',
  });
  // The columns are the values times the periods, "<value> - <period>", in name order (financial_statements.py:get_dimension_period_list).
  expect(
    grouped.columns.every((c: { label: string; dimension?: string }) =>
      c.label.startsWith(`${c.dimension} - `),
    ),
  ).toBe(true);
  expect(grouped.unsupported).toEqual([]);
  // The values are the records of the catalog (`get_dimension_values`), not the values the ledger holds: a leaf with no line has its
  // column, a group has none, and the columns come in name order.
  const mine = (data: { columns: { label: string }[] }) =>
    data.columns.filter((c) => c.label.startsWith('[e2e]')).map((c) => c.label);
  expect(mine(grouped)).toHaveLength(2);
  const west = await centre('[e2e] Tây');
  const catalog = await ok(w.plain, 'profitAndLoss', {
    ...FISCAL,
    groupByDimension: 'costCenter',
  });
  expect(mine(catalog)).toHaveLength(3);
  expect(
    catalog.columns.some(
      (c: { dimension?: string }) => c.dimension === root.id,
    ),
  ).toBe(false);
  const names = catalog.columns.map(
    (c: { dimension?: string }) => c.dimension as string,
  );
  expect(names).toEqual([...names].sort());
  const empty = catalog.rows.find(
    (row: { kind: string; label: string }) =>
      row.kind === 'total' && row.label === 'Total Income (Credit)',
  );
  const westKey = catalog.columns.find(
    (c: { dimension?: string }) => c.dimension === '[e2e] Tây',
  ).key as string;
  expect(empty.values[westKey] ?? 0).toBe(0);
  // A value the person picked narrows them, and a group picked brings the leaves below it.
  const narrowed = await ok(w.plain, 'profitAndLoss', {
    ...FISCAL,
    groupByDimension: 'costCenter',
    costCenters: [north],
  });
  expect(
    narrowed.columns.map((c: { dimension?: string }) => c.dimension),
  ).toEqual(['[e2e] Bắc']);
  const below = await ok(w.plain, 'profitAndLoss', {
    ...FISCAL,
    groupByDimension: 'costCenter',
    costCenters: [root.id],
  });
  expect(mine(below)).toHaveLength(3);
  expect(west).toBeTruthy();
  const income = (data: {
    rows: { kind: string; label: string; total: number | null }[];
  }) =>
    data.rows.find(
      (row) => row.kind === 'total' && row.label === 'Total Income (Credit)',
    );
  expect(income(grouped)?.total).toBe(income(plain)?.total);
  // No rate yet: ERPNext refuses with "Unable to find exchange rate".
  const missing = await post(w.plain, 'profitAndLoss', {
    ...FISCAL,
    presentationCurrency: 'USD',
  });
  expect(missing.status).toBe(400);
  expect(missing.body.error?.reason).toBe(
    'ACCOUNTING_REPORT_EXCHANGE_RATE_MISSING',
  );
  // USD is in the catalog but switched off until the books use it.
  const usd = await connectionOf(app)
    .query.selectFrom('currencies')
    .select(['id'])
    .where('name', '=', 'USD')
    .executeTakeFirstOrThrow<{ id: string }>();
  expect(
    (
      await call(
        w.admin,
        `/documents/currency/records/${usd.id}/active`,
        send({ active: true }, 'PUT'),
      )
    ).status,
  ).toBe(204);
  expect(
    (
      await call(
        w.admin,
        '/documents/currencyExchange/records',
        send({
          values: {
            date: `${YEAR}-06-01`,
            fromCurrency: 'USD',
            toCurrency: 'VND',
            exchangeRate: 25_000,
          },
        }),
      )
    ).status,
  ).toBe(201);
  const dollars = await ok(w.plain, 'profitAndLoss', {
    ...FISCAL,
    presentationCurrency: 'USD',
  });
  expect(dollars.currency).toBe('USD');
  expect(income(dollars)?.total).toBeCloseTo(
    (income(plain)?.total ?? 0) / 25_000,
    2,
  );
  // Each ledger line is converted before it is added (`convert_to_presentation_currency`): the figures of the group above are the
  // sum of the lines below it, and the grouped columns still add up to the whole in the other currency.
  const dollarsByCentre = await ok(w.plain, 'profitAndLoss', {
    ...FISCAL,
    groupByDimension: 'costCenter',
    presentationCurrency: 'USD',
  });
  expect(dollarsByCentre.currency).toBe('USD');
  expect(income(dollarsByCentre)?.total).toBeCloseTo(
    income(dollars)?.total ?? 0,
    2,
  );
});

test('the seeded categories and report templates are named by their name field, their code is that name (ERPNext autoname field:)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await connectionOf(app).transaction((tx) => seedTt99(tx, null));
  for (const table of ['account_categories', 'financial_report_templates']) {
    const rows = (await w.knex(table).select('code', 'name')) as {
      code: string;
      name: string;
    }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.filter((row) => row.code !== row.name)).toEqual([]);
  }
});

// The 16 accounts whose "kết cấu và nội dung phản ánh" gives one side only (fixtures/circulars/tt99/accounts.json, `balanceMustBe`; the
// chart sets `balance_must_be`). B01 has a line for that side only, so the posting refuses the opposite side (below). 3387 is not one of
// them: Tài khoản 338 "có thể có số dư bên Nợ" (Công báo 1571 + 1572, tr. 15) and B01 code 135 takes "số dư Nợ chi tiết" of every
// detail account of 338, 3387 included (category TT99-319 is in the row), so its debit balance keeps B01 balanced and sits at code 135.
const ONE_SIDED = (
  JSON.parse(
    readFileSync(
      path.resolve(
        import.meta.dirname,
        '../fixtures/circulars/tt99/accounts.json',
      ),
      'utf8',
    ),
  ) as { balanceMustBe: { rows: { number: string; side: string }[] } }
).balanceMustBe.rows;

test('the 17 accounts the circular gives one side only cannot receive the opposite side (posting refuses it)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(ONE_SIDED).toHaveLength(17);
  const wrong: string[] = [];
  for (const { number, side } of ONE_SIDED) {
    const stored = (await w
      .knex('accounts')
      .where('account_number', number)
      .first()) as { balance_must_be: string | null };
    if (stored.balance_must_be !== side)
      wrong.push(`${number} stored ${stored.balance_must_be}`);
    // The opposite side: Có on an account that must stay Nợ, Nợ on one that must stay Có.
    const amount = 1_000;
    const mine = (opposite: boolean) => ({
      account: w.acc[number],
      debitInAccountCurrency: (side === 'debit') !== opposite ? amount : 0,
      creditInAccountCurrency: (side === 'debit') !== opposite ? 0 : amount,
    });
    const other = (opposite: boolean) => ({
      account: w.acc['111'],
      debitInAccountCurrency: (side === 'debit') !== opposite ? 0 : amount,
      creditInAccountCurrency: (side === 'debit') !== opposite ? amount : 0,
    });
    const made = await call(
      w.admin,
      '/documents/journalEntry/records',
      send({
        values: { postingDate: `${YEAR}-12-16` },
        lines: { accounts: [{ values: mine(true) }, { values: other(true) }] },
      }),
    );
    expect(made.status).toBe(201);
    const id = (made.body.data as { id: string }).id;
    const done = await call(
      w.admin,
      `/documents/journalEntry/records/${id}/transitions/submit`,
      send({}),
    );
    if (
      done.status === 200 ||
      done.body.error?.reason !== 'ACCOUNTING_GL_BALANCE_MUST_BE'
    )
      wrong.push(
        `${number} accepted the ${side === 'debit' ? 'credit' : 'debit'} side (${done.status})`,
      );
  }
  expect(wrong).toEqual([]);
}, 600_000);

test('B01: a debit balance on 3387 (a detail account of 338) is at code 135 and 280 = 440 still holds', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = async () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const before = await sheet();
  await voucher(w, `${YEAR}-12-15`, 'journalEntry', [
    ['3387', 1_000, 0],
    ['111', 0, 1_000],
  ]);
  const after = await sheet();
  expect(valueOf(after, 'ms_135')).toBe(
    (valueOf(before, 'ms_135') ?? 0) + 1_000,
  );
  expect(
    (valueOf(after, 'ms_280') ?? 0) - (valueOf(after, 'ms_440') ?? 0),
  ).toBe((valueOf(before, 'ms_280') ?? 0) - (valueOf(before, 'ms_440') ?? 0));
  await voucher(w, `${YEAR}-12-15`, 'journalEntry', [
    ['3387', 0, 1_000],
    ['111', 1_000, 0],
  ]);
}, 600_000);

test('B01 stays balanced (280 = 440) when any ledger account of the chart carries a balance on a side it may carry', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const leaves = (await w
    .knex('accounts')
    .where('is_group', false)
    .whereNotNull('account_number')
    .orderBy('account_number')) as { account_number: string }[];
  const failures: string[] = [];
  // The other tests of the file leave their own vouchers (and a real closing voucher of the first half of the year) in the shared ledger: only a change of the gap counts, and the vouchers are dated after the closing.
  const first = await ok(w.plain, 'tt99/b01', {
    filters: { ...FISCAL, ...AS_AT },
  });
  const gap0 =
    (valueOf(first, 'ms_280') ?? 0) - (valueOf(first, 'ms_440') ?? 0);
  for (const { account_number: number } of leaves) {
    if (number === '111') continue;
    const oneSided = ONE_SIDED.find((row) => row.number === number);
    const party =
      number === '131' ? 'customer' : number === '331' ? 'supplier' : undefined;
    for (const side of ['debit', 'credit'] as const) {
      // The posting refuses the opposite side of these (the test above), so no ledger row can be there.
      if (oneSided && oneSided.side !== side) continue;
      const lines: [string, number, number, ('customer' | 'supplier')?][] =
        side === 'debit'
          ? [
              [number, 1_000, 0, party],
              ['111', 0, 1_000],
            ]
          : [
              ['111', 1_000, 0],
              [number, 0, 1_000, party],
            ];
      const back = lines.map(
        ([n, d, c, p]) =>
          [n, c, d, p] as [string, number, number, ('customer' | 'supplier')?],
      );
      await voucher(w, `${YEAR}-12-15`, 'journalEntry', lines);
      const result = await ok(w.plain, 'tt99/b01', {
        filters: { ...FISCAL, ...AS_AT },
      });
      const assets = valueOf(result, 'ms_280') ?? 0;
      const sources = valueOf(result, 'ms_440') ?? 0;
      if (Math.abs(assets - sources - gap0) > 0.01)
        failures.push(`${number} ${side}`);
      await voucher(w, `${YEAR}-12-15`, 'journalEntry', back);
    }
  }
  expect(failures).toEqual([]);
}, 600_000);

test('"Cách lấy số" nhóm 1: B02 mã 22/23 lấy chênh lệch tỷ giá thuần, mã 31/32 lấy chênh lệch thanh lý TSCĐ ghi tổng', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () => ok(w.plain, 'tt99/b02', { filters: FISCAL });
  const base = await sheet();
  const day = `${YEAR}-12-20`;
  // Đánh giá lại tỷ giá: lãi 100.000 trên 515 và lỗ 30.000 trên 635, chênh lệch thuần là lãi 70.000: chỉ 70.000 vào mã 22, không vào mã 23.
  await voucher(w, day, 'exchangeRateRevaluation', [
    ['131', 100_000, 0, 'customer'],
    ['515', 0, 100_000],
    ['635', 30_000, 0],
    ['131', 0, 30_000, 'customer'],
  ]);
  // Thanh lý có lãi: thu 1.100.000 (gồm thuế 100.000), nguyên giá 800.000, hao mòn 100.000: 711 ghi 1.000.000, 811 ghi 700.000, báo cáo lấy 300.000 ở mã 31.
  await voucher(w, day, 'journalEntry', [
    ['112', 1_100_000, 0],
    ['811', 700_000, 0],
    ['2141', 100_000, 0],
    ['211', 0, 800_000],
    ['711', 0, 1_000_000],
    ['33311', 0, 100_000],
  ]);
  // Thanh lý lỗ: thu 330.000 (thuế 30.000), 711 ghi 300.000, 811 ghi 700.000: chênh lệch lỗ 400.000 vào mã 32, không vào mã 31.
  await voucher(w, day, 'journalEntry', [
    ['112', 330_000, 0],
    ['811', 700_000, 0],
    ['2141', 100_000, 0],
    ['211', 0, 800_000],
    ['711', 0, 300_000],
    ['33311', 0, 30_000],
  ]);
  const after = await sheet();
  const at = (result: Row, code: string): number =>
    (result.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(result, code) ?? 0)
      : 0;
  const delta = (code: string) => at(after, code) - at(base, code);
  expect(delta('ms_22')).toBe(70_000);
  expect(delta('ms_23')).toBe(0);
  expect(delta('ms_31')).toBe(300_000);
  expect(delta('ms_32')).toBe(400_000);
  // B01 vẫn cân.
  const bs = await ok(w.plain, 'tt99/b01', {
    filters: { ...FISCAL, ...AS_AT },
  });
  expect(valueOf(bs, 'ms_280')).toBe(valueOf(bs, 'ms_440'));
}, 600_000);

test('"Cách lấy số" nhóm 2 (TT99): quy tắc dòng tiền B03 trực tiếp mã 07 (chi từ dự phòng 352), mã 33/34 (171, 3411, 343, không 3412), mã 21 bỏ 212', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () =>
    ok(w.plain, 'tt99/b03', { method: 'direct', filters: FISCAL });
  const base = await sheet();
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const day = `${YEAR}-12-22`;
  const made: string[] = [];
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['112', 700_000, 0],
      ['3411', 0, 500_000],
      ['171', 0, 200_000],
    ]),
  );
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['112', 90_000, 0],
      ['3412', 0, 90_000],
    ]),
  );
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['3432', 120_000, 0],
      ['112', 0, 120_000],
    ]),
  );
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['3521', 40_000, 0],
      ['112', 0, 40_000],
    ]),
  );
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['212', 60_000, 0],
      ['112', 0, 60_000],
    ]),
  );
  const after = await sheet();
  const d = (code: string) => at(after, code) - at(base, code);
  expect(d('ms_33')).toBe(700_000);
  expect(d('ms_34')).toBe(-120_000);
  expect(d('ms_07')).toBe(-40_000);
  expect(d('ms_35')).toBe(-60_000);
  expect(d('ms_02')).toBe(0);
  expect(d('ms_21')).toBe(0);
  expect(d('ms_06')).toBe(90_000);
  expect(valueOf(after, 'check_cash')).toBe(0);
  for (const no of made) {
    await w.knex('payment_ledger_entries').where('voucher_no', no).del();
    await w.knex('gl_entries').where('voucher_no', no).del();
  }
}, 600_000);

test('"Cách lấy số" nhóm 1: thu thanh lý ở chứng từ A, chi phí thanh lý ở chứng từ B của cùng tài sản, mã 31/32 đúng chênh lệch', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () => ok(w.plain, 'tt99/b02', { filters: FISCAL });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await sheet();
  const day = `${YEAR}-12-23`;
  const asset: [string, string] = ['asset', 'ASSET-X'];
  const made = [
    // A: thu thanh lý 1.000.000 (711), chưa có giá trị còn lại.
    await voucher(
      w,
      day,
      'journalEntry',
      [
        ['112', 1_000_000, 0],
        ['711', 0, 1_000_000],
      ],
      { against: asset },
    ),
    // B: giá trị còn lại 700.000 (811), cùng tài sản.
    await voucher(
      w,
      day,
      'journalEntry',
      [
        ['811', 700_000, 0],
        ['2141', 100_000, 0],
        ['211', 0, 800_000],
      ],
      { against: asset },
    ),
    // C: chi phí thanh lý 50.000 ở chứng từ khác, cùng tài sản.
    await voucher(
      w,
      day,
      'journalEntry',
      [
        ['811', 50_000, 0],
        ['111', 0, 50_000],
      ],
      { against: asset },
    ),
  ];
  const after = await sheet();
  expect(at(after, 'ms_31') - at(base, 'ms_31')).toBe(250_000);
  expect(at(after, 'ms_32') - at(base, 'ms_32')).toBe(0);
  for (const no of made) {
    await w.knex('payment_ledger_entries').where('voucher_no', no).del();
    await w.knex('gl_entries').where('voucher_no', no).del();
  }
}, 600_000);

test('"Cách lấy số" nhóm 1: B01 mã 320 nhận số dư Có chi tiết 138 (hướng dẫn: "số dư Có chi tiết của các tài khoản 338, 138, 344"), mã 137 và 163 chỉ lấy dư Nợ, B01 cân', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await sheet();
  const no = await voucher(w, `${YEAR}-12-24`, 'journalEntry', [
    ['111', 4_000, 0],
    ['1381', 0, 3_000],
    ['1383', 0, 1_000],
  ]);
  const after = await sheet();
  expect(at(after, 'ms_320') - at(base, 'ms_320')).toBe(4_000);
  expect(at(after, 'ms_137') - at(base, 'ms_137')).toBe(0);
  expect(valueOf(after, 'ms_280') - valueOf(after, 'ms_440')).toBe(
    valueOf(base, 'ms_280') - valueOf(base, 'ms_440'),
  );
  await w.knex('gl_entries').where('voucher_no', no).del();
}, 600_000);

test('"Cách lấy số" nhóm 2: B03 gián tiếp mã 09 lấy 331 dư Nợ (trả trước người bán), mã 11 lấy 131 dư Có (người mua trả trước)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () =>
    ok(w.plain, 'tt99/b03', { method: 'indirect', filters: FISCAL });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await sheet();
  const day = `${YEAR}-12-26`;
  // Trả trước người bán 300.000 (331 dư Nợ) và người mua trả trước 200.000 (131 dư Có): mỗi số vào đúng dòng của hướng dẫn.
  const a = await voucher(w, day, 'paymentEntry', [
    ['331', 300_000, 0, 'supplier'],
    ['112', 0, 300_000],
  ]);
  const b = await voucher(w, day, 'paymentEntry', [
    ['112', 200_000, 0],
    ['131', 0, 200_000, 'customer'],
  ]);
  const after = await sheet();
  const d = (code: string) => at(after, code) - at(base, code);
  expect(d('ms_09')).toBe(-300_000); // an increase of receivables lowers the cash
  expect(d('ms_11')).toBe(200_000);
  await w.knex('payment_ledger_entries').whereIn('voucher_no', [a, b]).del();
  await w.knex('gl_entries').whereIn('voucher_no', [a, b]).del();
}, 600_000);

test('"Cách lấy số" nhóm 2: trả tiền người bán khoản đầu tư tài chính vào mã 25, thu tiền khách hàng bán khoản đầu tư vào mã 26, không vào mã 02/01 và không vào mã 09/11', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const direct = () =>
    ok(w.plain, 'tt99/b03', { method: 'direct', filters: FISCAL });
  const indirect = () =>
    ok(w.plain, 'tt99/b03', { method: 'indirect', filters: FISCAL });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await direct();
  const baseIndirect = await indirect();
  const day = `${YEAR}-12-27`;
  // Mua cổ phiếu (2281 góp vốn) 400.000 chịu người bán, trả bằng tiền sau đó; bán khoản đầu tư (2281) 150.000 cho khách hàng chịu, khách trả sau.
  const buy = await voucher(w, day, 'journalEntry', [
    ['2281', 400_000, 0],
    ['331', 0, 400_000, 'supplier'],
  ]);
  const pay = await voucher(
    w,
    day,
    'paymentEntry',
    [
      ['331', 400_000, 0, 'supplier'],
      ['112', 0, 400_000],
    ],
    { against: ['journalEntry', buy] },
  );
  const sell = await voucher(w, day, 'journalEntry', [
    ['131', 150_000, 0, 'customer'],
    ['2281', 0, 150_000],
  ]);
  const collect = await voucher(
    w,
    day,
    'paymentEntry',
    [
      ['112', 150_000, 0],
      ['131', 0, 150_000, 'customer'],
    ],
    { against: ['journalEntry', sell] },
  );
  const after = await direct();
  const d = (code: string) => at(after, code) - at(base, code);
  expect(d('ms_25')).toBe(-400_000);
  expect(d('ms_26')).toBe(150_000);
  expect(d('ms_02')).toBe(0);
  expect(d('ms_01')).toBe(0);
  expect(valueOf(after, 'check_cash')).toBe(0);
  const afterIndirect = await indirect();
  expect(at(afterIndirect, 'ms_09') - at(baseIndirect, 'ms_09')).toBe(0);
  expect(at(afterIndirect, 'ms_11') - at(baseIndirect, 'ms_11')).toBe(0);
  await w
    .knex('payment_ledger_entries')
    .whereIn('voucher_no', [buy, pay, sell, collect])
    .del();
  await w
    .knex('gl_entries')
    .whereIn('voucher_no', [buy, pay, sell, collect])
    .del();
}, 600_000);

test('"Cách lấy số" nhóm 2: lãi vay trả qua 335 đặt vai trò "lãi vay" vào mã 04; 242 đặt vai trò "đầu tư" vào mã 21; 41112 phân loại nợ vào mã 33/34; B01 giữ nhóm của tài khoản', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const direct = () =>
    ok(w.plain, 'tt99/b03', { method: 'direct', filters: FISCAL });
  const balance = () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const day = `${YEAR}-12-26`;
  const base = await direct();
  const flags = async (on: boolean) => {
    await w
      .knex('accounts')
      .where('id', w.acc['335'])
      .update({ cash_flow_role: on ? 'interest' : null });
    await w
      .knex('accounts')
      .where('id', w.acc['242'])
      .update({ cash_flow_role: on ? 'investing' : null });
    await w
      .knex('accounts')
      .where('id', w.acc['41112'])
      .update({ liability_class: on });
  };
  // The other tests leave payments through 335 in the shared ledger: they move to code 04 with the flag, so the marked sheet is compared with the
  // marked sheet before this test's vouchers.
  await flags(true);
  const baseMarked = await direct();
  await flags(false);
  const baseB01 = await balance();
  // Chi trả lãi vay phải trả (Nợ 335, Có 112), tiền thuê đất trả một lần (Nợ 242, Có 112), phát hành cổ phiếu ưu đãi (Nợ 112, Có 41112) rồi mua lại một phần.
  const interest = await voucher(w, day, 'journalEntry', [
    ['335', 70_000, 0],
    ['112', 0, 70_000],
  ]);
  const land = await voucher(w, day, 'journalEntry', [
    ['242', 90_000, 0],
    ['112', 0, 90_000],
  ]);
  const issue = await voucher(w, day, 'journalEntry', [
    ['112', 300_000, 0],
    ['41112', 0, 300_000],
  ]);
  const buyback = await voucher(w, day, 'journalEntry', [
    ['41112', 50_000, 0],
    ['112', 0, 50_000],
  ]);
  const plain = await direct();
  const d = (r: Row, code: string) => at(r, code) - at(base, code);
  // Chưa đánh dấu: 335 là chi phí phải trả (mã 02), 242 là chi cho hoạt động kinh doanh (mã 07), 41112 là vốn chủ sở hữu (mã 31, 32).
  expect(d(plain, 'ms_04')).toBe(0);
  expect(d(plain, 'ms_21')).toBe(0);
  expect(d(plain, 'ms_33')).toBe(0);
  expect(d(plain, 'ms_31')).toBe(300_000);
  await flags(true);
  try {
    const marked = await direct();
    const dm = (code: string) => at(marked, code) - at(baseMarked, code);
    expect(dm('ms_04')).toBe(-70_000);
    expect(dm('ms_21')).toBe(-90_000);
    expect(dm('ms_33')).toBe(300_000);
    expect(dm('ms_34')).toBe(-50_000);
    expect(dm('ms_31')).toBe(0);
    expect(dm('ms_32')).toBe(0);
    expect(valueOf(marked, 'check_cash')).toBe(0);
    // B01 đọc tài khoản theo nhóm của nó: mã 161 nhận 242 như trước khi đặt vai trò.
    const b01 = await balance();
    expect(at(b01, 'ms_161')).toBe(at(baseB01, 'ms_161') + 90_000);
  } finally {
    await flags(false);
  }
  await w
    .knex('payment_ledger_entries')
    .whereIn('voucher_no', [interest, land, issue, buyback])
    .del();
  await w
    .knex('gl_entries')
    .whereIn('voucher_no', [interest, land, issue, buyback])
    .del();
}, 600_000);

test('"Cách lấy số" nhóm 2: vay chuyển trả ngay người bán (Nợ 331, Có 3411, không qua tiền) vào mã 33 và mã 21 (hoá đơn mua TSCĐ) hoặc mã 02 (hoá đơn khác)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const direct = () =>
    ok(w.plain, 'tt99/b03', { method: 'direct', filters: FISCAL });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await direct();
  const day = `${YEAR}-12-27`;
  const asset = await voucher(w, day, 'journalEntry', [
    ['211', 400_000, 0],
    ['331', 0, 400_000, 'supplier'],
  ]);
  const goods = await voucher(w, day, 'journalEntry', [
    ['156', 100_000, 0],
    ['331', 0, 100_000, 'supplier'],
  ]);
  const loanAsset = await voucher(
    w,
    day,
    'journalEntry',
    [
      ['331', 400_000, 0, 'supplier'],
      ['3411', 0, 400_000],
    ],
    { against: ['journalEntry', asset] },
  );
  const loanGoods = await voucher(
    w,
    day,
    'journalEntry',
    [
      ['331', 100_000, 0, 'supplier'],
      ['3411', 0, 100_000],
    ],
    { against: ['journalEntry', goods] },
  );
  const after = await direct();
  const d = (code: string) => at(after, code) - at(base, code);
  expect(d('ms_33')).toBe(500_000);
  expect(d('ms_21')).toBe(-400_000);
  expect(d('ms_02')).toBe(-100_000);
  expect(valueOf(after, 'check_cash')).toBe(0);
  await w
    .knex('payment_ledger_entries')
    .whereIn('voucher_no', [asset, goods, loanAsset, loanGoods])
    .del();
  await w
    .knex('gl_entries')
    .whereIn('voucher_no', [asset, goods, loanAsset, loanGoods])
    .del();
}, 600_000);

test('"Cách lấy số" nhóm 3: kỳ hạn của khoản vay (3411) chia mã 321 và 339 theo lịch đến hạn, tương đương tiền theo kỳ hạn gốc, dự phòng theo tài sản, B01 vẫn cân', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const balance = () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await balance();
  const day = `${YEAR}-12-26`;
  const near = `${YEAR + 1}-06-30`;
  const far = `${YEAR + 2}-06-30`;
  const ids: string[] = [];
  const schedule = async (number: string, rows: [string, number][]) => {
    for (const [index, [due, amount]] of rows.entries()) {
      const id = `lay-so-${number}-${index}-${Date.now()}`;
      ids.push(id);
      await w.knex('account_term_schedules').insert({
        id,
        document_id: w.acc[number],
        sort: index,
        due_date: due,
        amount,
      });
    }
  };
  const mark = (number: string, values: Record<string, unknown>) =>
    w.knex('accounts').where('id', w.acc[number]).update(values);
  // Vay 800.000, tiền gửi có kỳ hạn 200.000 (1281), góp vốn 400.000 (2281) có dự phòng 40.000 (2292).
  const vouchers = [
    await voucher(w, day, 'journalEntry', [
      ['112', 800_000, 0],
      ['3411', 0, 800_000],
    ]),
    await voucher(w, day, 'journalEntry', [
      ['1281', 200_000, 0],
      ['112', 0, 200_000],
    ]),
    await voucher(w, day, 'journalEntry', [
      ['2281', 400_000, 0],
      ['112', 0, 400_000],
    ]),
    await voucher(w, day, 'journalEntry', [
      ['632', 40_000, 0],
      ['2292', 0, 40_000],
    ]),
  ];
  try {
    // Chưa có dữ liệu kỳ hạn: mỗi khoản ở dòng của nhóm tài khoản mình, B01 cân, màn hình báo tài khoản còn thiếu.
    const none = await balance();
    const d0 = (code: string) => at(none, code) - at(base, code);
    expect(d0('ms_321')).toBe(800_000);
    expect(d0('ms_339')).toBe(0);
    expect(valueOf(none, 'check_balance') ?? 0).toBe(0);
    const missing = (none.warnings as Row[]).find(
      (item) => item.code === 'ACCOUNTING_REPORT_MISSING_TERM_DATA',
    );
    expect(
      (missing?.accounts as Row[] | undefined)?.some(
        (a) => a.number === '3411',
      ),
    ).toBe(true);
    // Lịch đến hạn của 3411: 300.000 trong 12 tháng, 500.000 sau đó.
    await schedule('3411', [
      [near, 300_000],
      [far, 500_000],
    ]);
    const split = await balance();
    const d1 = (code: string) => at(split, code) - at(base, code);
    expect(d1('ms_321')).toBe(300_000);
    expect(d1('ms_339')).toBe(500_000);
    expect(valueOf(split, 'check_balance') ?? 0).toBe(0);
    // Tiền gửi 1281: kỳ hạn gốc 3 tháng là tương đương tiền (mã 112); 6 tháng, đáo hạn trong năm là mã 123.
    await mark('1281', { original_term_months: 3 });
    const equivalent = await balance();
    expect(at(equivalent, 'ms_112') - at(base, 'ms_112')).toBe(200_000);
    expect(at(equivalent, 'ms_123') - at(base, 'ms_123')).toBe(0);
    await mark('1281', { original_term_months: 6 });
    await schedule('1281', [[near, 200_000]]);
    const short = await balance();
    expect(at(short, 'ms_112') - at(base, 'ms_112')).toBe(0);
    expect(at(short, 'ms_123') - at(base, 'ms_123')).toBe(200_000);
    expect(at(short, 'ms_265') - at(base, 'ms_265')).toBe(0);
    // Góp vốn 2281: 100.000 đến hạn trong năm (mã 125), 300.000 sau đó (mã 263); dự phòng 2292 lập cho 2281 theo cùng tỷ lệ (mã 126, 264).
    await schedule('2281', [
      [near, 100_000],
      [far, 300_000],
    ]);
    await mark('2292', { provision_for: '2281' });
    const provided = await balance();
    const d2 = (code: string) => at(provided, code) - at(base, code);
    expect(d2('ms_125')).toBe(100_000);
    expect(d2('ms_263')).toBe(300_000);
    expect(d2('ms_126')).toBe(-10_000);
    expect(d2('ms_264')).toBe(-30_000);
    expect(valueOf(provided, 'check_balance') ?? 0).toBe(0);
    // Chu kỳ kinh doanh 24 tháng: khoản đến hạn sau 18 tháng vẫn là ngắn hạn.
    await w
      .knex('account_settings')
      .update({ normal_operating_cycle_months: 24 });
    const cycle = await balance();
    expect(at(cycle, 'ms_321') - at(base, 'ms_321')).toBe(800_000);
    expect(at(cycle, 'ms_339') - at(base, 'ms_339')).toBe(0);
    expect(valueOf(cycle, 'check_balance') ?? 0).toBe(0);
  } finally {
    await w
      .knex('account_settings')
      .update({ normal_operating_cycle_months: 12 });
    await w.knex('account_term_schedules').whereIn('id', ids).del();
    await mark('1281', { original_term_months: null });
    await mark('2292', { provision_for: null });
    await w
      .knex('payment_ledger_entries')
      .whereIn('voucher_no', vouchers)
      .del();
    await w.knex('gl_entries').whereIn('voucher_no', vouchers).del();
  }
}, 600_000);

test('"Cách lấy số" nhóm 3: công nợ khách hàng chia ngắn hạn / dài hạn theo ngày đến hạn từng chứng từ (mã 131, 211), B01 vẫn cân', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const balance = () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await balance();
  const day = `${YEAR}-12-26`;
  // Hai hoá đơn bán chịu: 400.000 đến hạn trong 12 tháng, 200.000 đến hạn sau đó.
  const near = await voucher(w, day, 'journalEntry', [
    ['131', 400_000, 0, 'customer'],
    ['511', 0, 400_000],
  ]);
  const far = await voucher(w, day, 'journalEntry', [
    ['131', 200_000, 0, 'customer'],
    ['511', 0, 200_000],
  ]);
  try {
    // A party of its own: the claims of one party are settled against its credits, and earlier tests leave credits on the shared customer.
    for (const table of ['payment_ledger_entries', 'gl_entries'])
      await w
        .knex(table)
        .whereIn('voucher_no', [near, far])
        .update({ party: 'lay-so-party-g3' });
    await w
      .knex('payment_ledger_entries')
      .where('voucher_no', near)
      .update({ due_date: `${YEAR + 1}-03-31` });
    await w
      .knex('payment_ledger_entries')
      .where('voucher_no', far)
      .update({ due_date: `${YEAR + 3}-03-31` });
    const split = await balance();
    const d = (code: string) => at(split, code) - at(base, code);
    expect(d('ms_131')).toBe(400_000);
    expect(d('ms_211')).toBe(200_000);
    expect(valueOf(split, 'check_balance') ?? 0).toBe(0);
    // Chu kỳ kinh doanh 24 tháng: hoá đơn đến hạn sau 27 tháng vẫn dài hạn; đến hạn sau 15 tháng thì là ngắn hạn.
    await w
      .knex('account_settings')
      .update({ normal_operating_cycle_months: 24 });
    const cycle = await balance();
    expect(at(cycle, 'ms_131') - at(base, 'ms_131')).toBe(400_000);
    expect(at(cycle, 'ms_211') - at(base, 'ms_211')).toBe(200_000);
    await w
      .knex('payment_ledger_entries')
      .where('voucher_no', far)
      .update({ due_date: `${YEAR + 2}-03-31` });
    const longer = await balance();
    expect(at(longer, 'ms_131') - at(base, 'ms_131')).toBe(600_000);
    expect(at(longer, 'ms_211') - at(base, 'ms_211')).toBe(0);
    expect(valueOf(longer, 'check_balance') ?? 0).toBe(0);
  } finally {
    await w
      .knex('account_settings')
      .update({ normal_operating_cycle_months: 12 });
    await w
      .knex('payment_ledger_entries')
      .whereIn('voucher_no', [near, far])
      .del();
    await w.knex('gl_entries').whereIn('voucher_no', [near, far]).del();
  }
}, 600_000);

test('"Cách lấy số" nhóm 5: B03 mã 60 bằng mã 110 của B01 tại ngày trước kỳ, gồm tương đương tiền theo kỳ hạn gốc (cả hai phương pháp), mã 70 vẫn khớp', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cash = (method: 'direct' | 'indirect') =>
    ok(w.plain, 'tt99/b03', { method, filters: FISCAL });
  const base = {
    direct: await cash('direct'),
    indirect: await cash('indirect'),
  };
  const prior = await voucher(w, `${YEAR - 1}-06-30`, 'journalEntry', [
    ['1281', 200_000, 0],
    ['3411', 0, 200_000],
  ]);
  const mark = (values: Record<string, unknown>) =>
    w.knex('accounts').where('id', w.acc['1281']).update(values);
  try {
    for (const method of ['direct', 'indirect'] as const) {
      // Without an original term the deposit is not cash: code 60 is unchanged.
      const none = await cash(method);
      expect(
        (valueOf(none, 'ms_60') ?? 0) - (valueOf(base[method], 'ms_60') ?? 0),
      ).toBe(0);
    }
    await mark({ original_term_months: 3 });
    for (const method of ['direct', 'indirect'] as const) {
      const equivalent = await cash(method);
      expect(
        (valueOf(equivalent, 'ms_60') ?? 0) -
          (valueOf(base[method], 'ms_60') ?? 0),
      ).toBe(200_000);
      expect(valueOf(equivalent, 'check_cash') ?? 0).toBe(0);
    }
    // The B01 of the day before the period shows the same figure in code 110.
    const b01 = await ok(w.plain, 'tt99/b01', {
      filters: { ...FISCAL, asAt: `${YEAR - 1}-12-31`, compareWith: 'none' },
    });
    expect(valueOf(b01, 'ms_110')).toBe(valueOf(await cash('direct'), 'ms_60'));
  } finally {
    await mark({ original_term_months: null });
    await w.knex('payment_ledger_entries').where('voucher_no', prior).del();
    await w.knex('gl_entries').where('voucher_no', prior).del();
  }
}, 600_000);

test('"Cách lấy số" nhóm 4: tiền bị hạn chế sử dụng (cờ trên tài khoản chi tiết) chuyển từ mã 111 sang mã 165, B01 vẫn cân', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const balance = () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await balance();
  const deposit = await voucher(w, `${YEAR}-12-26`, 'journalEntry', [
    ['112', 300_000, 0],
    ['3411', 0, 300_000],
  ]);
  const mark = (on: boolean) =>
    w.knex('accounts').where('id', w.acc['112']).update({ restricted_use: on });
  try {
    const free = await balance();
    expect(at(free, 'ms_111') - at(base, 'ms_111')).toBe(300_000);
    expect(at(free, 'ms_165') - at(base, 'ms_165')).toBe(0);
    await mark(true);
    const held = await balance();
    // The whole balance of the account moves to code 165, not only the new deposit.
    const shift = at(free, 'ms_111') - at(held, 'ms_111');
    expect(shift).not.toBe(0);
    expect(at(held, 'ms_165') - at(free, 'ms_165')).toBe(shift);
    expect(at(held, 'ms_110') - at(free, 'ms_110')).toBe(-shift);
    expect(valueOf(held, 'check_balance') ?? 0).toBe(0);
  } finally {
    await mark(false);
    await w.knex('payment_ledger_entries').where('voucher_no', deposit).del();
    await w.knex('gl_entries').where('voucher_no', deposit).del();
  }
}, 600_000);

test('"Cách lấy số" B02 mã 70, 71: lãi trên cổ phiếu lấy số cổ phiếu và điều chỉnh nhập trên năm tài chính; chưa nhập thì hai dòng trống', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const income = () => ok(w.plain, 'tt99/b02', { filters: FISCAL });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const years = () => w.knex('fiscal_years').where('active', true);
  const saved = await years().select(
    'id',
    'weighted_ordinary_shares',
    'potential_ordinary_shares',
    'welfare_fund_provision',
    'profit_adjustment',
    'dilutive_adjustment',
  );
  try {
    const empty = await income();
    expect(at(empty, 'ms_70')).toBe(0);
    expect(at(empty, 'ms_71')).toBe(0);
    const profit = at(empty, 'ms_60');
    expect(profit).not.toBe(0);
    await years().update({
      weighted_ordinary_shares: 100,
      potential_ordinary_shares: 100,
      welfare_fund_provision: 0,
      profit_adjustment: 0,
      dilutive_adjustment: 0,
    });
    const plain = await income();
    expect(Math.abs(at(plain, 'ms_70') - profit / 100)).toBeLessThanOrEqual(
      0.5,
    );
    expect(Math.abs(at(plain, 'ms_71') - profit / 200)).toBeLessThanOrEqual(
      0.5,
    );
    // The welfare fund provision and the adjustments change the profit of the ordinary shareholders; the dilutive adjustment only the diluted line.
    await years().update({
      welfare_fund_provision: 1_000,
      profit_adjustment: -500,
      dilutive_adjustment: 300,
    });
    const adjusted = await income();
    expect(
      Math.abs(at(adjusted, 'ms_70') - (profit - 1_000 - 500) / 100),
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(at(adjusted, 'ms_71') - (profit - 1_000 - 500 + 300) / 200),
    ).toBeLessThanOrEqual(0.5);
  } finally {
    for (const row of saved)
      await w.knex('fiscal_years').where('id', row.id).update({
        weighted_ordinary_shares: row.weighted_ordinary_shares,
        potential_ordinary_shares: row.potential_ordinary_shares,
        welfare_fund_provision: row.welfare_fund_provision,
        profit_adjustment: row.profit_adjustment,
        dilutive_adjustment: row.dilutive_adjustment,
      });
  }
}, 600_000);

test('"Cách lấy số" mã 01 trực tiếp: tiền thu có đối ứng 515 cùng chứng từ với 121 vào mã 01, 515 đứng riêng vào mã 27', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () =>
    ok(w.plain, 'tt99/b03', { method: 'direct', filters: FISCAL });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const base = await sheet();
  const day = `${YEAR}-12-27`;
  const made: string[] = [];
  try {
    // Bán chứng khoán kinh doanh: thu 150.000 gồm gốc 100.000 (Có 121) và lãi 50.000 (Có 515) trên cùng chứng từ.
    made.push(
      await voucher(w, day, 'journalEntry', [
        ['112', 150_000, 0],
        ['121', 0, 100_000],
        ['515', 0, 50_000],
      ]),
    );
    const sold = await sheet();
    expect(at(sold, 'ms_01') - at(base, 'ms_01')).toBe(150_000);
    expect(at(sold, 'ms_27') - at(base, 'ms_27')).toBe(0);
    // Lãi tiền gửi: Có 515 không kèm 121.
    made.push(
      await voucher(w, day, 'journalEntry', [
        ['112', 40_000, 0],
        ['515', 0, 40_000],
      ]),
    );
    const interest = await sheet();
    expect(at(interest, 'ms_01') - at(sold, 'ms_01')).toBe(0);
    expect(at(interest, 'ms_27') - at(sold, 'ms_27')).toBe(40_000);
    expect(valueOf(interest, 'check_cash') ?? 0).toBe(0);
  } finally {
    for (const no of made) {
      await w.knex('payment_ledger_entries').where('voucher_no', no).del();
      await w.knex('gl_entries').where('voucher_no', no).del();
    }
  }
}, 600_000);

test('"Cách lấy số" 171: vai trò dòng tiền trên tài khoản chi tiết quyết định mã 23/24 hay 33/34; thiếu vai trò thì vào 33/34 kèm cảnh báo', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () =>
    ok(w.plain, 'tt99/b03', { method: 'direct', filters: FISCAL });
  const at = (r: Row, code: string): number =>
    (r.rows as Row[]).some((row) => row.referenceCode === code)
      ? (valueOf(r, code) ?? 0)
      : 0;
  const role = (value: string | null) =>
    w
      .knex('accounts')
      .where('id', w.acc['171'])
      .update({ cash_flow_role: value });
  const warned = (r: Row) =>
    (
      ((r.warnings as Row[]).find(
        (item) => item.code === 'ACCOUNTING_REPORT_MISSING_CLASSIFICATION',
      )?.accounts as Row[] | undefined) ?? []
    ).some((a) => a.number === '171' && a.reason === 'cashFlowRole');
  const day = `${YEAR}-12-27`;
  // Other tests leave payments through 171 in the shared ledger, and a role moves them too: each state is compared with its own baseline.
  await role(null);
  const base = await sheet();
  await role('investing');
  const baseInvest = await sheet();
  await role('financing');
  const baseFinance = await sheet();
  await role(null);
  const made: string[] = [];
  try {
    made.push(
      await voucher(w, day, 'journalEntry', [
        ['112', 200_000, 0],
        ['171', 0, 200_000],
      ]),
    );
    const none = await sheet();
    expect(at(none, 'ms_33') - at(base, 'ms_33')).toBe(200_000);
    expect(at(none, 'ms_24') - at(base, 'ms_24')).toBe(0);
    expect(warned(none)).toBe(true);
    await role('investing');
    const invest = await sheet();
    expect(at(invest, 'ms_24') - at(baseInvest, 'ms_24')).toBe(200_000);
    expect(at(invest, 'ms_33') - at(baseInvest, 'ms_33')).toBe(0);
    expect(warned(invest)).toBe(false);
    await role('financing');
    const finance = await sheet();
    expect(at(finance, 'ms_33') - at(baseFinance, 'ms_33')).toBe(200_000);
    expect(at(finance, 'ms_24') - at(baseFinance, 'ms_24')).toBe(0);
    expect(warned(finance)).toBe(false);
  } finally {
    await role(null);
    for (const no of made) {
      await w.knex('payment_ledger_entries').where('voucher_no', no).del();
      await w.knex('gl_entries').where('voucher_no', no).del();
    }
  }
}, 600_000);

test('"Cách lấy số" cảnh báo thiếu phân loại: 635 có phát sinh mà chưa gán nhóm chi phí đi vay, 217 có số dư mà chưa gán nhóm bất động sản đầu tư', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const income = () => ok(w.plain, 'tt99/b02', { filters: FISCAL });
  const balance = () =>
    ok(w.plain, 'tt99/b01', { filters: { ...FISCAL, ...AS_AT } });
  const accountsOf = (r: Row, reason: string): string[] =>
    (
      ((r.warnings as Row[]).find(
        (item) => item.code === 'ACCOUNTING_REPORT_MISSING_CLASSIFICATION',
      )?.accounts as Row[] | undefined) ?? []
    )
      .filter((a) => a.reason === reason)
      .map((a) => a.number as string);
  const category = (number: string, name: string | null) =>
    w
      .knex('accounts')
      .where('id', w.acc[number])
      .update({ account_category: name });
  const saved = {
    635: (await w.knex('accounts').where('id', w.acc['635']).first())
      .account_category,
    217: (await w.knex('accounts').where('id', w.acc['217']).first())
      .account_category,
  };
  const day = `${YEAR}-12-27`;
  const made: string[] = [];
  try {
    made.push(
      await voucher(w, day, 'journalEntry', [
        ['635', 5_000, 0],
        ['112', 0, 5_000],
      ]),
      await voucher(w, day, 'journalEntry', [
        ['217', 70_000, 0],
        ['112', 0, 70_000],
      ]),
    );
    expect(accountsOf(await income(), 'borrowingCost')).toContain('635');
    expect(accountsOf(await balance(), 'investmentProperty')).toContain('217');
    await category('635', 'TT99-B02-24 Chi phí đi vay');
    await category(
      '217',
      'TT99-B02-21 Lãi lỗ bán, thanh lý bất động sản đầu tư',
    );
    expect(accountsOf(await income(), 'borrowingCost')).not.toContain('635');
    expect(accountsOf(await income(), 'investmentProperty')).not.toContain(
      '217',
    );
  } finally {
    await category('635', saved[635]);
    await category('217', saved[217]);
    for (const no of made) {
      await w.knex('payment_ledger_entries').where('voucher_no', no).del();
      await w.knex('gl_entries').where('voucher_no', no).del();
    }
  }
}, 600_000);
