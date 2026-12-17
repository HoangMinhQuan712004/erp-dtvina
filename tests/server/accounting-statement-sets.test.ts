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

import { TT133_ALL_TEMPLATES } from '../../server/accounting/financial/template.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The statements of the other bases of Circular 133 (docs/design/accounting-fields/bctc-bo-sung.md 1, 2): B01-DNNKLT for a fiscal year
 * that is not a going concern, B01-DNSN and B02-DNSN for a micro enterprise year, on the same small ledger of known figures as the
 * going-concern statements. Each balances and equals the going-concern figure it restates; a statement is served only for the basis
 * of the fiscal year of its period; the statements need a session and the reports right.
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

const run = async (session: Session, report: string, body: object = {}) =>
  call(session, `${BASE}/tt133/${report}`, send(body));
const get = async (w: World, report: string, extra: object = {}) => {
  const filters =
    report === 'b02' || report === 'b02sn' ? FISCAL : { ...FISCAL, ...AS_AT };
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
/** Sets the statement basis of the year of the ledger (the year the filters name). */
const basis = (w: World, value: string) =>
  call(
    w.admin,
    `/documents/fiscalYear/records/${FISCAL.toFiscalYear}`,
    send({ values: { statementBasis: value } }, 'PATCH'),
  );

test('the fixtures: the visible rows of B01-DNNKLT, B01-DNSN and B02-DNSN are the lines of the circular, in order, with the codes', () => {
  const dir = path.resolve(import.meta.dirname, '../fixtures/circulars/tt133');
  const names: Record<string, string> = {
    'b01-dnnklt.json': 'B01KLT',
    'b01-dnsn.json': 'B01SN',
    'b02-dnsn.json': 'B02SN',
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
    const template = TT133_ALL_TEMPLATES.find((t) => t.key === key)!;
    const visible = template.rows.filter((r) => !r.hiddenCalculation);
    expect(visible.map((r) => r.displayName)).toEqual(
      // a total row prints its formula in the name; the fixture keeps it apart (as in accounting-tt133-statements)
      fixture.rows.map((r) =>
        r.formula ? `${r.name} (${r.formulaPrinted ?? r.formula})` : r.name,
      ),
    );
    expect(visible.map((r) => r.referenceCode.replace(/^ms_/u, ''))).toEqual(
      fixture.rows.map((r, i) => r.code ?? visible[i].referenceCode),
    );
    // Every row that is not an indicator or a heading is hidden (a helper or a check), so it never reaches a screen or a print.
    for (const row of template.rows)
      if (!row.referenceCode.startsWith('ms_') && row.displayName !== '')
        expect(['blankLine', 'calculatedAmount']).toContain(row.dataSource);
  }
});

test('B01-DNNKLT restates the going-concern balance sheet of a year that is not a going concern: it balances and its totals are the figures of B01a-DNN', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  try {
    expect((await basis(w, 'goingConcern')).status).toBe(200);
    const a = await get(w, 'b01a');
    expect((await basis(w, 'notGoingConcern')).status).toBe(200);
    const klt = await get(w, 'b01klt');
    expect(valueOf(klt, 'ms_200')).toBe(valueOf(klt, 'ms_500'));
    expect(valueOf(klt, 'check_balance')).toBe(0);
    // The sample ledger holds no provision, so the two forms give the same assets, liabilities and capital.
    for (const code of ['200', '300', '400', '500', '110', '131', '311', '411'])
      expect(valueOf(klt, `ms_${code}`)).toBe(valueOf(a, `ms_${code}`));
    // 130 = 131 + 132 + 133 + 134 + 135 and 400 = 411 to 417 (the formulas printed on the form).
    expect(valueOf(klt, 'ms_130')).toBe(
      ['131', '132', '133', '134', '135'].reduce(
        (sum, code) => sum + valueOf(klt, `ms_${code}`),
        0,
      ),
    );
    expect(valueOf(klt, 'ms_400')).toBe(
      ['411', '412', '413', '414', '415', '416', '417'].reduce(
        (sum, code) => sum + valueOf(klt, `ms_${code}`),
        0,
      ),
    );
    // 150 is the net book value of the fixed assets and the investment property; 160 is the construction in progress (170 of B01a-DNN).
    expect(valueOf(klt, 'ms_150')).toBe(
      valueOf(a, 'ms_150') + valueOf(a, 'ms_160'),
    );
    expect(valueOf(klt, 'ms_160')).toBe(valueOf(a, 'ms_170'));
  } finally {
    await basis(w, 'goingConcern');
  }
});

