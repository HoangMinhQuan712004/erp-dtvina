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

import { TT99_ALL_TEMPLATES } from '../../server/accounting/financial/template.js';
import { TT99_B01KLT_MERGED } from '../../server/accounting/financial/tt99-sets-templates.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The statements of Circular 99 for a fiscal year that does not meet the going concern assumption (docs/design/accounting-fields/bctc-bo-sung.md
 * 1, 2): B01-DNKLT, and B02-DNKLT and B03-DNKLT on the forms of B02-DN and B03-DN (Điều 24 khoản 3), on a small ledger of known
 * figures. Each equals the going-concern figures it restates; a statement is served only for the basis of the fiscal year of its
 * period; the statements need a session and the reports right.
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
    await authz.permissionSets.create({
      key: 'reportViewerTt99',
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
      plain: await person('plain', ['reportViewerTt99']),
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
        ['111', 2_000_000, 0],
        ['41111', 0, 2_000_000],
      ],
      { opening: true },
    );
    await voucher(w, d('01', '05'), 'salesInvoice', [
      ['131', 5_500_000, 0, 'customer'],
      ['511', 0, 5_000_000],
      ['33311', 0, 500_000],
    ]);
    await voucher(w, d('01', '06'), 'purchaseInvoice', [
      ['632', 2_200_000, 0],
      ['331', 0, 2_200_000, 'supplier'],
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
      ['6428', 1_000_000, 0],
      ['334', 0, 1_000_000],
    ]);
    await voucher(w, d('01', '14'), 'journalEntry', [
      ['334', 1_000_000, 0],
      ['111', 0, 1_000_000],
    ]);
    await voucher(w, d('01', '16'), 'journalEntry', [
      ['112', 10_000_000, 0],
      ['3411', 0, 10_000_000],
    ]);
    await voucher(w, d('01', '17'), 'journalEntry', [
      ['211', 8_000_000, 0],
      ['1332', 800_000, 0],
      ['112', 0, 8_800_000],
    ]);
    await voucher(w, d('01', '31'), 'journalEntry', [
      ['6428', 100_000, 0],
      ['2141', 0, 100_000],
    ]);
    return w;
  })();
  return built;
}

const run = async (session: Session, report: string, body: object = {}) =>
  call(session, `${BASE}/tt99/${report}`, send(body));
const get = async (w: World, report: string) => {
  const filters = report.startsWith('b01') ? { ...FISCAL, ...AS_AT } : FISCAL;
  const reply = await run(w.plain, report, { filters });
  expect({ report, status: reply.status, error: reply.body.error }).toEqual({
    report,
    status: 200,
    error: undefined,
  });
  return reply.body.data;
};
/** The figure of a line; a line with nothing to show is left out of the result. */
const valueOf = (result: any, code: string): number =>
  result.rows.find((item: any) => item.referenceCode === code)?.values[
    result.columns[0].key
  ] ?? 0;
const figures = (result: any) =>
  result.rows.map((row: any) => [
    row.referenceCode,
    row.values[result.columns[0].key] ?? null,
  ]);
/** Sets the statement basis of the year of the ledger (the year the filters name). */
const basis = (w: World, value: string) =>
  call(
    w.admin,
    `/documents/fiscalYear/records/${FISCAL.toFiscalYear}`,
    send({ values: { statementBasis: value } }, 'PATCH'),
  );
const KLT = ['b01klt', 'b02klt', 'b03klt'];

test('the fixture: the visible rows of B01-DNKLT are the lines of the circular, in order, with the codes', () => {
  const fixture = JSON.parse(
    readFileSync(
      path.resolve(
        import.meta.dirname,
        '../fixtures/circulars/tt99/b01-dnklt.json',
      ),
      'utf8',
    ),
  ) as { rows: { code: string; name: string }[] };
  const template = TT99_ALL_TEMPLATES.find((t) => t.key === 'B01KLT')!;
  const visible = template.rows.filter((r) => !r.hiddenCalculation);
  expect(visible.map((r) => [r.referenceCode, r.displayName])).toEqual(
    fixture.rows.map((r) => [`ms_${r.code}`, r.name]),
  );
});

