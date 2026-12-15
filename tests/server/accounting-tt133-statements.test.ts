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
import { expect } from 'vitest';

import { listChartTemplates } from '../../server/accounting/chart.js';
import { TT133_CATEGORIES } from '../../server/accounting/financial/tt133-categories.js';
import { TT133_TEMPLATES } from '../../server/accounting/financial/tt133-templates.js';
import { TT99_TEMPLATES } from '../../server/accounting/financial/tt99-templates.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * Step 3 of docs/design/accounting-fields/tt133.md 10: the B01a-DNN, B01b-DNN, B02-DNN and B03-DNN of Circular 133 on a small ledger of
 * known figures written straight into the ledger tables: the balance sheets balance, B02 and B03 give the figures the circular's
 * guidance gives, an opening voucher is the opening cash and not a flow, every leaf account of the chart keeps both balance sheets
 * balanced on either side, and an account the company opens and assigns to a category lands on the line of that category.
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
let FISCAL: Row = {};
const AS_AT = { asAt: `${YEAR}-12-31`, compareWith: 'none' };

type Session = Awaited<ReturnType<typeof signIn>>;
interface Row {
  [key: string]: unknown;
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
) {
  const response = await session.fetch(url, init);
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as {
      data?: any;
      error?: { reason: string };
    },
  };
}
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

async function voucher(
  w: World,
  date: string,
  type: string,
  lines: [string, number, number, ('customer' | 'supplier')?][],
  options: { opening?: boolean } = {},
) {
  seq += 1;
  const no = `S${seq}`;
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
      is_opening: options.opening ?? false,
      is_advance: false,
      is_cancelled: false,
      sort: index,
      created_at: now,
    });
    if (party) {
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
/** Takes back the vouchers written after the ledger was built (the scan below writes and removes its own). */
async function remove(w: World, numbers: string[]) {
  await w.knex('payment_ledger_entries').whereIn('voucher_no', numbers).del();
  await w.knex('gl_entries').whereIn('voucher_no', numbers).del();
}

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
): Promise<World> {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    expect(
      (
        await call(
          admin,
          '/accounting/charts/load',
          send({ template: 'vn_tt133_2016' }),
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
    await authz.permissionSets.create({
      key: 'reportViewerTt133',
      grants: [
        {
          resource: { type: 'settings', id: 'accounting.reports' },
          actions: [{ action: 'view' }],
        },
      ],
    } as never);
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
      none: await person('none', []),
      plain: await person('plain', ['reportViewerTt133']),
      acc,
      customer,
      supplier,
      knex,
    };
    const d = (month: string, day: string) => `${YEAR}-${month}-${day}`;
    // Opening cash 2.000.000 against the owner's capital (an opening voucher: opening cash, not a flow).
    await voucher(
      w,
      `${YEAR - 1}-12-31`,
      'journalEntry',
      [
        ['1111', 2_000_000, 0],
        ['4111', 0, 2_000_000],
      ],
      { opening: true },
    );
    await voucher(w, d('01', '05'), 'salesInvoice', [
      ['131', 5_500_000, 0, 'customer'],
      ['5111', 0, 5_000_000],
      ['33311', 0, 500_000],
    ]);
    await voucher(w, d('01', '06'), 'purchaseInvoice', [
      ['632', 2_200_000, 0],
      ['331', 0, 2_200_000, 'supplier'],
    ]);
    await voucher(w, d('01', '11'), 'paymentEntry', [
      ['1121', 5_500_000, 0],
      ['131', 0, 5_500_000, 'customer'],
    ]);
    await voucher(w, d('01', '12'), 'paymentEntry', [
      ['331', 2_200_000, 0, 'supplier'],
      ['1121', 0, 2_200_000],
    ]);
    await voucher(w, d('01', '13'), 'journalEntry', [
      ['6422', 1_000_000, 0],
      ['334', 0, 1_000_000],
    ]);
    await voucher(w, d('01', '14'), 'journalEntry', [
      ['334', 1_000_000, 0],
      ['1111', 0, 1_000_000],
    ]);
    await voucher(w, d('01', '16'), 'journalEntry', [
      ['1121', 10_000_000, 0],
      ['3411', 0, 10_000_000],
    ]);
    await voucher(w, d('01', '17'), 'journalEntry', [
      ['2111', 8_000_000, 0],
      ['1332', 800_000, 0],
      ['1121', 0, 8_800_000],
    ]);
    await voucher(w, d('01', '31'), 'journalEntry', [
      ['6422', 100_000, 0],
      ['2141', 0, 100_000],
    ]);
    return w;
  })();
  return built;
}

