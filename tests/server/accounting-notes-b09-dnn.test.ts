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
import { B09_DNN_SOURCES } from '../../server/accounting/notes/b09-dnn-sources.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The figures of B09-DNN (docs/design/accounting-fields/bctc-bo-sung.md 2.5) on the small ledger of known figures: each table is the sum of its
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
  const form = TT133_NOTE_FORMS.find((f) => f.key === 'b09dnn')!;
  const auto = await autoFigures({ ctx, registry }, B09_DNN_SOURCES, year);
  return {
    form,
    auto,
    grid: assemble(form, B09_DNN_SOURCES, auto, new Map()),
  };
}
const cell = (grid: any[], order: number, index: number) =>
  grid.find((row) => row.key === String(order))!.cells[index].value as number;
const statement = async (w: World, report: string) =>
  (await run(w.plain, report, { filters: { ...FISCAL, ...AS_AT } })).body.data;

test('B09-DNN V.1 to V.8: each table restates the lines of the balance sheet it belongs to', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { grid } = await figures(app);
  const a = await statement(w, 'b01a');
  // V.1: cash 1111 (2.000.000 opening less 1.000.000 paid), the bank 1121, and what is left of code 110 (the term deposit counted as cash).
  expect(cell(grid, 29, 0)).toBe(1_000_000);
  expect(cell(grid, 29, 1)).toBe(2_000_000);
  expect(cell(grid, 29, 0) + cell(grid, 30, 0) + cell(grid, 31, 0)).toBe(
    valueOf(a, 'ms_110'),
  );
  expect(cell(grid, 32, 0)).toBe(valueOf(a, 'ms_110'));
  // V.2: the held-to-maturity lines add up to line 122, the provisions are the accounts 2291 and 2292.
  expect(cell(grid, 39, 0) + cell(grid, 40, 0)).toBe(valueOf(a, 'ms_122'));
  expect(cell(grid, 34, 0)).toBe(valueOf(a, 'ms_121'));
  expect(cell(grid, 42, 0)).toBe(0);
  // V.3: the other receivables are 141 + 1368 + 1388, and their sum is line 134 of the statement.
  expect(cell(grid, 52, 0)).toBe(300_000);
  expect(cell(grid, 53, 0)).toBe(100_000);
  expect(cell(grid, 54, 0)).toBe(200_000);
  expect(cell(grid, 50, 0)).toBe(valueOf(a, 'ms_134'));
  expect(cell(grid, 46, 0)).toBe(valueOf(a, 'ms_131'));
  // V.4: the stock by account; its Cộng is line 141, and the two "Trong đó" lines are typed and stay out of it.
  expect(cell(grid, 63, 0)).toBe(700_000);
  expect(cell(grid, 69, 0)).toBe(700_000);
  expect(cell(grid, 69, 0)).toBe(valueOf(a, 'ms_141'));
  expect(grid.find((row: any) => row.key === '71')!.cells[0].source).toBe(
    'manual',
  );
  // V.7: 2411 to 2413, and the Cộng is line 170.
  expect(cell(grid, 107, 0)).toBe(400_000);
  expect(cell(grid, 110, 0)).toBe(valueOf(a, 'ms_170'));
  // V.8: the prepaid expenses and what the State owes (no debit balance on 333 here).
  expect(cell(grid, 112, 0)).toBe(150_000);
  expect(cell(grid, 113, 0)).toBe(0);
});

test('B09-DNN V.9 to VI.9: the payables by account, the tax table, the provisions, and the result tables restate the statements', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { grid, auto } = await figures(app);
  const a = await statement(w, 'b01a');
  const pl = (await run(w.plain, 'b02', { filters: FISCAL })).body.data;
  // V.9: the accounts of the lines; the sub-lines of 338 are its accounts.
  expect(cell(grid, 121, 0)).toBe(250_000);
  expect(cell(grid, 122, 0)).toBe(100_000);
  expect(cell(grid, 123, 0)).toBe(450_000);
  expect(cell(grid, 125, 0)).toBe(50_000);
  expect(cell(grid, 126, 0)).toBe(400_000);
  // V.10: a line for each tax account that has a figure: closing, owed in the year, paid in the year.
  const vat = grid.find((row: any) => row.key === '129/33311')!;
  expect(vat.cells.map((c: any) => c.value)).toEqual([0, 500_000, 0, 500_000]);
  expect(auto.dynamic.get(129)!.map((line) => line.number)).toContain('3334');
  // V.12: the provisions add up to line 318.
  expect(cell(grid, 140, 0)).toBe(300_000);
  expect(cell(grid, 143, 0)).toBe(300_000);
  expect(cell(grid, 143, 0)).toBe(valueOf(a, 'ms_318'));
  // VI: the other revenue, the Cộng that is line 01, the expenses, and the tax of the year that is line 51.
  expect(cell(grid, 169, 0)).toBe(120_000);
  expect(cell(grid, 170, 0)).toBe(valueOf(pl, 'ms_01'));
  expect(cell(grid, 203, 0)).toBe(1_100_000);
  expect(cell(grid, 222, 0)).toBe(90_000);
  expect(cell(grid, 224, 0)).toBe(valueOf(pl, 'ms_51'));
  // The typed split of the cost of sales stays empty and its Cộng is 0 until the person types it: it disagrees with line 11.
  expect(cell(grid, 185, 0)).toBe(0);
  expect(valueOf(pl, 'ms_11')).toBe(2_200_000);
});