test('a year that is not a going concern: B01-DNKLT balances and merges the lines of B01-DN, B02-DNKLT and B03-DNKLT give the figures of B02-DN and B03-DN', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  try {
    expect((await basis(w, 'goingConcern')).status).toBe(200);
    const going = await get(w, 'b01');
    const pl = await get(w, 'b02');
    const flow = await get(w, 'b03');
    expect((await basis(w, 'notGoingConcern')).status).toBe(200);
    const klt = await get(w, 'b01klt');
    expect(valueOf(klt, 'ms_440')).toBeGreaterThan(0);
    expect(valueOf(klt, 'ms_100')).toBe(valueOf(klt, 'ms_440'));
    // The loan of the sample ledger has no term data: B01-DN says it could not split it, B01-DNKLT has nothing to split.
    const noTerm = (result: any) =>
      result.warnings.some(
        (x: any) => x.code === 'ACCOUNTING_REPORT_MISSING_TERM_DATA',
      );
    expect(noTerm(going)).toBe(true);
    expect(noTerm(klt)).toBe(false);
    // The sample ledger holds no provision, so the totals are those of B01-DN.
    expect(valueOf(klt, 'ms_100')).toBe(valueOf(going, 'ms_280'));
    expect(valueOf(klt, 'ms_300')).toBe(valueOf(going, 'ms_300'));
    expect(valueOf(klt, 'ms_400')).toBe(valueOf(going, 'ms_400'));
    // Each line is the short-term and the long-term line of B01-DN added together (mục 2.3).
    for (const [code, from] of Object.entries(TT99_B01KLT_MERGED))
      expect({ code, value: valueOf(klt, `ms_${code}`) }).toEqual({
        code,
        value: from.reduce(
          (sum, item) => sum + valueOf(going, `ms_${item}`),
          0,
        ),
      });
    expect(figures(await get(w, 'b02klt'))).toEqual(figures(pl));
    expect(figures(await get(w, 'b03klt'))).toEqual(figures(flow));
  } finally {
    await basis(w, 'goingConcern');
  }
});

test('a statement is served for the basis of the fiscal year of its period only, on the screen and for the AI tools', async ({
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
  const refused = (reply: { status: number; body: any }) => {
    expect(reply.status).toBe(400);
    expect(reply.body.error?.reason).toBe('ACCOUNTING_REPORT_BASIS_MISMATCH');
  };
  try {
    for (const report of KLT)
      refused(await run(w.plain, report, { filters: FISCAL }));
    refused(await ask('tt99-b01klt'));
    expect((await ask('tt99-b01')).status).toBe(200);
    expect((await basis(w, 'notGoingConcern')).status).toBe(200);
    expect((await call(w.none, `${BASE}/framework`)).body.data).toEqual({
      framework: 'tt99',
      basis: 'notGoingConcern',
      forms: ['b01klt', 'b02klt', 'b03klt', 'b09'],
    });
    for (const report of ['b01', 'b02', 'b03'])
      refused(await run(w.plain, report, { filters: FISCAL }));
    refused(await ask('tt99-b01'));
    expect((await ask('tt99-b01klt')).status).toBe(200);
  } finally {
    await basis(w, 'goingConcern');
  }
});

test('the statements of a year that is not a going concern need a session and the reports right', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  try {
    expect((await basis(w, 'notGoingConcern')).status).toBe(200);
    const anonymous = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api${BASE}/tt99/b01klt`,
        send({ filters: FISCAL }),
      ),
    );
    expect(anonymous.status).toBe(401);
    for (const report of KLT)
      expect((await run(w.none, report, { filters: FISCAL })).status).toBe(403);
  } finally {
    await basis(w, 'goingConcern');
  }
});
