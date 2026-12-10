// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import ExcelJS from 'exceljs';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import {
  B09_DN_SOURCES,
  B09_DNKLT_SOURCES,
} from '../../server/accounting/notes/b09-tt99-sources.js';
import { TT99_NOTE_FORMS } from '../../server/accounting/notes/tt99-note-forms.js';
import { reportTags } from '../../server/print/report-data.js';
import { SEED_TEMPLATES, shippedTemplate } from '../../server/print/seeds.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B09-DN and B09-DNKLT of Circular 99 (docs/design/accounting-fields/bctc-bo-sung.md 2): the form follows the basis of the fiscal year; the
 * figures the ledger gives are those of B01-DN and B02-DN; typed figures, a typed word in a column of words and typed parts are kept;
 * "Đầu năm" comes from the final note of the year before, group of columns to group of columns; the Excel file, the Word print and the AI
 * read the same note.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const YEAR = new Date().getFullYear();

type Session = Awaited<ReturnType<typeof signIn>>;
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
async function call(
  session: Session,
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
/** The words of a Word file, tags taken out of the XML. */
function wordsOf(docx: Buffer): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'b09-dn-'));
  try {
    const file = path.join(dir, 'file.docx');
    writeFileSync(file, docx);
    return execFileSync('unzip', ['-p', file, 'word/document.xml'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    }).replace(/<[^>]+>/gu, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Posts the lines of one voucher straight to the ledger: [account number, debit, credit, party type, party]. */
async function post(
  knex: Knex,
  no: string,
  date: string,
  lines: readonly (readonly [string, number, number, string?, string?])[],
  opening = false,
): Promise<void> {
  const accounts = (await knex('accounts').select('id', 'account_number')) as {
    id: string;
    account_number: string | null;
  }[];
  const now = new Date().toISOString();
  for (const [index, [number, debit, credit, type, party]] of lines.entries()) {
    const account = accounts.find((a) => a.account_number === number)!.id;
    await knex('gl_entries').insert({
      id: `${no}-${index}`,
      posting_date: date,
      account,
      party_type: type ?? null,
      party: party ?? null,
      debit,
      credit,
      debit_in_account_currency: debit,
      credit_in_account_currency: credit,
      voucher_type: 'journalEntry',
      voucher_no: no,
      voucher_number: no,
      is_opening: opening,
      is_advance: false,
      is_cancelled: false,
      sort: index,
      created_at: now,
    });
    if (!type) continue;
    const amount = type === 'customer' ? debit - credit : credit - debit;
    await knex('payment_ledger_entries').insert({
      id: `${no}-p${index}`,
      posting_date: date,
      account_type: type === 'customer' ? 'receivable' : 'payable',
      account,
      party_type: type,
      party,
      voucher_type: 'journalEntry',
      voucher_no: no,
      against_voucher_type: 'journalEntry',
      against_voucher_no: no,
      amount,
      amount_in_account_currency: amount,
      delinked: false,
      due_date: date,
      created_at: now,
    });
  }
}
const normal = (tag: string): string => tag.replace(/\[[^\]]*\]/gu, '[i]');

test('the B09-DN and B09-DNKLT templates are shipped and use only tags the note offers', () => {
  for (const [key, file] of [
    ['tt99.b09dn', 'b09-dn.docx'],
    ['tt99.b09dnklt', 'b09-dnklt.docx'],
  ] as const) {
    expect(SEED_TEMPLATES.find((seed) => seed.seedKey === key)?.file).toBe(
      file,
    );
    const offered = new Set(
      reportTags(key).map((info) =>
        normal(info.tag.replace(/^\{d\./u, '').replace(/\}$/u, '')),
      ),
    );
    const words = wordsOf(shippedTemplate(file));
    const used = [...words.matchAll(/\{d\.([^}|]+)(?:\|[^}]*)?\}/gu)].map(
      (match) => normal(match[1]!),
    );
    expect(used.length).toBeGreaterThan(100);
    // The company's tags belong to every report.
    expect(
      used.filter((tag) => !tag.startsWith('company.') && !offered.has(tag)),
    ).toEqual([]);
    // The heading over a group of columns is printed.
    expect(words).toContain('Cuối năm');
  }
});

