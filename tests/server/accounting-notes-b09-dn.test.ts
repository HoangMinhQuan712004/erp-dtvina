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
import ExcelJS from 'exceljs';
import { expect } from 'vitest';

import { TT99_NOTE_FORMS } from '../../server/accounting/notes/tt99-note-forms.js';
import { reportTags } from '../../server/print/report-data.js';
import { SEED_TEMPLATES, shippedTemplate } from '../../server/print/seeds.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * B09-DN and B09-DNKLT of Circular 99 (docs/design/accounting-fields/bctc-bo-sung.md 2): the form follows the basis of the fiscal year;
 * typed figures, a typed word in a column of words and typed parts are kept; "Đầu năm" comes from the final note of the year before,
 * group of columns to group of columns; the Excel file, the Word print and the AI read the same note.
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

test('B09-DN note: form of the basis, typed cells and words, the year before by group of columns, Excel, print and AI', async ({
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

  // The year before: a figure in a "Cuối năm" column of V.2.a and one on V.1, then final.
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
  expect(
    (
      await put(earlierId, 'cell', {
        rowKey: '80',
        column: 0,
        amount: 777,
        version: 2,
      })
    ).status,
  ).toBe(200);
  expect((await put(earlierId, 'finalize', { version: 3 })).status).toBe(200);

  const made = await make({ fiscalYear: current });
  expect(made.status).toBe(201);
  expect(made.body.data).toMatchObject({
    name: `B09-DN ${YEAR}`,
    noteForm: 'b09dn',
  });
  const id = made.body.data.id as string;
  let data = await view(id);
  // "Đầu năm": the second column of V.1; in V.2.a the second column of the "Đầu năm" group takes that of the "Cuối năm" group.
  expect(rowOf(data, '84').cells[1].value).toBe(777);
  expect(rowOf(data, '92').cells[4].value).toBe(888);
  // A typed cell is never filled for the person.
  expect(rowOf(data, '89').cells[4].value).toBeNull();

  // A typed figure moves the Cộng; a column of words takes words and stays out of the sum.
  expect(
    (
      await put(id, 'cell', {
        rowKey: '80',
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
  expect(rowOf(data, '84').cells[0].value).toBe(1_500_000);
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
  expect((await view(klt.body.data.id as string)).note.form).toBe('B09-DNKLT');
});