test('B01-DNSN and B02-DNSN of a micro enterprise year give the figures of the guidance and the sums of the going-concern lines', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  try {
    expect((await basis(w, 'goingConcern')).status).toBe(200);
    const a = await get(w, 'b01a');
    const pl = await get(w, 'b02');
    expect((await basis(w, 'micro')).status).toBe(200);
    const sn = await get(w, 'b01sn');
    // B01-DNSN balances; each line is the sum of the B01a-DNN lines of the same accounts.
    expect(valueOf(sn, 'ms_200')).toBe(valueOf(sn, 'ms_500'));
    expect(valueOf(sn, 'check_balance')).toBe(0);
    expect(valueOf(sn, 'ms_200')).toBe(valueOf(a, 'ms_200'));
    expect(valueOf(sn, 'ms_110')).toBe(valueOf(a, 'ms_110'));
    expect(valueOf(sn, 'ms_120')).toBe(valueOf(a, 'ms_120'));
    expect(valueOf(sn, 'ms_130')).toBe(valueOf(a, 'ms_130'));
    expect(valueOf(sn, 'ms_140')).toBe(valueOf(a, 'ms_140'));
    expect(valueOf(sn, 'ms_150')).toBe(
      valueOf(a, 'ms_150') + valueOf(a, 'ms_160'),
    );
    expect(valueOf(sn, 'ms_160')).toBe(
      valueOf(a, 'ms_170') + valueOf(a, 'ms_180'),
    );
    expect(valueOf(sn, 'ms_300')).toBe(valueOf(a, 'ms_300'));
    expect(valueOf(sn, 'ms_400')).toBe(valueOf(a, 'ms_400'));
    // 300 = 310 + 320 + 330 + 340 + 350 + 360 and 400 = 410 + 420 + 430.
    expect(valueOf(sn, 'ms_300')).toBe(
      ['310', '320', '330', '340', '350', '360'].reduce(
        (sum, code) => sum + valueOf(sn, `ms_${code}`),
        0,
      ),
    );
    expect(valueOf(sn, 'ms_400')).toBe(
      valueOf(sn, 'ms_410') + valueOf(sn, 'ms_420') + valueOf(sn, 'ms_430'),
    );
    // B02-DNSN: revenue 5.000.000, cost of sales 2.200.000, management cost 1.000.000 + 100.000, nothing else.
    const result = await get(w, 'b02sn');
    expect(valueOf(result, 'ms_01')).toBe(valueOf(pl, 'ms_10'));
    expect(valueOf(result, 'ms_01')).toBe(5_000_000);
    expect(valueOf(result, 'ms_02')).toBe(2_200_000);
    expect(valueOf(result, 'ms_03')).toBe(1_100_000);
    expect(valueOf(result, 'ms_04')).toBe(0);
    // 05 = 01 - 02 - 03 + 04 and 07 = 05 - 06 (the formulas printed on the form); the profit is the one of B02-DNN.
    expect(valueOf(result, 'ms_05')).toBe(1_700_000);
    expect(valueOf(result, 'ms_05')).toBe(valueOf(pl, 'ms_50'));
    expect(valueOf(result, 'ms_06')).toBe(0);
    expect(valueOf(result, 'ms_07')).toBe(valueOf(pl, 'ms_60'));
  } finally {
    await basis(w, 'goingConcern');
  }
});

test('a statement is served for the basis of the fiscal year of its period only, and the menu endpoint says which set the year has', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  try {
    const refused = (reply: { status: number; body: any }) => {
      expect(reply.status).toBe(400);
      expect(reply.body.error?.reason).toBe('ACCOUNTING_REPORT_BASIS_MISMATCH');
    };
    // A going-concern year: the sets of the other bases are refused.
    for (const report of ['b01klt', 'b01sn', 'b02sn'])
      refused(await run(w.plain, report, { filters: { ...FISCAL, ...AS_AT } }));
    expect((await basis(w, 'notGoingConcern')).status).toBe(200);
    expect((await call(w.none, `${BASE}/framework`)).body.data).toEqual({
      framework: 'tt133',
      basis: 'notGoingConcern',
      forms: ['b01klt', 'b02', 'b03', 'b09'],
    });
    refused(await run(w.plain, 'b01a', { filters: { ...FISCAL, ...AS_AT } }));
    refused(await run(w.plain, 'b01sn', { filters: { ...FISCAL, ...AS_AT } }));
    expect((await basis(w, 'micro')).status).toBe(200);
    expect((await call(w.none, `${BASE}/framework`)).body.data).toEqual({
      framework: 'tt133',
      basis: 'micro',
      forms: ['b01sn', 'b02sn', 'b09'],
    });
    refused(await run(w.plain, 'b02', { filters: FISCAL }));
    // The date asks the year that holds it: a day in no year is on the default basis.
    const old = await call(w.none, `${BASE}/framework?date=1990-06-30`);
    expect(old.body.data.basis).toBe('goingConcern');
  } finally {
    await basis(w, 'goingConcern');
  }
});