test('every ledger figure of a grouped table sits under its own year and its own heading', () => {
  const wrong: string[] = [];
  for (const [form, sources] of [
    [TT99_NOTE_FORMS[0]!, B09_DN_SOURCES],
    [TT99_NOTE_FORMS[1]!, B09_DNKLT_SOURCES],
  ] as const)
    for (const row of form.rows) {
      const table = form.tables.find((item) => item.id === row.table);
      const opening = table?.columnGroups?.find((g) => g.label === 'Đầu năm');
      if (!table || !opening || row.type !== 'tableRow') continue;
      const read = new Map<string, number[]>();
      sources[row.order]!.cells.forEach((cell, at) => {
        if (cell.kind !== 'auto') return;
        // The reading of the opening sits in the group "Đầu năm", the reading of the end outside it.
        if (opening.columns.includes(at) !== (cell.column === 1))
          wrong.push(`${form.key} ${row.order} column ${at}: wrong year`);
        const name = table.columns[at]!;
        read.set(name, [...(read.get(name) ?? []), at]);
      });
      // Both years of a reading are under the same heading ("Giá gốc" with "Giá gốc").
      for (const [name, at] of read)
        if (at.length !== 2)
          wrong.push(
            `${form.key} ${row.order}: ${name} read ${at.length} time`,
          );
    }
  expect(wrong).toEqual([]);
});

