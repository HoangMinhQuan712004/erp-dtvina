// @vitest-environment node
import { randomUUID } from 'node:crypto';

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

import { reportContext } from '../../server/accounting/reports/shared.js';
import { reportSourceRegistryToken } from '../../server/accounting/financial/sources.js';
import {
  assemble,
  autoFigures,
} from '../../server/accounting/notes/note-figures.js';
import { TT133_NOTE_FORMS } from '../../server/accounting/notes/tt133-note-forms.js';
import { B09_DNNKLT_SOURCES } from '../../server/accounting/notes/b09-dnnklt-sources.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The figures of B09-DNNKLT (docs/design/accounting-fields/bctc-bo-sung.md 2.5) on the small ledger of known figures: each table is the sum of its
 * lines, and the Cộng of a table that has a statement line is that line of the statement.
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
    await voucher(w, d('02', '01'), 'journalEntry', [
      ['1121', 10_000_000, 0],
      ['4111', 0, 10_000_000],
    ]);
    await voucher(w, d('02', '02'), 'journalEntry', [
      ['152', 700_000, 0],
      ['141', 300_000, 0],
      ['1388', 200_000, 0],
      ['1368', 100_000, 0],
      ['2411', 400_000, 0],
      ['242', 150_000, 0],
      ['1281', 3_000_000, 0],
      ['1121', 0, 4_850_000],
    ]);
    await voucher(w, d('02', '03'), 'journalEntry', [
      ['1121', 1_100_000, 0],
      ['335', 0, 250_000],
      ['3368', 0, 100_000],
      ['3388', 0, 400_000],
      ['3382', 0, 50_000],
      ['3521', 0, 300_000],
    ]);
    await voucher(w, d('02', '04'), 'journalEntry', [
      ['1121', 120_000, 0],
      ['5118', 0, 120_000],
    ]);
    await voucher(w, d('02', '05'), 'journalEntry', [
      ['821', 90_000, 0],
      ['3334', 0, 90_000],
    ]);
    return w;
  })();
  return built;
}

const run = async (session: Session, report: string, body: object = {}) =>
  call(session, `${BASE}/tt133/${report}`, send(body));
const valueOf = (result: any, code: string): number => {
  const row = result.rows.find((item: any) => item.referenceCode === code);
  return row ? (row.values[result.columns[0].key] ?? 0) : 0;
};

async function figures(app: Application) {
  const ctx = await reportContext(connectionOf(app));
  const registry = app.container.resolve(reportSourceRegistryToken);
  const year = {
    id: String(FISCAL.toFiscalYear),
    start: `${YEAR}-01-01`,
    end: `${YEAR}-12-31`,
  };
  const form = TT133_NOTE_FORMS.find((f) => f.key === 'b09dnnklt')!;
  const auto = await autoFigures({ ctx, registry }, B09_DNNKLT_SOURCES, year);
  return {
    form,
    auto,
    grid: assemble(form, B09_DNNKLT_SOURCES, auto, new Map()),
  };
}
const cell = (grid: any[], order: number, index: number) =>
  grid.find((row) => row.key === String(order))!.cells[index].value as number;
const statement = async (w: World, report: string) =>
  (await run(w.plain, report, { filters: { ...FISCAL, ...AS_AT } })).body.data;

test("B09-DNNKLT: the tables of the going-concern form that this form shares restate the statements, and its own lines are the ledger's", async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { grid, auto } = await figures(app);
  const a = await statement(w, 'b01a');
  const pl = (await run(w.plain, 'b02', { filters: FISCAL })).body.data;
  // V.1 and V.4: cash and stock by account, and the Cộng that is the statement line.
  expect(cell(grid, 29, 0)).toBe(1_000_000);
  expect(cell(grid, 32, 0)).toBe(valueOf(a, 'ms_110'));
  expect(cell(grid, 60, 0)).toBe(700_000);
  expect(cell(grid, 66, 0)).toBe(valueOf(a, 'ms_141'));
  // V.2: the term deposit (1281) is this form's own line.
  expect(cell(grid, 39, 0)).toBe(3_000_000);
  // V.5: the net book value of the tangible assets: 8.000.000 bought and 100.000 of depreciation in the year; opening + increase - decrease = closing.
  expect(cell(grid, 73, 0)).toBe(0);
  expect(cell(grid, 73, 1)).toBe(8_000_000);
  expect(cell(grid, 73, 2)).toBe(100_000);
  expect(cell(grid, 73, 3)).toBe(7_900_000);
  // V.7, V.9: the accounts of the lines, and the provisions that are line 318.
  expect(cell(grid, 92, 0)).toBe(250_000);
  expect(cell(grid, 94, 0)).toBe(450_000);
  expect(cell(grid, 103, 0)).toBe(300_000);
  expect(cell(grid, 106, 0)).toBe(valueOf(a, 'ms_318'));
  // V.8: a line for each tax account.
  expect(auto.dynamic.get(100)!.map((line) => line.number)).toContain('33311');
  // V.10: the identity of the equity table.
  for (const at of [0, 1, 2, 3, 4, 5, 6])
    expect(
      cell(grid, 109, at) + cell(grid, 110, at) - cell(grid, 111, at),
    ).toBe(cell(grid, 112, at));
  // VI: the other revenue, the Cộng that is line 01, the expenses by account, the tax of the year.
  expect(cell(grid, 132, 0)).toBe(120_000);
  expect(cell(grid, 133, 0)).toBe(valueOf(pl, 'ms_01'));
  expect(cell(grid, 166, 0)).toBe(1_100_000);
  expect(cell(grid, 185, 0)).toBe(90_000);
  expect(cell(grid, 187, 0)).toBe(valueOf(pl, 'ms_51'));
});