const run = async (
  session: Session,
  report: string,
  body: object = {},
  prefix = 'tt133',
) => call(session, `${BASE}/${prefix}/${report}`, send(body));
const get = async (
  w: World,
  report: 'b01a' | 'b01b' | 'b02' | 'b03',
  extra: object = {},
) => {
  const filters =
    report === 'b02' || report === 'b03' ? FISCAL : { ...FISCAL, ...AS_AT };
  const reply = await run(w.plain, report, { filters, ...extra });
  expect({ report, status: reply.status, error: reply.body.error }).toEqual({
    report,
    status: 200,
    error: undefined,
  });
  return reply.body.data;
};
const valueOf = (result: any, code: string): number => {
  const row = result.rows.find((item: any) => item.referenceCode === code);
  if (!row) {
    if (/^check/u.test(code)) return 0;
    throw new Error(`no row ${code}`);
  }
  return row.values[result.columns[0].key] ?? 0;
};

test('B01a-DNN and B01b-DNN balance on the sample ledger, and the totals are the circular’s formulas', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  for (const report of ['b01a', 'b01b'] as const) {
    const result = await get(w, report);
    expect(valueOf(result, 'check_balance')).toBe(0);
    // Cash 1111 (2.000.000 - 1.000.000) and 1121 (5.500.000 - 2.200.000 + 10.000.000 - 8.800.000).
    expect(valueOf(result, 'ms_110')).toBe(5_500_000);
  }
  const b = await get(w, 'b01b');
  expect(valueOf(b, 'ms_300')).toBe(valueOf(b, 'ms_600'));
  expect(valueOf(b, 'ms_300')).toBe(
    valueOf(b, 'ms_100') + valueOf(b, 'ms_200'),
  );
  expect(valueOf(b, 'ms_600')).toBe(
    valueOf(b, 'ms_400') + valueOf(b, 'ms_500'),
  );
  // Fixed asset 8.000.000 less depreciation 100.000, VAT deductible 800.000, loan 10.000.000, tax payable 500.000.
  expect(valueOf(b, 'ms_221')).toBe(8_000_000);
  expect(valueOf(b, 'ms_222')).toBe(-100_000);
  expect(valueOf(b, 'ms_152')).toBe(0);
  expect(valueOf(b, 'ms_151')).toBe(800_000);
  expect(valueOf(b, 'ms_416')).toBe(10_000_000);
  expect(valueOf(b, 'ms_413')).toBe(500_000);
  expect(valueOf(b, 'ms_511')).toBe(2_000_000);
  // Profit not yet closed: 5.000.000 - 2.200.000 - 1.100.000 = 1.700.000 (this year).
  expect(valueOf(b, 'ms_517')).toBe(1_700_000);
  const a = await get(w, 'b01a');
  expect(valueOf(a, 'ms_200')).toBe(valueOf(a, 'ms_500'));
  expect(valueOf(a, 'ms_500')).toBe(
    valueOf(a, 'ms_300') + valueOf(a, 'ms_400'),
  );
  expect(valueOf(a, 'ms_300')).toBe(
    valueOf(a, 'ms_200') - valueOf(a, 'ms_400'),
  );
});

test('B02-DNN gives the figures of the guidance and 60 = 50 - 51', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const r = await get(w, 'b02');
  expect(valueOf(r, 'ms_01')).toBe(5_000_000);
  expect(valueOf(r, 'ms_10')).toBe(5_000_000);
  expect(valueOf(r, 'ms_11')).toBe(2_200_000);
  expect(valueOf(r, 'ms_20')).toBe(2_800_000);
  expect(valueOf(r, 'ms_24')).toBe(1_100_000);
  expect(valueOf(r, 'ms_30')).toBe(1_700_000);
  expect(valueOf(r, 'ms_50')).toBe(1_700_000);
  expect(valueOf(r, 'ms_60')).toBe(valueOf(r, 'ms_50') - valueOf(r, 'ms_51'));
});