test('B09-DN note: ledger figures, typed cells and words, the year before by group of columns, Excel, print and AI', async ({
  app,
  testApp,
}) => {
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
  const years: string[] = [];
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
    years.push(made.body.data.id as string);
  }
  const [prior, current] = years as [string, string];
  const party = async (type: string) => {
    const made = await call(
      admin,
      `/documents/${type}/records`,
      send({ values: { name: `${type} A` } }),
    );
    expect(made.status).toBe(201);
    return made.body.data.id as string;
  };
  const customer = await party('customer');
  const supplier = await party('supplier');
  const knex = await (app as Application).container
    .resolve(databaseManagerToken)
    .connection()
    .client<Knex>();
  await post(
    knex,
    'O1',
    `${YEAR - 1}-12-31`,
    [
      ['111', 2_000_000, 0],
      ['41111', 0, 2_000_000],
    ],
    true,
  );
  await post(knex, 'V1', `${YEAR}-01-05`, [
    ['131', 5_500_000, 0, 'customer', customer],
    ['511', 0, 5_000_000],
    ['33311', 0, 500_000],
  ]);
  await post(knex, 'V2', `${YEAR}-01-06`, [
    ['156', 2_200_000, 0],
    ['331', 0, 2_200_000, 'supplier', supplier],
  ]);
  await post(knex, 'V3', `${YEAR}-01-16`, [
    ['112', 10_000_000, 0],
    ['3411', 0, 10_000_000],
  ]);
  await post(knex, 'V4', `${YEAR}-01-17`, [
    ['211', 8_000_000, 0],
    ['112', 0, 8_000_000],
  ]);
  await post(knex, 'V5', `${YEAR}-01-31`, [
    ['6428', 100_000, 0],
    ['2141', 0, 100_000],
    ['6428', 70_000, 0],
    ['3383', 0, 70_000],
  ]);
  const statement = async (report: 'b01' | 'b02') => {
    const reply = await call(
      admin,
      `/accounting/financial/tt99/${report}`,
      send({
        filters:
          report === 'b01'
            ? { asAt: `${YEAR}-12-31`, compareWith: 'none' }
            : {
                filterBasedOn: 'fiscalYear',
                fromFiscalYear: current,
                toFiscalYear: current,
                periodicity: 'yearly',
              },
      }),
    );
    expect(reply.status).toBe(200);
    const key = reply.body.data.columns[0].key as string;
    // A line with nothing on it is left out of the answer.
    return (code: string): number =>
      reply.body.data.rows.find(
        (row: any) => row.referenceCode === `ms_${code}`,
      )?.values[key] ?? 0;
  };
  const b01 = await statement('b01');
  const b02 = await statement('b02');

  const make = (values: object) =>
    call(admin, '/documents/financialNote/records', send({ values }));
  const view = async (id: string) =>
    (await call(admin, `/accounting/notes/${id}`)).body.data;
  const put = (id: string, at: string, body: object) =>
    call(admin, `/accounting/notes/${id}/${at}`, send(body, 'PUT'));
  const rowOf = (data: any, key: string) =>
    data.rows.find((row: any) => row.key === key);

  // A going-concern year has B09-DN: the form of the other basis, and a form of the other circular, are refused.
  for (const noteForm of ['b09dnklt', 'b09dnn']) {
    const wrong = await make({ fiscalYear: current, noteForm });
    expect([wrong.status, wrong.body.error?.reason]).toEqual([
      400,
      'ACCOUNTING_NOTE_FORM',
    ]);
  }

  // The year before: a typed figure in a "Cuối năm" column of V.2.a, then final.
  const earlier = await make({ fiscalYear: prior });
  expect(earlier.status).toBe(201);
  const earlierId = earlier.body.data.id as string;
  expect(
    (
      await put(earlierId, 'cell', {
        rowKey: '89',
        column: 1,
        amount: 888,
        version: 1,
      })
    ).status,
  ).toBe(200);
  expect((await put(earlierId, 'finalize', { version: 2 })).status).toBe(200);

  const made = await make({ fiscalYear: current });
  expect(made.status).toBe(201);
  expect(made.body.data).toMatchObject({
    name: `B09-DN ${YEAR}`,
    noteForm: 'b09dn',
  });
  const id = made.body.data.id as string;
  let data = await view(id);
  const at = (key: string, column = 0): number =>
    rowOf(data, key).cells[column].value;
  // In V.2.a the second column of the "Đầu năm" group takes that of the "Cuối năm" group of the year before.
  expect(at('92', 4)).toBe(888);
  // A typed cell is never filled for the person.
  expect(at('89', 4)).toBeNull();

  // The ledger's figures are the statements' own.
  expect(at('80')).toBe(2_000_000);
  expect(at('81')).toBe(2_000_000);
  expect(at('84')).toBe(b01('110'));
  expect(at('122')).toBe(b01('131'));
  expect(at('122')).toBe(5_500_000);
  expect(at('164')).toBe(2_200_000);
  expect([at('189', 5), at('197', 5), at('200', 5)]).toEqual([
    8_000_000, 100_000, 7_900_000,
  ]);
  expect(at('340') + at('341')).toBe(10_000_000);
  expect(at('361')).toBe(b01('311'));
  expect(at('365')).toBe(b01('311') + b01('331'));
  // The second part of V.17 has its own Cộng: the first part is not in it.
  expect(at('369')).toBe(0);
  expect(at('377', 3)).toBe(b01('314'));
  expect(at('393')).toBe(70_000);
  expect(at('661')).toBe(b02('50'));
  expect(at('671')).toBe(b02('51') + b02('52'));
  // Revenue is split by kind by the person: until then the screen says VII.1 does not add up to B02.
  expect(data.checks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ table: 'VII.1', statement: b02('01') }),
    ]),
  );

  // A typed figure moves the Cộng; a column of words takes words and stays out of the sum.
  expect(
    (
      await put(id, 'cell', {
        rowKey: '89',
        column: 0,
        amount: 1_500_000,
        version: 1,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await put(id, 'cell', {
        rowKey: '154',
        column: 2,
        name: 'Công ty Nợ Xấu',
        version: 2,
      })
    ).status,
  ).toBe(200);
  const part = TT99_NOTE_FORMS[0]!.rows.find((row) => row.type === 'part')!;
  expect(
    (
      await put(id, 'text', {
        part: part.order,
        text: 'Công ty cổ phần',
        version: 3,
      })
    ).status,
  ).toBe(200);
  data = await view(id);
  expect(at('92')).toBe(1_500_000);
  expect(rowOf(data, '154').cells[2]).toMatchObject({
    value: null,
    text: 'Công ty Nợ Xấu',
  });
  expect(rowOf(data, '156').cells[2].value).toBeNull();
  // Final keeps the words.
  expect((await put(id, 'finalize', { version: 4 })).status).toBe(200);
  expect(rowOf(await view(id), '154').cells[2].text).toBe('Công ty Nợ Xấu');

  // The Excel file holds the same figures and words.
  const started = await call(
    admin,
    '/accounting/reports/export',
    send({
      locale: 'vi-VN',
      format: 'xlsx',
      report: 'tt99b09dn',
      filters: { noteId: id },
    }),
  );
  expect(started.status).toBe(202);
  const task = started.body.data.id as string;
  const begun = Date.now();
  for (;;) {
    const state = (await call(admin, `/excel/tasks/${task}`)).body.data;
    if (!['queued', 'running'].includes(String(state.status))) {
      expect(state.status).toBe('completed');
      break;
    }
    if (Date.now() - begun > 90_000) throw new Error('The file did not end.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    Buffer.from(
      await (await admin.fetch(`/excel/tasks/${task}/file`)).arrayBuffer(),
    ) as unknown as ExcelJS.Buffer,
  );
  const cells: unknown[] = [];
  workbook.worksheets[0]!.eachRow((row) =>
    cells.push(...(row.values as unknown[])),
  );
  expect(cells).toEqual(
    expect.arrayContaining([1_500_000, 'Công ty Nợ Xấu', 'Công ty cổ phần']),
  );

  // The Word print fills every tag.
  const printed = await admin.fetch(
    '/print/reports/tt99.b09dn',
    send({ filters: { noteId: id }, output: 'native' }),
  );
  expect(printed.status).toBe(200);
  const words = wordsOf(Buffer.from(await printed.arrayBuffer()));
  expect(words).toContain('1.500.000');
  expect(words).toContain('Công ty Nợ Xấu');
  expect(words).toContain('Công ty cổ phần');
  expect(words).not.toContain('{d.');

  // The AI reads the same note.
  const answer = await call(admin, '/ai/reports/tt99-b09-dn', send({}));
  expect(answer.status).toBe(200);
  expect(answer.body.data.data.note.name).toBe(`B09-DN ${YEAR}`);
  expect(JSON.stringify(answer.body.data.data.tables)).toContain(
    'Công ty Nợ Xấu',
  );
  expect(
    (await call(admin, '/ai/reports/tt99-b09-dnklt', send({}))).body.error
      ?.reason,
  ).toBe('ACCOUNTING_REPORT_BASIS_MISMATCH');

  // A year that is not a going concern has B09-DNKLT.
  expect(
    (
      await call(
        admin,
        `/documents/fiscalYear/records/${current}`,
        send({ values: { statementBasis: 'notGoingConcern' } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  const klt = await make({ fiscalYear: current });
  expect(klt.status).toBe(201);
  expect(klt.body.data).toMatchObject({
    name: `B09-DNKLT ${YEAR}`,
    noteForm: 'b09dnklt',
  });
  data = await view(klt.body.data.id as string);
  expect(data.note.form).toBe('B09-DNKLT');
  expect(at('78')).toBe(2_000_000);
  expect(at('323')).toBe(b01('311') + b01('331'));
  // The opening of the fixed assets: nothing was owned at the start of the year.
  expect([at('162', 5), at('170', 5), at('177', 5)]).toEqual([0, 0, 0]);
  expect(at('605')).toBe(b02('50'));
});
