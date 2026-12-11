// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The interim statements of Circular 99 (Điều 17 khoản 3): B01a, B02a, B03a with every indicator of the annual forms, B01b, B02b,
 * B03b with the lines the circular prints, each with the columns of its form (the quarter, the same quarter a year before, the year to
 * date, the year to date a year before). The six-month report is the one of quarter II.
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
const send = (body: unknown) => ({
  method: 'POST',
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
const fixtureRows = (form: string) =>
  (
    JSON.parse(
      readFileSync(`tests/fixtures/circulars/tt99/${form}.json`, 'utf8'),
    ) as { rows: { code: string | null; name: string }[] }
  ).rows;
const spaced = (name: string) => name.split(/\s+/u).join(' ').trim();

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
test('interim statements: the columns of the quarter and of the year to date, full and condensed', async ({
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
  const current = years[1]!;
  const knex = await (app as Application).container
    .resolve(databaseManagerToken)
    .connection()
    .client<Knex>();
  const earned = (no: string, date: string, account: string, amount: number) =>
    post(knex, no, date, [
      ['112', amount, 0],
      [account, 0, amount],
    ]);
  await earned('P1', `${YEAR - 1}-05-10`, '511', 3_000_000);
  await earned('Q1', `${YEAR}-02-15`, '511', 1_000_000);
  await earned('Q2', `${YEAR}-05-15`, '511', 2_000_000);
  await earned('F2', `${YEAR}-05-20`, '515', 300_000);
  await earned('O2', `${YEAR}-05-25`, '711', 40_000);

  const run = async (form: string, quarter: number, method?: string) => {
    const reply = await call(
      admin,
      `/accounting/financial/tt99/${form}`,
      send({
        ...(method ? { method } : {}),
        filters: { interim: { form, quarter, fiscalYear: current } },
      }),
    );
    expect(reply.status).toBe(200);
    const result = reply.body.data as {
      columns: { key: string; from: string; to: string }[];
      rows: {
        referenceCode: string;
        label: string;
        values: Record<string, number>;
      }[];
    };
    return {
      ...result,
      keys: result.columns.map((column) => column.key),
      of: (code: string) =>
        result.rows.find((row) => row.referenceCode === `ms_${code}`)!.values,
    };
  };

  const results = await run('b02a', 2);
  expect(results.keys).toEqual(['current', 'compare', 'ytd', 'ytdCompare']);
  expect(results.columns.map((c) => `${c.from}~${c.to}`)).toEqual([
    `${YEAR}-04-01~${YEAR}-06-30`,
    `${YEAR - 1}-04-01~${YEAR - 1}-06-30`,
    `${YEAR}-01-01~${YEAR}-06-30`,
    `${YEAR - 1}-01-01~${YEAR - 1}-06-30`,
  ]);
  expect(results.of('01')).toEqual({
    current: 2_000_000,
    compare: 3_000_000,
    ytd: 3_000_000,
    ytdCompare: 3_000_000,
  });

  const condensed = await run('b02b', 2);
  expect(condensed.rows.map((row) => row.label)).toEqual(
    fixtureRows('b02b-dn').map((row) => spaced(row.name)),
  );
  // "Doanh thu hoạt động tài chính và thu nhập khác" is 22 and 31 of B02-DN.
  expect(condensed.of('31')).toEqual({
    current: 340_000,
    compare: 0,
    ytd: 340_000,
    ytdCompare: 0,
  });
  expect(condensed.of('50').current).toBe(results.of('50').current);
  expect(condensed.of('60').ytd).toBe(results.of('60').ytd);

  const position = await run('b01a', 1);
  expect(position.keys).toEqual(['current', 'compare']);
  expect(position.of('110')).toEqual({
    current: 4_000_000,
    compare: 3_000_000,
  });
  const short = await run('b01b', 2);
  expect(short.rows.map((row) => row.label)).toEqual(
    fixtureRows('b01b-dn').map((row) => spaced(row.name)),
  );
  expect(short.of('110')).toEqual({ current: 6_340_000, compare: 3_000_000 });
  expect(short.of('280').current).toBe(short.of('440').current);

  for (const method of ['direct', 'indirect']) {
    const flows = await run('b03a', 2, method);
    expect(flows.keys).toEqual(['current', 'compare']);
    expect(flows.of('70')).toEqual({
      current: 6_340_000,
      compare: 3_000_000,
    });
  }
  // Both methods give the same operating cash: money from other income (TK 711) is in the profit of the indirect method already.
  expect((await run('b03a', 2, 'indirect')).of('20').current).toBe(
    (await run('b03a', 2, 'direct')).of('20').current,
  );
  const shortFlows = await run('b03b', 2);
  expect(shortFlows.rows.map((row) => row.label)).toEqual(
    fixtureRows('b03b-dn').map((row) => spaced(row.name)),
  );
  expect(shortFlows.of('60').current).toBe(4_000_000);
  expect(shortFlows.of('60').ytd).toBe(3_000_000);
  expect(shortFlows.of('70').current).toBe(6_340_000);
  expect(shortFlows.of('70').ytd).toBe(6_340_000);
  // Line 62 has a figure (zero), and the form's own total 70 = 50 + 60 + 61 + 62 holds in every column.
  for (const key of ['current', 'compare', 'ytd', 'ytdCompare']) {
    expect(shortFlows.of('62')[key]).toBe(0);
    expect(shortFlows.of('70')[key]).toBe(
      ['50', '60', '61', '62'].reduce(
        (sum, code) => sum + (shortFlows.of(code)[key] ?? 0),
        0,
      ),
    );
  }

  // The choice of the period belongs to an interim statement and to no other.
  for (const [report, filters] of [
    ['b02a', {}],
    ['b02', { interim: { form: 'b02a', quarter: 1, fiscalYear: current } }],
    ['b02b', { interim: { form: 'b02a', quarter: 1, fiscalYear: current } }],
  ] as const)
    expect(
      (
        await call(
          admin,
          `/accounting/financial/tt99/${report}`,
          send({ filters }),
        )
      ).status,
    ).toBe(400);

  // The Word print of every interim form fills every tag, with the quarter and the year to date side by side.
  for (const form of ['b01a', 'b02a', 'b03a', 'b01b', 'b02b', 'b03b']) {
    const printed = await admin.fetch(
      `/print/reports/tt99.${form}`,
      send({
        filters: { interim: { form, quarter: 2, fiscalYear: current } },
        ...(form === 'b03a' ? { method: 'direct' } : {}),
        output: 'native',
      }),
    );
    expect(printed.status).toBe(200);
    const words = wordsOf(Buffer.from(await printed.arrayBuffer()));
    expect(words).not.toContain('{d.');
    expect(words).toContain(`B ${form.slice(1)} – DN`);
    expect(words).toContain(`30/06/${YEAR}`);
    // As the gazette prints it: "(Dạng …)" under the title, then the date or the period.
    expect(words.indexOf('(Dạng ')).toBeGreaterThan(0);
    expect(words.indexOf('(Dạng ')).toBeLessThan(
      words.indexOf(`30/06/${YEAR}`),
    );
    if (form === 'b02a') {
      expect(words).toContain('Quý II');
      expect(words).toContain('2.000.000');
    }
  }

  // The Excel file has the four columns of the form.
  const started = await call(
    admin,
    '/accounting/reports/export',
    send({
      locale: 'vi-VN',
      format: 'xlsx',
      report: 'tt99b02b',
      filters: { interim: { form: 'b02b', quarter: 2, fiscalYear: current } },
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
  expect(cells).toEqual(expect.arrayContaining([340_000, 2_000_000]));

  // The AI reads the same statement of the same quarter.
  const answer = await call(
    admin,
    '/ai/reports/tt99-b02b',
    send({ quarter: 2, toFiscalYear: current }),
  );
  expect(answer.status).toBe(200);
  expect(JSON.stringify(answer.body.data)).toContain('340000');

  // B09a-DN, the selected notes: one for each quarter, beside the note of the year; the form's own parts, typed.
  const make = (values: object) =>
    call(admin, '/documents/financialNote/records', send({ values }));
  const made = await make({ fiscalYear: current, noteForm: 'b09aq2' });
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  expect(made.body.data.name).toBe(`B09a-DN Quý II ${YEAR}`);
  expect((await make({ fiscalYear: current })).status).toBe(201);
  expect(
    (await make({ fiscalYear: current, noteForm: 'b09aq2' })).status,
  ).toBeGreaterThanOrEqual(400);
  const view = (await call(admin, `/accounting/notes/${id}`)).body.data;
  expect([view.note.form, view.note.start, view.note.end]).toEqual([
    'B09a-DN',
    `${YEAR}-04-01`,
    `${YEAR}-06-30`,
  ]);
  expect(
    view.rows.map((row: { row: { name: string } }) => row.row.name),
  ).toEqual(fixtureRows('b09a-dn').map((row) => row.name));
  const part = fixtureRows('b09a-dn').findIndex((row) =>
    row.name.startsWith('2. Lĩnh vực kinh doanh'),
  );
  expect(
    (
      await call(admin, `/accounting/notes/${id}/text`, {
        ...send({
          part: part + 1,
          text: 'Bán buôn thiết bị',
          version: 1,
        }),
        method: 'PUT',
      })
    ).status,
  ).toBe(200);
  const note = await admin.fetch(
    '/print/reports/tt99.b09a',
    send({ filters: { noteId: id }, output: 'native' }),
  );
  expect(note.status).toBe(200);
  const noteWords = wordsOf(Buffer.from(await note.arrayBuffer()));
  expect(noteWords).toContain('Bán buôn thiết bị');
  expect(noteWords).toContain(`01/04/${YEAR}`);
  expect(noteWords).not.toContain('{d.');
  const read = await call(
    admin,
    '/ai/reports/tt99-b09a-dn',
    send({ quarter: 2 }),
  );
  expect(read.status).toBe(200);
  expect(JSON.stringify(read.body.data)).toContain('Bán buôn thiết bị');
});