test('B03-DNN: the opening voucher is the opening cash (60), not a flow, and 70 is the cash of B01a and B01b, by both methods', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const cash = valueOf(await get(w, 'b01b'), 'ms_110');
  for (const method of ['direct', 'indirect'] as const) {
    const r = await get(w, 'b03', { method });
    expect(valueOf(r, 'ms_60')).toBe(2_000_000);
    expect(valueOf(r, 'ms_70')).toBe(cash);
    expect(valueOf(r, 'check_cash')).toBe(0);
    expect(valueOf(r, 'ms_61')).toBe(0);
    expect(valueOf(r, 'ms_70')).toBe(
      valueOf(r, 'ms_20') +
        valueOf(r, 'ms_30') +
        (method === 'direct'
          ? valueOf(r, 'ms_40')
          : valueOf(r, 'ms_31') +
            valueOf(r, 'ms_32') +
            valueOf(r, 'ms_33') +
            valueOf(r, 'ms_34') +
            valueOf(r, 'ms_35')) +
        valueOf(r, 'ms_60') +
        valueOf(r, 'ms_61'),
    );
  }
  const d = await get(w, 'b03', { method: 'direct' });
  // Outflows print as negatives. The receipt from the customer, the payment of the supplier, the loan (33) and the fixed asset bought (21).
  expect(valueOf(d, 'ms_01')).toBe(5_500_000);
  expect(valueOf(d, 'ms_02')).toBe(-2_200_000);
  expect(valueOf(d, 'ms_03')).toBe(-1_000_000);
  expect(valueOf(d, 'ms_21')).toBe(-8_800_000);
  expect(valueOf(d, 'ms_33')).toBe(10_000_000);
});

