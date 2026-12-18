// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test } from 'vitest';

import { TT133_NOTE_FORMS } from '../../server/accounting/notes/tt133-note-forms.js';
import {
  noteData,
  REPORT_TARGETS,
  reportTags,
  trialData,
} from '../../server/print/report-data.js';
import {
  REGIME_SEEDS,
  SEED_TEMPLATES,
  shippedTemplate,
} from '../../server/print/seeds.js';

/**
 * Step 5 of docs/design/accounting-fields/tt133.md 10 (print): the issued Circular 133 templates are shipped, every `{d.…}` tag they use is
 * a tag the report offers (so a print never shows an empty hole), the two regimes keep their own Phiếu thu and Phiếu chi, and F01-DNN's total is
 * the sum of the rows it prints. The words of the templates against the circular are `scripts/circulars/tt99-compare.mjs`.
 */
function documentXml(file: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'tt133-print-'));
  try {
    const docx = path.join(dir, 'template.docx');
    writeFileSync(docx, shippedTemplate(file));
    return execFileSync('unzip', ['-p', docx, 'word/document.xml'], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const tagsIn = (xml: string): string[] => {
  const text = xml.replace(/<[^>]+>/gu, '');
  return [...text.matchAll(/\{d\.([^}|]+)(?:\|[^}]*)?\}/gu)].map(
    (match) => match[1]!,
  );
};
const normal = (tag: string): string => tag.replace(/\[[^\]]*\]/gu, '[i]');

test('every Circular 133 report template is shipped and uses only tags its report offers', () => {
  const seeds = SEED_TEMPLATES.filter((seed) =>
    seed.seedKey.startsWith('tt133.'),
  );
  expect(seeds.map((seed) => seed.seedKey).sort()).toEqual([
    'tt133.b01a',
    'tt133.b01b',
    'tt133.b01klt',
    'tt133.b01sn',
    'tt133.b02',
    'tt133.b02sn',
    'tt133.b03.direct',
    'tt133.b03.indirect',
    'tt133.b09dnn',
    'tt133.b09dnnklt',
    'tt133.b09dnsn',
    'tt133.f01',
    // the purchase journal
    'tt133.s03a3dnn',
    // the stock books: detail book, summary and stock card
    'tt133.s06dnn',
    'tt133.s07dnn',
    'tt133.s08dnn',
    // the books in a foreign currency
    'tt133.s13dnn',
    'tt133.s14dnn',
  ]);
  for (const seed of seeds) {
    expect(REPORT_TARGETS.some((target) => target.key === seed.targetKey)).toBe(
      true,
    );
    const offered = new Set(
      reportTags(seed.targetKey).map((info) =>
        normal(info.tag.replace(/^\{d\./u, '').replace(/\}$/u, '')),
      ),
    );
    const used = new Set(tagsIn(documentXml(seed.file)).map(normal));
    expect(used.size).toBeGreaterThan(5);
    for (const tag of used) {
      // `rows[i+1]` is the second line of a repeating row (Carbone's repeat marker), not a field.
      if (/^rows\[i\+1\]/u.test(tag)) continue;
      // The same for the lines made one for each account in a note (`d30[i+1]`).
      if (/^d\d+\[i\+1\]/u.test(tag)) continue;
      // The lines every print has (the company of the letterhead) come from the print frame, not from the report.
      if (tag.startsWith('company.')) continue;
      expect(offered.has(tag), `${seed.seedKey}: ${tag}`).toBe(true);
    }
  }
});

test('the two circulars keep their own Phiếu thu and Phiếu chi', () => {
  const payments = SEED_TEMPLATES.filter((seed) =>
    seed.seedKey.startsWith('paymentEntry.'),
  );
  expect(payments.map((seed) => seed.seedKey).sort()).toEqual([
    'paymentEntry.payment',
    'paymentEntry.payment.tt133',
    'paymentEntry.receipt',
    'paymentEntry.receipt.tt133',
  ]);
  for (const seed of payments) {
    expect(REGIME_SEEDS[seed.seedKey]).toBe(
      seed.seedKey.endsWith('.tt133') ? 'tt133' : 'tt99',
    );
    const text = documentXml(seed.file).replace(/<[^>]+>/gu, '');
    const circular = seed.seedKey.endsWith('.tt133')
      ? '133/2016/TT-BTC'
      : '99/2025/TT-BTC';
    expect(text).toContain(circular);
  }
});

