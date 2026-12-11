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
import ExcelJS from 'exceljs';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import { reportContext } from '../../server/accounting/reports/shared.js';
import { reportSourceRegistryToken } from '../../server/accounting/financial/sources.js';
import {
  assemble,
  autoFigures,
} from '../../server/accounting/notes/note-figures.js';
import { TT133_NOTE_FORMS } from '../../server/accounting/notes/tt133-note-forms.js';
import { B09_DNSN_SOURCES } from '../../server/accounting/notes/b09-dnsn-sources.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The figures of B09-DNSN (docs/design/accounting-fields/bctc-bo-sung.md 2.5) on the small ledger of known figures: each table is the sum of its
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
  const form = TT133_NOTE_FORMS.find((f) => f.key === 'b09dnsn')!;
  const auto = await autoFigures({ ctx, registry }, B09_DNSN_SOURCES, year);
  return {
    form,
    auto,
    grid: assemble(form, B09_DNSN_SOURCES, auto, new Map()),
  };
}
const cell = (grid: any[], order: number, index: number) =>
  grid.find((row) => row.key === String(order))!.cells[index].value as number;

test('B09-DNSN: the tables of the balance sheet add up to the statement lines they restate', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { grid } = await figures(app);
  const a = (await run(w.plain, 'b01a', { filters: { ...FISCAL, ...AS_AT } }))
    .body.data;
  // IV.1: Cộng is code 110 of the statement, at the end of the year; cash is 111 and the bank 112 (the opening cash of 2.000.000 is on 1111).
  expect(cell(grid, 16, 0)).toBe(valueOf(a, 'ms_110'));
  expect(cell(grid, 13, 0) + cell(grid, 14, 0) + cell(grid, 15, 0)).toBe(
    valueOf(a, 'ms_110'),
  );
  expect(cell(grid, 13, 0)).toBe(1_000_000);
  // The opening column (the end of the year before): the opening cash only.
  expect(cell(grid, 16, 1)).toBe(2_000_000);
  // IV.3: no stock in the ledger, so the lines and the Cộng are nil and the Cộng is the statement's 141.
  expect(cell(grid, 28, 0)).toBe(valueOf(a, 'ms_141'));
  // IV.5: the Cộng is the statement lines that code 360 of B01-DNSN adds.
  const other = ['315', '317', '318', '319', '320'].reduce(
    (sum, code) => sum + valueOf(a, `ms_${code}`),
    0,
  );
  expect(cell(grid, 34, 0)).toBe(other);
  // IV.2 has the company's own lines: typed figures only, so the Cộng is nil until something is typed.
  expect(cell(grid, 20, 0)).toBe(0);
});

test('B09-DNSN: the tax table has a line for each tax account with a figure, and the results tables are the statement lines', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { grid } = await figures(app);
  const pl = (await run(w.plain, 'b02', { filters: FISCAL })).body.data;
  // IV.4: 33311 (VAT) had 500.000 credited in the year; nothing paid.
  const tax = grid.filter((row) => row.key.startsWith('30/'));
  expect(tax.map((row) => row.key)).toEqual(['30/33311']);
  expect(tax[0].cells.map((c) => c.value)).toEqual([0, 500_000, 0, 500_000]);
  expect(cell(grid, 31, 1)).toBe(500_000);
  expect(cell(grid, 31, 3)).toBe(500_000);
  // V.1: the lines are 01 and 02 of B02-DNN.
  expect(cell(grid, 39, 0)).toBe(valueOf(pl, 'ms_01'));
  expect(cell(grid, 39, 0)).toBe(5_000_000);
  expect(cell(grid, 40, 0)).toBe(valueOf(pl, 'ms_02'));
  // V.2: the management cost 1.000.000 + 100.000 is all on 6422; V.3: nothing on finance or other.
  expect(cell(grid, 42, 0)).toBe(0);
  expect(cell(grid, 43, 0)).toBe(1_100_000);
  expect(cell(grid, 42, 0) + cell(grid, 43, 0)).toBe(valueOf(pl, 'ms_24'));
  expect(cell(grid, 45, 0)).toBe(0);
  expect(cell(grid, 46, 0)).toBe(0);
});

const basisOf = (w: World, value: string, year = FISCAL.toFiscalYear) =>
  call(
    w.admin,
    `/documents/fiscalYear/records/${String(year)}`,
    send({ values: { statementBasis: value } }, 'PATCH'),
  );
const makeNote = (w: World, values: object) =>
  call(w.admin, '/documents/financialNote/records', send({ values }));
const noteView = (w: World, id: string, session = w.admin) =>
  call(session, `/accounting/notes/${id}`);
const rowOf = (view: any, key: string) =>
  view.rows.find((row: any) => row.key === key);
const put = (w: World, id: string, path: string, body: object) =>
  call(w.admin, `/accounting/notes/${id}/${path}`, send(body, 'PUT'));