test('B09-DNN V.13: opening + increase - decrease = closing for each kind of equity, and the closing is line 400', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { grid } = await figures(app);
  const a = await statement(w, 'b01a');
  for (const at of [0, 1, 2, 3, 4, 5, 6])
    expect(
      cell(grid, 146, at) + cell(grid, 147, at) - cell(grid, 148, at),
    ).toBe(cell(grid, 149, at));
  // Capital 2.000.000 at the opening and 10.000.000 more paid in during the year (the identity needs the profit of the year too) (4111), and no decrease.
  expect(cell(grid, 146, 0)).toBe(2_000_000);
  expect(cell(grid, 147, 0)).toBe(10_000_000);
  expect(cell(grid, 149, 0)).toBe(12_000_000);
  expect(cell(grid, 149, 6)).toBe(valueOf(a, 'ms_400'));
});

test('B09-DNN: a note made for a going-concern year opens with the tables, the tax lines and the checks of its statements', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const made = await call(
    w.admin,
    '/documents/financialNote/records',
    send({ values: { fiscalYear: FISCAL.toFiscalYear } }),
  );
  expect(made.status).toBe(201);
  expect(made.body.data.noteForm).toBe('b09dnn');
  const view = (await call(w.admin, `/accounting/notes/${made.body.data.id}`))
    .body.data;
  expect(view.note.form).toBe('B09-DNN');
  expect(view.rows.some((row: any) => row.key === '129/33311')).toBe(true);
  // The typed split of the deductions is empty, so the Cộng of VI.2 disagrees with line 02 of B02-DNN only if the statement has a figure.
  expect(Array.isArray(view.checks)).toBe(true);
  const equity = view.rows.find((row: any) => row.key === '149');
  expect(equity.cells).toHaveLength(7);
});

test('B09-DNN V.5, V.6 and V.11: cost, depreciation and book value by kind of asset, the movement of each, and the loans', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { grid } = await figures(app);
  const a = await statement(w, 'b01a');
  // V.5 tangible assets: cost 8.000.000 bought in the year, depreciation 100.000; each line is opening, increase, decrease, closing.
  const line = (order: number) =>
    [0, 1, 2, 3].map((at) => cell(grid, order, at));
  expect(line(77)).toEqual([0, 8_000_000, 0, 8_000_000]);
  expect(line(78)).toEqual([0, 100_000, 0, 100_000]);
  expect(line(79)).toEqual([0, 8_000_000, 100_000, 7_900_000]);
  for (const order of [77, 78, 79, 81, 82, 83, 85, 86, 87, 95, 96, 97]) {
    const [open, more, less, end] = line(order);
    expect(open + more - less).toBe(end);
  }
  // The book value of the tangible assets is line 151 + 152 of the statement.
  expect(cell(grid, 79, 3)).toBe(valueOf(a, 'ms_150'));
  // V.6: nothing owned; the typed lines are typed.
  expect(line(97)).toEqual([0, 0, 0, 0]);
  expect(grid.find((row: any) => row.key === '99')!.cells[0].source).toBe(
    'manual',
  );
  // V.11: the loan 3411 of 10.000.000 raised in the year, all of it long-term here or short-term by the account's term: the Cộng is line 316.
  expect(cell(grid, 138, 0)).toBe(valueOf(a, 'ms_316'));
  expect(cell(grid, 138, 0)).toBe(10_000_000);
  expect(cell(grid, 138, 1)).toBe(10_000_000);
  expect(cell(grid, 138, 2)).toBe(0);
  expect(cell(grid, 138, 3)).toBe(0);
});

test('B09-DNN V.9: the related-party lines read only the parties marked on their record, and stay out of the Cộng', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const day = `${YEAR}-02-10`;
  // The supplier is owed 300.000 and the customer has paid 400.000 in advance.
  await voucher(w, day, 'purchaseInvoice', [
    ['632', 300_000, 0],
    ['331', 0, 300_000, 'supplier'],
  ]);
  await voucher(w, day, 'paymentEntry', [
    ['1121', 400_000, 0],
    ['131', 0, 400_000, 'customer'],
  ]);
  const read = async () => {
    const { grid } = await figures(app);
    return [117, 119].map((order) => ({
      value: cell(grid, order, 0),
      source: grid.find((row: any) => row.key === String(order))!.cells[0]
        .source,
    }));
  };
  // Nobody is marked: both lines are the ledger's, and zero.
  expect(await read()).toEqual([
    { value: 0, source: 'auto' },
    { value: 0, source: 'auto' },
  ]);
  await w
    .knex('suppliers')
    .where('id', w.supplier)
    .update({ related_party: true });
  expect((await read()).map((line) => line.value)).toEqual([300_000, 0]);
  await w
    .knex('customers')
    .where('id', w.customer)
    .update({ related_party: true });
  expect((await read()).map((line) => line.value)).toEqual([300_000, 400_000]);
  // The Cộng of V.9 is the sum of its lines without the two "Trong đó".
  const { grid } = await figures(app);
  const total = grid.find(
    (row: any) => row.row.table === 'V.9' && row.row.type === 'tableTotal',
  );
  if (total) {
    const lines = grid.filter(
      (row: any) =>
        row.row.table === 'V.9' &&
        row.row.type === 'tableRow' &&
        ![117, 119].includes(row.row.order),
    );
    expect(total.cells[0].value).toBe(
      lines.reduce(
        (sum: number, row: any) => sum + (row.cells[0].value ?? 0),
        0,
      ),
    );
  }
  await w
    .knex('suppliers')
    .where('id', w.supplier)
    .update({ related_party: false });
  expect((await read()).map((line) => line.value)).toEqual([0, 400_000]);
});