test('the regimes are isolated: a Circular 99 statement is refused for a Circular 133 company, and the 133 statements need a session and the reports right', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const refused = await run(
    w.plain,
    'b01',
    { filters: { ...FISCAL, ...AS_AT } },
    'tt99',
  );
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe(
    'ACCOUNTING_REPORT_FRAMEWORK_MISMATCH',
  );
  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api${BASE}/tt133/b02`,
      send({ filters: FISCAL }),
    ),
  );
  expect(anonymous.status).toBe(401);
  const forbidden = await run(w.none, 'b02', { filters: FISCAL });
  expect(forbidden.status).toBe(403);
  // A Circular 99 template name is not a Circular 133 one.
  expect(
    TT133_TEMPLATES.some((t) =>
      TT99_TEMPLATES.some((u) => u.templateName === t.templateName),
    ),
  ).toBe(false);
});

const leafAccounts = (): {
  number: string;
  side: 'debit' | 'credit' | null;
}[] => {
  const chart = listChartTemplates().find((c) => c.key === 'vn_tt133_2016')!;
  const out: {
    number: string;
    side: 'debit' | 'credit' | null;
    group: boolean;
  }[] = [];
  const walk = (nodes: readonly any[]): void => {
    for (const node of nodes) {
      if (node.accountNumber)
        out.push({
          number: node.accountNumber,
          side: node.balanceMustBe
            ? (String(node.balanceMustBe).toLowerCase() as 'debit' | 'credit')
            : null,
          group: node.isGroup,
        });
      walk(node.children);
    }
  };
  walk(chart.tree);
  return out.filter((a) => !a.group);
};

test('every leaf account of the chart, debited and then credited, keeps B01a and B01b balanced (an account the circular gives one side is posted on that side only)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const leaves = leafAccounts();
  expect(leaves.length).toBeGreaterThan(90);
  const post = async (side: 'debit' | 'credit', only?: string) => {
    const made: string[] = [];
    for (const [i, leaf] of leaves.entries()) {
      if (only && leaf.number !== only) continue;
      if (leaf.side && leaf.side !== side) continue;
      const amount = 1_000 + i;
      const party =
        leaf.number === '131'
          ? 'customer'
          : leaf.number === '331'
            ? 'supplier'
            : undefined;
      const counter = leaf.number === '1111' ? '1112' : '1111';
      if (leaf.number === '1111' && side === 'credit') continue;
      made.push(
        await voucher(
          w,
          `${YEAR}-03-15`,
          'journalEntry',
          side === 'debit'
            ? [
                [leaf.number, amount, 0, party],
                [counter, 0, amount],
              ]
            : [
                [leaf.number, 0, amount, party],
                [counter, amount, 0],
              ],
        ),
      );
    }
    return made;
  };
  const broken = async (): Promise<string[]> => {
    const out: string[] = [];
    for (const report of ['b01a', 'b01b'] as const) {
      const r = await get(w, report);
      const total =
        report === 'b01a' ? ['ms_200', 'ms_500'] : ['ms_300', 'ms_600'];
      if (
        valueOf(r, total[0]) !== valueOf(r, total[1]) ||
        valueOf(r, 'check_balance') !== 0
      )
        out.push(report);
    }
    return out;
  };
  for (const side of ['debit', 'credit'] as const) {
    const made = await post(side);
    let failures = await broken();
    const culprits: string[] = [];
    if (failures.length) {
      await remove(w, made);
      for (const leaf of leaves) {
        const one = await post(side, leaf.number);
        if ((await broken()).length) culprits.push(leaf.number);
        await remove(w, one);
      }
      failures = failures.map((f) => `${f}: ${culprits.join(',')}`);
    } else await remove(w, made);
    expect({ side, failures }).toEqual({ side, failures: [] });
  }
});

test('an account the company opens (here 1281 moved to the long-term held-to-maturity category) lands on the line of its category', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const before = await get(w, 'b01b');
  expect(valueOf(before, 'ms_123')).toBe(0);
  expect(valueOf(before, 'ms_253')).toBe(0);
  const long = TT133_CATEGORIES.find((c) => c.name.startsWith('TT133-253 '))!;
  await w
    .knex('accounts')
    .where({ account_number: '1281' })
    .update({ account_category: long.name });
  const no = await voucher(w, `${YEAR}-04-01`, 'journalEntry', [
    ['1281', 300_000, 0],
    ['1111', 0, 300_000],
  ]);
  const after = await get(w, 'b01b');
  expect(valueOf(after, 'ms_253')).toBe(300_000);
  expect(valueOf(after, 'ms_123')).toBe(0);
  expect(valueOf(after, 'check_balance')).toBe(0);
  const a = await get(w, 'b01a');
  expect(valueOf(a, 'ms_122')).toBe(300_000);
  expect(valueOf(a, 'check_balance')).toBe(0);
  await remove(w, [no]);
});

test('the fixtures: the rows of each template are those of the circular, with the formulas printed on the form', () => {
  const dir = path.resolve(import.meta.dirname, '../fixtures/circulars/tt133');
  const names: Record<string, string> = {
    'b01a-dnn.json': 'B01a',
    'b01b-dnn.json': 'B01b',
    'b02-dnn.json': 'B02',
    'b03-dnn-indirect.json': 'B03I',
    'b03-dnn-direct.json': 'B03D',
  };
  for (const [file, key] of Object.entries(names)) {
    const fixture = JSON.parse(readFileSync(path.join(dir, file), 'utf8')) as {
      rows: {
        code: string | null;
        name: string;
        formula?: string | null;
        formulaPrinted?: string | null;
      }[];
    };
    // a total row prints its formula in the name ("(50 = 20 + 30 + 40)"); the fixture keeps it apart in `formula`, or in `formulaPrinted`
    // where the form spells it differently from the computed one (B02-DNN code 10: "(10= 01- 02)")
    const printed = (r: {
      name: string;
      formula?: string | null;
      formulaPrinted?: string | null;
    }): string =>
      r.formula ? `${r.name} (${r.formulaPrinted ?? r.formula})` : r.name;
    const template = TT133_TEMPLATES.find((t) => t.key === key)!;
    const visible = template.rows.filter((r) => !r.hiddenCalculation);
    expect(visible.map((r) => r.displayName)).toEqual(
      fixture.rows.map(printed),
    );
    expect(visible.map((r) => r.referenceCode.replace(/^ms_/u, ''))).toEqual(
      fixture.rows.map((r, i) => r.code ?? visible[i].referenceCode),
    );
  }
});

test('the company says which circular it keeps its books under, to any signed-in person', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  for (const session of [w.none, w.plain, w.admin]) {
    const reply = await call(session, `${BASE}/framework`);
    expect(reply.status).toBe(200);
    // The year of the ledger is on the default basis (going concern): the statements of that set.
    expect(reply.body.data).toEqual({
      framework: 'tt133',
      basis: 'goingConcern',
      forms: ['b01a', 'b01b', 'b02', 'b03', 'f01', 'b09'],
    });
  }
});

test('F01-DNN: the accounts of level 1 of the trial balance, and each of the three pairs of columns balances', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const reply = await call(
    w.plain,
    `/accounting/reports/trialBalance?fiscalYear=${String(FISCAL.fromFiscalYear)}`,
  );
  expect(reply.status).toBe(200);
  const result = reply.body.data;
  expect(result.unbalanced).toEqual({
    opening: false,
    period: false,
    closing: false,
  });
  const { trialData } = await import('../../server/print/report-data.js');
  const data = trialData(result) as {
    rows: { number: string; name: string }[];
    total: Record<string, string>;
    unbalanced: Record<string, boolean>;
  };
  expect(data.rows.length).toBeGreaterThan(5);
  // Level 1 only (three digits), the accounts of the sample ledger among them.
  for (const row of data.rows) expect(row.number).toMatch(/^\d{3}$/u);
  const numbers = data.rows.map((row) => row.number);
  for (const expected of ['111', '112', '131', '331', '511', '632'])
    expect(numbers).toContain(expected);
  expect(data.total.openingDebitText).toBe(data.total.openingCreditText);
  expect(data.total.debitText).toBe(data.total.creditText);
  expect(data.total.closingDebitText).toBe(data.total.closingCreditText);
  expect(data.unbalanced).toEqual(result.unbalanced);
  // The total printed is the sum of the rows printed (the tree nets the contra account 214 into its root, the form does not).
  const sum = (field: string): number =>
    result.rows
      .filter((row: Row) => /^\d{3}$/u.test(String(row.number ?? '')))
      .reduce((acc: number, row: Row) => acc + Number(row[field] ?? 0), 0);
  expect(data.total.closingDebitText).toBe(
    sum('closingDebit').toLocaleString('vi-VN', { maximumFractionDigits: 2 }),
  );
  expect(sum('closingDebit')).toBeCloseTo(sum('closingCredit'), 2);
});

test('"Cách lấy số" nhóm 1 (TT133): B02 mã 02 chỉ lấy Nợ 511 đối ứng Có 111/112/131, mã 31/32 lấy chênh lệch thanh lý ghi tổng, B01 vẫn cân', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = await get(w, 'b02');
  const at = (r: any, code: string): number =>
    r.rows.some((x: any) => x.referenceCode === code) ? valueOf(r, code) : 0;
  const day = `${YEAR}-12-20`;
  const made: string[] = [];
  // Hàng bán bị trả lại 200.000 (Nợ 5111, Có 131): giảm trừ doanh thu.
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['5111', 200_000, 0],
      ['131', 0, 200_000, 'customer'],
    ]),
  );
  // Điều chỉnh sang tài khoản thuế (Nợ 5111, Có 33311) không phải giảm trừ theo hướng dẫn.
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['5111', 50_000, 0],
      ['33311', 0, 50_000],
    ]),
  );
  // Kết chuyển Nợ 511, Có 911 không phải giảm trừ doanh thu.
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['5111', 80_000, 0],
      ['911', 0, 80_000],
    ]),
  );
  // Thanh lý có lãi 300.000 (711 ghi 1.000.000, 811 ghi 700.000) và thanh lý lỗ 400.000 (711 300.000, 811 700.000).
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['1121', 1_100_000, 0],
      ['811', 700_000, 0],
      ['2141', 100_000, 0],
      ['2111', 0, 800_000],
      ['711', 0, 1_000_000],
      ['33311', 0, 100_000],
    ]),
  );
  made.push(
    await voucher(w, day, 'journalEntry', [
      ['1121', 330_000, 0],
      ['811', 700_000, 0],
      ['2141', 100_000, 0],
      ['2111', 0, 800_000],
      ['711', 0, 300_000],
      ['33311', 0, 30_000],
    ]),
  );
  const after = await get(w, 'b02');
  expect(at(after, 'ms_02') - at(base, 'ms_02')).toBe(200_000);
  expect(at(after, 'ms_31') - at(base, 'ms_31')).toBe(300_000);
  expect(at(after, 'ms_32') - at(base, 'ms_32')).toBe(400_000);
  for (const report of ['b01a', 'b01b'] as const) {
    const sheet = await get(w, report);
    expect(valueOf(sheet, 'check_balance')).toBe(0);
  }
  await remove(w, made);
}, 600_000);

test('"Cách lấy số" nhóm 2 (TT133): B03 gián tiếp mã 10 lấy 331 dư Nợ, mã 12 lấy 131 dư Có', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const at = (r: any, code: string): number =>
    r.rows.some((x: any) => x.referenceCode === code) ? valueOf(r, code) : 0;
  const base = await get(w, 'b03', { method: 'indirect' });
  const day = `${YEAR}-12-26`;
  const a = await voucher(w, day, 'paymentEntry', [
    ['331', 300_000, 0, 'supplier'],
    ['1121', 0, 300_000],
  ]);
  const b = await voucher(w, day, 'paymentEntry', [
    ['1121', 200_000, 0],
    ['131', 0, 200_000, 'customer'],
  ]);
  const after = await get(w, 'b03', { method: 'indirect' });
  expect(at(after, 'ms_10') - at(base, 'ms_10')).toBe(-300_000);
  expect(at(after, 'ms_12') - at(base, 'ms_12')).toBe(200_000);
  expect(valueOf(after, 'check_cash')).toBe(0);
  await remove(w, [a, b]);
}, 600_000);

test('"Cách lấy số" nhóm 2 (TT133): trả người bán khoản đầu tư vào mã 23, thu khách hàng bán khoản đầu tư vào mã 24, không vào mã 02/01', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const at = (r: any, code: string): number =>
    r.rows.some((x: any) => x.referenceCode === code) ? valueOf(r, code) : 0;
  const base = await get(w, 'b03', { method: 'direct' });
  const day = `${YEAR}-12-27`;
  const buy = await voucher(w, day, 'journalEntry', [
    ['2281', 400_000, 0],
    ['331', 0, 400_000, 'supplier'],
  ]);
  const pay = await voucher(w, day, 'paymentEntry', [
    ['331', 400_000, 0, 'supplier'],
    ['1121', 0, 400_000],
  ]);
  const sell = await voucher(w, day, 'journalEntry', [
    ['131', 150_000, 0, 'customer'],
    ['2281', 0, 150_000],
  ]);
  const collect = await voucher(w, day, 'paymentEntry', [
    ['1121', 150_000, 0],
    ['131', 0, 150_000, 'customer'],
  ]);
  await w
    .knex('gl_entries')
    .whereIn('voucher_no', [pay, collect])
    .update({ against_voucher_type: 'journalEntry' });
  await w
    .knex('gl_entries')
    .where('voucher_no', pay)
    .update({ against_voucher: buy });
  await w
    .knex('gl_entries')
    .where('voucher_no', collect)
    .update({ against_voucher: sell });
  const after = await get(w, 'b03', { method: 'direct' });
  expect(at(after, 'ms_23') - at(base, 'ms_23')).toBe(-400_000);
  expect(at(after, 'ms_24') - at(base, 'ms_24')).toBe(150_000);
  expect(at(after, 'ms_01') - at(base, 'ms_01')).toBe(0);
  expect(at(after, 'ms_02') - at(base, 'ms_02')).toBe(0);
  expect(valueOf(after, 'check_cash')).toBe(0);
  await remove(w, [buy, pay, sell, collect]);
}, 600_000);

test('"Cách lấy số" nhóm 2 (TT133): 335 vai trò lãi vay vào mã 04, 242 vai trò đầu tư vào mã 21, 338 vai trò tài chính (cổ tức) vào mã 35, 4111 phân loại nợ vào mã 33 và 34', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const at = (r: any, code: string): number =>
    r.rows.some((x: any) => x.referenceCode === code) ? valueOf(r, code) : 0;
  const base = await get(w, 'b03', { method: 'direct' });
  const day = `${YEAR}-12-26`;
  const interest = await voucher(w, day, 'journalEntry', [
    ['335', 70_000, 0],
    ['1121', 0, 70_000],
  ]);
  const land = await voucher(w, day, 'journalEntry', [
    ['242', 90_000, 0],
    ['1121', 0, 90_000],
  ]);
  const dividend = await voucher(w, day, 'journalEntry', [
    ['3388', 40_000, 0],
    ['1121', 0, 40_000],
  ]);
  const issue = await voucher(w, day, 'journalEntry', [
    ['1121', 300_000, 0],
    ['4111', 0, 300_000],
  ]);
  const buyback = await voucher(w, day, 'journalEntry', [
    ['4111', 50_000, 0],
    ['1121', 0, 50_000],
  ]);
  const plain = await get(w, 'b03', { method: 'direct' });
  const d = (r: any, code: string) => at(r, code) - at(base, code);
  expect(d(plain, 'ms_04')).toBe(0);
  expect(d(plain, 'ms_21')).toBe(0);
  expect(d(plain, 'ms_35')).toBe(0);
  expect(d(plain, 'ms_33')).toBe(0);
  await w
    .knex('accounts')
    .where('id', w.acc['335'])
    .update({ cash_flow_role: 'interest' });
  await w
    .knex('accounts')
    .where('id', w.acc['242'])
    .update({ cash_flow_role: 'investing' });
  await w
    .knex('accounts')
    .where('id', w.acc['3388'])
    .update({ cash_flow_role: 'financing' });
  await w
    .knex('accounts')
    .where('id', w.acc['4111'])
    .update({ liability_class: true });
  try {
    const marked = await get(w, 'b03', { method: 'direct' });
    expect(d(marked, 'ms_04')).toBe(-70_000);
    expect(d(marked, 'ms_21')).toBe(-90_000);
    expect(d(marked, 'ms_35')).toBe(-40_000);
    expect(d(marked, 'ms_33')).toBe(300_000);
    expect(d(marked, 'ms_34')).toBe(-50_000);
    expect(valueOf(marked, 'check_cash')).toBe(0);
  } finally {
    await w
      .knex('accounts')
      .whereIn('id', [w.acc['335'], w.acc['242'], w.acc['3388']])
      .update({ cash_flow_role: null });
    await w
      .knex('accounts')
      .where('id', w.acc['4111'])
      .update({ liability_class: false });
  }
  await remove(w, [interest, land, dividend, issue, buyback]);
}, 600_000);

test('"Cách lấy số" nhóm 2 (TT133): vay chuyển trả ngay người bán (Nợ 331, Có 3411, không qua tiền) vào mã 33 và mã 21 (hoá đơn mua TSCĐ) hoặc mã 02 (hoá đơn khác)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const at = (r: any, code: string): number =>
    r.rows.some((x: any) => x.referenceCode === code) ? valueOf(r, code) : 0;
  const base = await get(w, 'b03', { method: 'direct' });
  const day = `${YEAR}-12-27`;
  const asset = await voucher(w, day, 'journalEntry', [
    ['2111', 400_000, 0],
    ['331', 0, 400_000, 'supplier'],
  ]);
  const goods = await voucher(w, day, 'journalEntry', [
    ['156', 100_000, 0],
    ['331', 0, 100_000, 'supplier'],
  ]);
  const loanAsset = await voucher(w, day, 'journalEntry', [
    ['331', 400_000, 0, 'supplier'],
    ['3411', 0, 400_000],
  ]);
  const loanGoods = await voucher(w, day, 'journalEntry', [
    ['331', 100_000, 0, 'supplier'],
    ['3411', 0, 100_000],
  ]);
  await w
    .knex('gl_entries')
    .where('voucher_no', loanAsset)
    .update({ against_voucher_type: 'journalEntry', against_voucher: asset });
  await w
    .knex('gl_entries')
    .where('voucher_no', loanGoods)
    .update({ against_voucher_type: 'journalEntry', against_voucher: goods });
  const after = await get(w, 'b03', { method: 'direct' });
  expect(at(after, 'ms_33') - at(base, 'ms_33')).toBe(500_000);
  expect(at(after, 'ms_21') - at(base, 'ms_21')).toBe(-400_000);
  expect(at(after, 'ms_02') - at(base, 'ms_02')).toBe(-100_000);
  expect(valueOf(after, 'check_cash')).toBe(0);
  await remove(w, [asset, goods, loanAsset, loanGoods]);
}, 600_000);

test('"Cách lấy số" nhóm 3: kỳ hạn chia vay 416/425 và đầu tư 123/253 của B01b theo lịch đến hạn, tương đương tiền theo kỳ hạn gốc (110), B01a không chia ngắn dài, cả hai vẫn cân', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const at = (r: any, code: string): number =>
    r.rows.some((row: any) => row.referenceCode === code)
      ? valueOf(r, code)
      : 0;
  const base = {
    a: await get(w, 'b01a'),
    b: await get(w, 'b01b'),
  };
  const day = `${YEAR}-12-26`;
  const near = `${YEAR + 1}-06-30`;
  const far = `${YEAR + 2}-06-30`;
  const ids: string[] = [];
  const schedule = async (number: string, rows: [string, number][]) => {
    for (const [index, [due, amount]] of rows.entries()) {
      const id = `lay-so-133-${number}-${index}-${Date.now()}`;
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
  const vouchers = [
    await voucher(w, day, 'journalEntry', [
      ['112', 800_000, 0],
      ['3411', 0, 800_000],
    ]),
    await voucher(w, day, 'journalEntry', [
      ['1281', 200_000, 0],
      ['112', 0, 200_000],
    ]),
  ];
  try {
    const both = async () => ({
      a: await get(w, 'b01a'),
      b: await get(w, 'b01b'),
    });
    const none = await both();
    expect(at(none.b, 'ms_416') - at(base.b, 'ms_416')).toBe(800_000);
    expect(at(none.b, 'ms_425') - at(base.b, 'ms_425')).toBe(0);
    expect(at(none.a, 'ms_316') - at(base.a, 'ms_316')).toBe(800_000);
    expect(valueOf(none.b, 'check_balance')).toBe(0);
    expect(valueOf(none.a, 'check_balance')).toBe(0);
    await schedule('3411', [
      [near, 300_000],
      [far, 500_000],
    ]);
    const split = await both();
    expect(at(split.b, 'ms_416') - at(base.b, 'ms_416')).toBe(300_000);
    expect(at(split.b, 'ms_425') - at(base.b, 'ms_425')).toBe(500_000);
    // B01a has one line for loans: the split changes nothing there.
    expect(at(split.a, 'ms_316') - at(base.a, 'ms_316')).toBe(800_000);
    expect(valueOf(split.b, 'check_balance')).toBe(0);
    // 1281 with an original term of 3 months is a cash equivalent (code 110 of both sheets) and is not in 122/123.
    await mark('1281', { original_term_months: 3 });
    const equivalent = await both();
    expect(at(equivalent.b, 'ms_110') - at(base.b, 'ms_110')).toBe(200_000);
    expect(at(equivalent.b, 'ms_123') - at(base.b, 'ms_123')).toBe(0);
    expect(at(equivalent.a, 'ms_110') - at(base.a, 'ms_110')).toBe(200_000);
    expect(at(equivalent.a, 'ms_122') - at(base.a, 'ms_122')).toBe(0);
    await mark('1281', { original_term_months: 6 });
    await schedule('1281', [[near, 200_000]]);
    const short = await both();
    expect(at(short.b, 'ms_110') - at(base.b, 'ms_110')).toBe(0);
    expect(at(short.b, 'ms_123') - at(base.b, 'ms_123')).toBe(200_000);
    expect(at(short.a, 'ms_122') - at(base.a, 'ms_122')).toBe(200_000);
    expect(valueOf(short.b, 'check_balance')).toBe(0);
    expect(valueOf(short.a, 'check_balance')).toBe(0);
  } finally {
    await w.knex('account_term_schedules').whereIn('id', ids).del();
    await mark('1281', { original_term_months: null });
    await w
      .knex('payment_ledger_entries')
      .whereIn('voucher_no', vouchers)
      .del();
    await w.knex('gl_entries').whereIn('voucher_no', vouchers).del();
  }
}, 600_000);

test('"Cách lấy số" nhóm 5: B03 mã 60 gồm tương đương tiền theo kỳ hạn gốc (cả hai phương pháp), mã 70 vẫn bằng mã 110 B01 và dòng kiểm bằng 0', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = {
    direct: await get(w, 'b03', { method: 'direct' }),
    indirect: await get(w, 'b03', { method: 'indirect' }),
  };
  const prior = await voucher(w, `${YEAR - 1}-06-30`, 'journalEntry', [
    ['1281', 200_000, 0],
    ['3411', 0, 200_000],
  ]);
  const mark = (values: Record<string, unknown>) =>
    w.knex('accounts').where('id', w.acc['1281']).update(values);
  try {
    for (const method of ['direct', 'indirect'] as const) {
      const none = await get(w, 'b03', { method });
      expect(valueOf(none, 'ms_60') - valueOf(base[method], 'ms_60')).toBe(0);
    }
    await mark({ original_term_months: 3 });
    for (const method of ['direct', 'indirect'] as const) {
      const equivalent = await get(w, 'b03', { method });
      expect(
        valueOf(equivalent, 'ms_60') - valueOf(base[method], 'ms_60'),
      ).toBe(200_000);
      expect(valueOf(equivalent, 'check_cash')).toBe(0);
    }
  } finally {
    await mark({ original_term_months: null });
    await w.knex('payment_ledger_entries').where('voucher_no', prior).del();
    await w.knex('gl_entries').where('voucher_no', prior).del();
  }
}, 600_000);

test('"Cách lấy số" mã 01 trực tiếp (TT133): tiền thu có đối ứng 515 cùng chứng từ với 121 vào mã 01, 515 đứng riêng vào mã 25', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const sheet = () => get(w, 'b03', { method: 'direct' });
  const at = (r: any, code: string): number =>
    r.rows.some((x: any) => x.referenceCode === code) ? valueOf(r, code) : 0;
  const base = await sheet();
  const day = `${YEAR}-12-27`;
  const made: string[] = [];
  try {
    made.push(
      await voucher(w, day, 'journalEntry', [
        ['1121', 150_000, 0],
        ['121', 0, 100_000],
        ['515', 0, 50_000],
      ]),
    );
    const sold = await sheet();
    expect(at(sold, 'ms_01') - at(base, 'ms_01')).toBe(150_000);
    expect(at(sold, 'ms_25') - at(base, 'ms_25')).toBe(0);
    made.push(
      await voucher(w, day, 'journalEntry', [
        ['1121', 40_000, 0],
        ['515', 0, 40_000],
      ]),
    );
    const interest = await sheet();
    expect(at(interest, 'ms_01') - at(sold, 'ms_01')).toBe(0);
    expect(at(interest, 'ms_25') - at(sold, 'ms_25')).toBe(40_000);
  } finally {
    for (const no of made) {
      await w.knex('payment_ledger_entries').where('voucher_no', no).del();
      await w.knex('gl_entries').where('voucher_no', no).del();
    }
  }
}, 600_000);