/** The Excel file of a note, started through the export route and read back as the cells of its first sheet. */
async function fileOf(w: World, body: Row): Promise<unknown[][]> {
  const started = await call(
    w.admin,
    '/accounting/reports/export',
    send({ locale: 'vi-VN', format: 'xlsx', ...body }),
  );
  expect(started.status).toBe(202);
  const id = started.body.data.id as string;
  const begun = Date.now();
  for (;;) {
    const task = (await call(w.admin, `/excel/tasks/${id}`)).body.data as Row;
    if (!['queued', 'running'].includes(String(task.status))) {
      expect(task.status).toBe('completed');
      break;
    }
    if (Date.now() - begun > 90_000) throw new Error('The file did not end.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const file = await w.admin.fetch(`/excel/tasks/${id}/file`);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    Buffer.from(await file.arrayBuffer()) as unknown as ExcelJS.Buffer,
  );
  const rows: unknown[][] = [];
  workbook.worksheets[0]!.eachRow((row) =>
    rows.push((row.values as unknown[]).slice(1)),
  );
  return rows;
}

test('B09-DNSN note: made for a year of the micro basis, typed cells and parts, checks, final and reopen, the year before as "Đầu năm"', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const prior = (await w
    .knex('fiscal_years')
    .where('name', String(YEAR - 1))
    .first()) as { id: string };
  try {
    // The note is made for the form of the year's basis: a going-concern year has B09-DNN, so B09-DNSN is refused.
    const wrong = await makeNote(w, {
      fiscalYear: FISCAL.toFiscalYear,
      noteForm: 'b09dnsn',
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error?.reason).toBe('ACCOUNTING_NOTE_FORM');
    expect((await basisOf(w, 'micro')).status).toBe(200);
    expect((await basisOf(w, 'micro', prior.id)).status).toBe(200);
    // No note made yet: the AI is told so.
    const none = await call(w.plain, '/ai/reports/tt133-b09-dnsn', send({}));
    expect([none.status, none.body.error?.reason]).toEqual([
      404,
      'AI_REPORT_NOTE_MISSING',
    ]);
    // The year before first: a typed figure of 777 on IV.2, made final.
    const earlier = await makeNote(w, { fiscalYear: prior.id });
    expect(earlier.status).toBe(201);
    const earlierId = earlier.body.data.id as string;
    expect(earlier.body.data.name).toBe(`B09-DNSN ${YEAR - 1}`);
    expect(
      (
        await put(w, earlierId, 'cell', {
          rowKey: '18',
          column: 0,
          amount: 777,
          version: 1,
        })
      ).status,
    ).toBe(200);
    expect((await put(w, earlierId, 'finalize', { version: 2 })).status).toBe(
      200,
    );
    // This year's note: the name, the form and the state are the rule's.
    const made = await makeNote(w, { fiscalYear: FISCAL.toFiscalYear });
    expect(made.status).toBe(201);
    const id = made.body.data.id as string;
    expect(made.body.data).toMatchObject({
      name: `B09-DNSN ${YEAR}`,
      noteForm: 'b09dnsn',
      noteState: 'draft',
    });
    // One note for each year and form: the second is refused as already existing.
    expect(
      (await makeNote(w, { fiscalYear: FISCAL.toFiscalYear })).status,
    ).toBe(409);
    // The figures: IV.1 from the ledger, the typed lines empty.
    let view = (await noteView(w, id)).body.data;
    expect(view.note).toMatchObject({
      form: 'B09-DNSN',
      state: 'draft',
      version: 1,
    });
    expect(view.comparison).toBe('priorNote');
    expect(rowOf(view, '16').cells[0].value).toBe(5_500_000);
    expect(rowOf(view, '18').cells.map((c: any) => c.source)).toEqual([
      'manual',
      'manual',
    ]);
    // "Đầu năm" of the Cộng of IV.2 is the Cuối năm of the final note of the year before.
    expect(rowOf(view, '20').cells[1].value).toBe(777);
    // A typed figure: the Cộng follows. The same version again is refused: the first write changed the note.
    expect(
      (
        await put(w, id, 'cell', {
          rowKey: '18',
          column: 0,
          amount: 1_500_000,
          version: 1,
        })
      ).body.data,
    ).toEqual({ version: 2 });
    const stale = await put(w, id, 'cell', {
      rowKey: '18',
      column: 0,
      amount: 1,
      version: 1,
    });
    expect([stale.status, stale.body.error?.reason]).toEqual([
      409,
      'ACCOUNTING_NOTE_STALE',
    ]);
    await put(w, id, 'cell', {
      rowKey: '18',
      column: -1,
      name: 'Phải thu khác',
      version: 2,
    });
    expect(
      (
        await put(w, id, 'text', {
          part: 2,
          text: 'Công ty TNHH một thành viên',
          version: 3,
        })
      ).body.data,
    ).toEqual({ version: 4 });
    // A cell the ledger gives cannot be typed; a part that does not exist cannot be written.
    expect(
      (
        await put(w, id, 'cell', {
          rowKey: '13',
          column: 0,
          amount: 5,
          version: 4,
        })
      ).status,
    ).toBe(400);
    expect(
      (await put(w, id, 'text', { part: 9999, text: 'x', version: 4 })).status,
    ).toBe(400);
    view = (await noteView(w, id)).body.data;
    expect(rowOf(view, '18').name).toBe('Phải thu khác');
    expect(rowOf(view, '18').cells[0].value).toBe(1_500_000);
    expect(rowOf(view, '20').cells[0].value).toBe(1_500_000);
    expect(view.texts['2']).toBe('Công ty TNHH một thành viên');
    // Against code 130 of B01-DNSN (nothing owed) the check says the typed table does not agree.
    expect(view.checks).toEqual([
      expect.objectContaining({
        table: 'IV.2',
        column: 0,
        note: 1_500_000,
        statement: 0,
      }),
      expect.objectContaining({
        table: 'IV.2',
        column: 1,
        note: 777,
        statement: 0,
      }),
    ]);
    // Chốt keeps the figures; a final note is not changed; Mở lại makes it a draft again.
    expect((await put(w, id, 'finalize', { version: 4 })).body.data).toEqual({
      version: 5,
    });
    const refused = await put(w, id, 'text', {
      part: 2,
      text: 'again',
      version: 5,
    });
    expect([refused.status, refused.body.error?.reason]).toEqual([
      409,
      'ACCOUNTING_NOTE_FINAL',
    ]);
    const finalView = await noteView(w, id);
    expect(finalView.body.error).toBeUndefined();
    view = finalView.body.data;
    expect(view.note.state).toBe('final');
    expect(rowOf(view, '20').cells[0].value).toBe(1_500_000);
    expect((await put(w, id, 'reopen', { version: 5 })).body.data).toEqual({
      version: 6,
    });
    expect((await noteView(w, id)).body.data.note.state).toBe('draft');
    // The Excel file holds the screen's figures as numbers, the typed part and the typed name of a line.
    const sheet = await fileOf(w, {
      report: 'tt133b09dnsn',
      filters: { noteId: id },
    });
    const line = (name: string) => sheet.find((row) => row[0] === name);
    expect(line('Phải thu khác')?.[1]).toBe(1_500_000);
    expect(line('Công ty TNHH một thành viên')).toBeDefined();
    const form = TT133_NOTE_FORMS.find((f) => f.key === 'b09dnsn')!;
    for (const row of form.rows)
      if (row.type === 'section' || row.type === 'tableTitle')
        expect({ name: row.name, found: Boolean(line(row.name!)) }).toEqual({
          name: row.name,
          found: true,
        });
    // The AI reads the same note: only the form of the year's basis, with the same figures.
    const ask = (key: string, body: object = {}) =>
      call(w.plain, `/ai/reports/${key}`, send(body));
    const answer = await ask('tt133-b09-dnsn');
    expect(answer.status).toBe(200);
    expect(answer.body.data.data.note).toMatchObject({
      name: `B09-DNSN ${YEAR}`,
      state: 'Đang lập',
    });
    expect(answer.body.data.truncated).toBe(false);
    const table = answer.body.data.data.tables.find(
      (item: any) => item.table === 'IV.2',
    );
    expect(
      table.lines.find((item: any) => item.name === 'Phải thu khác').values[0],
    ).toBe(1_500_000);
    expect(answer.body.data.data.texts).toEqual([
      expect.objectContaining({ text: 'Công ty TNHH một thành viên' }),
    ]);
    expect((await ask('tt133-b09-dnn')).body.error?.reason).toBe(
      'ACCOUNTING_REPORT_BASIS_MISMATCH',
    );
    expect(
      (await ask('tt133-b09-dnsn', { fiscalYear: '1999' })).body.error?.reason,
    ).toBe('AI_REPORT_INPUT_INVALID');
    expect(
      (await call(w.none, '/ai/reports/tt133-b09-dnsn', send({}))).status,
    ).toBe(403);
    // Every change is in the record's log.
    const log = (await w
      .knex('audit_events')
      .where({ object_id: id })
      .select('action')) as { action: string }[];
    expect(log.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'accounting.noteCell',
        'accounting.noteText',
        'accounting.noteFinalize',
        'accounting.noteReopen',
      ]),
    );
    // A person without the right to the record is refused; a visitor with no session is refused.
    const anonymous = await testApp.fetch(
      new Request(
        `http://localhost${testApp.publicBasePath}/api/accounting/notes/${id}`,
      ),
    );
    expect(anonymous.status).toBe(401);
    expect([403, 404]).toContain((await noteView(w, id, w.plain)).status);
    expect([403, 404]).toContain((await noteView(w, id, w.none)).status);
    expect(
      (
        await call(
          w.plain,
          `/accounting/notes/${id}/text`,
          send({ part: 2, text: 'x', version: 6 }, 'PUT'),
        )
      ).status,
    ).toBeGreaterThanOrEqual(403);
  } finally {
    await basisOf(w, 'goingConcern');
    await basisOf(w, 'goingConcern', prior.id);
  }
});