test('F01-DNN prints the accounts of level 1 and the total is the sum of the rows printed', () => {
  const row = (
    number: string,
    openingDebit: number,
    openingCredit: number,
    debit: number,
    credit: number,
    closingDebit: number,
    closingCredit: number,
  ) => ({
    account: number,
    number,
    name: `Tài khoản ${number}`,
    parent: null,
    indent: 1,
    isGroup: true,
    rootType: null,
    openingDebit,
    openingCredit,
    debit,
    credit,
    closingDebit,
    closingCredit,
  });
  const data = trialData({
    fiscalYear: {
      id: 'y',
      name: '2026',
      start: '2026-01-01',
      end: '2026-12-31',
    },
    from: '2026-01-01',
    to: '2026-12-31',
    clamped: false,
    rows: [
      row('111', 100, 0, 50, 20, 130, 0),
      row('1111', 100, 0, 50, 20, 130, 0),
      row('214', 0, 10, 0, 5, 0, 15),
      row('331', 0, 90, 20, 50, 0, 120),
    ],
    total: {
      openingDebit: 90,
      openingCredit: 90,
      debit: 70,
      credit: 75,
      closingDebit: 115,
      closingCredit: 120,
    },
    unbalanced: { opening: false, period: true, closing: true },
  } as never) as {
    rows: { number: string }[];
    total: Record<string, string>;
    unbalanced: Record<string, boolean>;
  };
  expect(data.rows.map((item) => item.number)).toEqual(['111', '214', '331']);
  expect(data.total).toMatchObject({
    openingDebitText: '100',
    openingCreditText: '100',
    debitText: '70',
    creditText: '75',
    closingDebitText: '130',
    closingCreditText: '135',
  });
  expect(data.unbalanced).toEqual({
    opening: false,
    period: true,
    closing: true,
  });
});

test('B09 prints a part, a typed line and the figures of the lines made for each account', () => {
  const form = TT133_NOTE_FORMS.find((item) => item.key === 'b09dnsn')!;
  const part = form.rows.find((row) => row.type === 'part')!;
  const line = form.rows.find((row) => row.type === 'tableRow')!;
  const view = {
    note: {
      id: 'n',
      name: 'B09-DNSN 2026',
      fiscalYear: 'y',
      yearName: '2026',
      form: 'B09-DNSN',
      formKey: 'b09dnsn',
      formLine: '',
      issuedLine: '',
      state: 'draft',
      version: 1,
      finalizedAt: null,
      start: '2026-01-01',
      end: '2026-12-31',
    },
    tables: form.tables,
    rows: [
      {
        key: String(line.order),
        row: line,
        name: null,
        typedName: false,
        manualCells: [false, false],
        cells: [
          { value: 1_250_000, source: 'auto' },
          { value: 0, source: 'auto' },
        ],
      },
      {
        key: '30/3331',
        row: { ...line, order: 30 },
        name: 'Thuế GTGT',
        typedName: false,
        manualCells: [false],
        cells: [{ value: -5, source: 'auto' }],
      },
    ],
    texts: { [String(part.order)]: 'Công ty TNHH' },
    comparison: 'ledger',
    checks: [],
  } as unknown as Parameters<typeof noteData>[0];
  const data = noteData(view) as Record<string, any>;
  expect(data.period.yearText).toBe('2026');
  expect(data[`t${part.order}`]).toBe('Công ty TNHH');
  expect(data[`r${line.order}`].c0Text).toBe('1.250.000');
  expect(data[`r${line.order}`].c1Text).toBe('-');
  expect(data.d30).toEqual([{ name: 'Thuế GTGT', c0Text: '(5)' }]);
});