test('the sets of the other bases need a session and the reports right', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  try {
    expect((await basis(w, 'micro')).status).toBe(200);
    const anonymous = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api${BASE}/tt133/b01sn`,
        send({ filters: { ...FISCAL, ...AS_AT } }),
      ),
    );
    expect(anonymous.status).toBe(401);
    for (const report of ['b01klt', 'b01sn', 'b02sn'])
      expect(
        (await run(w.none, report, { filters: { ...FISCAL, ...AS_AT } }))
          .status,
      ).toBe(403);
  } finally {
    await basis(w, 'goingConcern');
  }
});

test('the AI report tools follow the basis: a statement of another basis is refused, and the fiscal year of the period decides', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const ask = (key: string) =>
    call(
      w.plain,
      `/ai/reports/${key}`,
      send({ ...FISCAL, ...AS_AT, filterBasedOn: undefined }),
    );
  try {
    // A going-concern year: B01a-DNN reads, the statements of the other bases are refused with the reason the screens give.
    expect((await ask('tt133-b01a')).status).toBe(200);
    for (const key of ['tt133-b01klt', 'tt133-b01sn', 'tt133-b02sn']) {
      const refused = await ask(key);
      expect(refused.status).toBe(400);
      expect(refused.body.error?.reason).toBe(
        'ACCOUNTING_REPORT_BASIS_MISMATCH',
      );
    }
    expect((await basis(w, 'micro')).status).toBe(200);
    expect((await ask('tt133-b01sn')).status).toBe(200);
    expect((await ask('tt133-b02sn')).status).toBe(200);
    expect((await ask('tt133-b01a')).body.error?.reason).toBe(
      'ACCOUNTING_REPORT_BASIS_MISMATCH',
    );
  } finally {
    await basis(w, 'goingConcern');
  }
});

test('B01-DNSN code 430 is account 418 less 419 as its guide says, and a balance left on 413 is warned about, not added', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  try {
    expect((await basis(w, 'micro')).status).toBe(200);
    // Without a balance on 413 there is no warning and the statement balances.
    const before = await get(w, 'b01sn');
    expect(
      before.warnings.filter((x: any) =>
        x.accounts.some((a: any) => a.reason === 'exchangeDifferenceOpen'),
      ),
    ).toEqual([]);
    expect(valueOf(before, 'ms_200')).toBe(valueOf(before, 'ms_500'));
    // A revaluation gain of 100.000 left on 413 (not carried to 515 as Điều 52 requires at the end of the period).
    await voucher(w, `${YEAR}-12-20`, 'journalEntry', [
      ['1121', 100_000, 0],
      ['413', 0, 100_000],
    ]);
    const after = await get(w, 'b01sn');
    const warning = after.warnings.find((x: any) =>
      x.accounts.some((a: any) => a.reason === 'exchangeDifferenceOpen'),
    );
    expect(
      warning.accounts.filter(
        (a: any) => a.reason === 'exchangeDifferenceOpen',
      ),
    ).toEqual([
      expect.objectContaining({
        number: '413',
        amount: -100_000, // the closing balance, debit positive
        reason: 'exchangeDifferenceOpen',
      }),
    ]);
    // 430 stays 418 - 419 (here nothing), so the two sides differ by the unclosed 413 and the screen says why.
    expect(valueOf(after, 'ms_430')).toBe(valueOf(before, 'ms_430'));
    expect(valueOf(after, 'ms_200') - valueOf(after, 'ms_500')).toBe(100_000);
  } finally {
    await basis(w, 'goingConcern');
  }
});