test('B09-DNN V.11: the loans from related parties are typed while a line of the loan account names no lender, and read from the ledger once each does', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const existing = (await w
    .knex('financial_notes')
    .where('note_form', 'b09dnn')
    .first()) as { id: string } | undefined;
  const id =
    existing?.id ??
    ((
      await call(
        w.admin,
        '/documents/financialNote/records',
        send({ values: { fiscalYear: FISCAL.toFiscalYear } }),
      )
    ).body.data.id as string);
  const view = async () =>
    (await call(w.admin, `/accounting/notes/${id}`)).body.data;
  const row = (data: any, key: string) =>
    data.rows.find((item: any) => item.key === key);
  const sources = (data: any, key: string) =>
    row(data, key).cells.map((item: any) => item.source);
  // The loan of 10.000.000 on 3411 names no lender: the line is typed, and says why. 3412 has no line at all: read (nil).
  let data = await view();
  expect(sources(data, '133')).toEqual([
    'manual',
    'manual',
    'manual',
    'manual',
  ]);
  expect(row(data, '133').hint).toBe('noLender');
  expect(sources(data, '137')).toEqual(['auto', 'auto', 'auto', 'auto']);
  expect(row(data, '137').hint).toBeUndefined();
  expect(
    (
      await call(
        w.admin,
        `/accounting/notes/${id}/cell`,
        send(
          {
            rowKey: '133',
            column: 0,
            amount: 5,
            version: data.note.version,
          },
          'PUT',
        ),
      )
    ).status,
  ).toBe(200);
  // What the hint says to do: the loan account takes the type Payable, and the lender is chosen on the entry.
  expect(
    (
      await call(
        w.admin,
        `/documents/account/records/${w.acc['3411']}`,
        send({ values: { accountType: 'payable' } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  const old = (await w
    .knex('gl_entries')
    .where({ account: w.acc['3411'], is_cancelled: false })
    .select('id')) as { id: string }[];
  const oldIds = old.map((item) => item.id);
  await w
    .knex('gl_entries')
    .whereIn('id', oldIds)
    .update({ is_cancelled: true });
  const entry = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { postingDate: `${YEAR}-03-01` },
      lines: {
        accounts: [
          {
            values: {
              account: w.acc['1121'],
              debitInAccountCurrency: 7_000_000,
              creditInAccountCurrency: 0,
            },
          },
          {
            values: {
              account: w.acc['3411'],
              partyType: 'supplier',
              party: w.supplier,
              debitInAccountCurrency: 0,
              creditInAccountCurrency: 7_000_000,
            },
          },
        ],
      },
    }),
  );
  expect({ status: entry.status, error: entry.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(
    (
      await call(
        w.admin,
        `/documents/journalEntry/records/${entry.body.data.id}/transitions/submit`,
        send({}),
      )
    ).status,
  ).toBe(200);
  // Every line names its lender now: the figure is the ledger's (nil while the lender is not marked), no longer typed.
  data = await view();
  expect(sources(data, '133')).toEqual(['auto', 'auto', 'auto', 'auto']);
  expect(row(data, '133').hint).toBeUndefined();
  expect(row(data, '133').cells.map((item: any) => item.value)).toEqual([
    0, 0, 0, 0,
  ]);
  await w
    .knex('suppliers')
    .where('id', w.supplier)
    .update({ related_party: true });
  data = await view();
  // Cuối năm, Tăng, Giảm, Đầu năm: borrowed 7.000.000 in the year from a related party; short-term, so nothing on the long-term line.
  expect(row(data, '133').cells.map((item: any) => item.value)).toEqual([
    7_000_000, 7_000_000, 0, 0,
  ]);
  expect(row(data, '135').cells.map((item: any) => item.value)).toEqual([
    0, 0, 0, 0,
  ]);
  // Outside the Cộng: the Cộng is line 316 of the statement, the same with the lender marked or not.
  const total = row(data, '138').cells[0].value as number;
  await w
    .knex('suppliers')
    .where('id', w.supplier)
    .update({ related_party: false });
  expect(row(await view(), '138').cells[0].value).toBe(total);
});
