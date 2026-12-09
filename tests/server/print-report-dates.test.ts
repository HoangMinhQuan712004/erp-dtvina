// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CarboneRenderer } from '../../server/print/renderer.js';
import { readableLabel, treeData, tt99Data, tt99ColumnTitles } from '../../server/print/report-data.js';
import { templatesDirectory } from '../../server/print/seeds.js';

// What a person reads on a print never holds a date the database's way (`2026-12-31`). `...Raw` tags exist for formulas
// and are not printed by a shipped template. `.agents/rules/print.md`, "Writing a template".
const ISO = /\d{4}-\d{2}-\d{2}/u;

function strings(value: unknown, at: string, out: { at: string; text: string }[] = []) {
  if (typeof value === 'string') out.push({ at, text: value });
  else if (Array.isArray(value)) value.forEach((item, i) => strings(item, `${at}[${i}]`, out));
  else if (value && typeof value === 'object')
    for (const [key, item] of Object.entries(value)) strings(item, `${at}.${key}`, out);
  return out;
}

const columns = (labels: [string, string], from: [string, string], to: [string, string]) =>
  labels.map((label, i) => ({
    key: i === 0 ? 'current' : 'compare',
    label,
    role: i === 0 ? 'main' : 'compare',
    from: from[i]!,
    to: to[i]!,
  }));

const statement = (cols: ReturnType<typeof columns>, rows: unknown[]) =>
  ({ columns: cols, rows, currency: 'VND' }) as unknown as Parameters<typeof tt99Data>[0];

const asAt = columns(['2026-12-31', '2025-12-31'], ['2026-01-01', '2025-01-01'], ['2026-12-31', '2025-12-31']);
const period = columns(
  ['2026-01-01~2026-12-31', '2025-01-01~2025-12-31'],
  ['2026-01-01', '2025-01-01'],
  ['2026-12-31', '2025-12-31'],
);
const rows = [
  { referenceCode: 'ms_100', values: { current: 1250000, compare: 980000 } },
  { referenceCode: 'ms_01', values: { current: 5, compare: null } },
];

describe('printed statements carry no database dates', () => {
  it('names the two columns of B01, B02 and B03 as the Thông tư form does', () => {
    expect(tt99ColumnTitles('b01')).toEqual({ cur: 'Số cuối năm', prev: 'Số đầu năm' });
    expect(tt99ColumnTitles('b02')).toEqual({ cur: 'Năm nay', prev: 'Năm trước' });
    expect(tt99ColumnTitles('b03')).toEqual({ cur: 'Năm nay', prev: 'Năm trước' });
    // A comparison with another period is not a title of the circular (2026-12-09): the second column is always the form's own.
    expect(tt99ColumnTitles('b01', 'previousPeriod').prev).toBe('Số đầu năm');
  });

  it('prints the form\'s second title even when the report has one column only', () => {
    const one = asAt.slice(0, 1);
    const data = tt99Data(statement(one, rows), 'indirect', 'b01') as { period: { curLabel: string; prevLabel: string } };
    expect(data.period.prevLabel).toBe('Số đầu năm');
    expect(data.period.curLabel).toBe('Số cuối năm');
  });

  it('gives no ISO date in the data of B01, B02, B03 or a tree report', () => {
    const datas = [
      tt99Data(statement(asAt, rows), 'indirect', 'b01'),
      tt99Data(statement(period, rows), 'indirect', 'b02'),
      tt99Data(statement(period, rows), 'direct', 'b03'),
      treeData(
        { ...statement(period, []), report: 'cashFlow' } as unknown as Parameters<typeof treeData>[0],
        (row) => String((row as { label?: string }).label ?? ''),
      ),
      treeData(
        { ...statement(asAt, []), report: 'balanceSheet' } as unknown as Parameters<typeof treeData>[0],
        () => '',
      ),
    ];
    for (const data of datas)
      for (const item of strings(data, 'd')) {
        if (item.at.endsWith('Raw')) continue;
        if (ISO.test(item.text)) throw new Error(`${item.at} holds a database date: ${item.text}`);
      }
    expect(readableLabel('2026-01-01~2026-12-31')).toBe('01/01/2026 - 31/12/2026');
    expect((datas[3] as { cols: Record<string, string> }).cols.c1).toBe('01/01/2026 - 31/12/2026');
  });

  it('writes a tree report in the language of the print: the period sentence and the column names the browser sent', () => {
    const cash = { ...statement(period, []), report: 'cashFlow' } as unknown as Parameters<typeof treeData>[0];
    const english = treeData(cash, () => '', {
      language: 'en-US',
      columnLabels: { current: 'Year 2026', compare: 'Year 2025' },
    }) as { cols: Record<string, string>; period: { text: string; curLabel: string } };
    expect(english.cols).toEqual({ c1: 'Year 2026', c2: 'Year 2025' });
    expect(english.period.text).toBe('From 01/01/2026 to 31/12/2026');
    expect(english.period.curLabel).toBe('Year 2026');
    const balance = { ...statement(asAt, []), report: 'balanceSheet' } as unknown as Parameters<typeof treeData>[0];
    expect((treeData(balance, () => '', { language: 'en-US' }) as { period: { text: string } }).period.text).toBe(
      'As at 31/12/2026',
    );
    expect((treeData(balance, () => '', { language: 'vi-VN' }) as { period: { text: string } }).period.text).toBe(
      'Tại ngày 31/12/2026',
    );
    expect((treeData(balance, () => '') as { period: { text: string } }).period.text).toBe('Tại ngày 31/12/2026');
  });

  describe('the shipped statements', () => {
    let root = '';
    beforeAll(async () => {
      root = await mkdtemp(path.join(tmpdir(), 'erp2-print-dates-'));
    });
    afterAll(async () => {
      await rm(root, { recursive: true, force: true });
    });

    const cases = [
      ['b01-dn.docx', asAt, 'b01', ['Số cuối năm', 'Số đầu năm']],
      ['b02-dn.docx', period, 'b02', ['Năm nay', 'Năm trước']],
      ['b03-dn-gian-tiep.docx', period, 'b03', ['Năm nay', 'Năm trước']],
    ] as const;
    it.each(cases)('prints %s with its form titles and no ISO date', async (file, cols, report, titles) => {
      const renderer = new CarboneRenderer({ tempRoot: root });
      const out = await renderer.render({
        format: 'docx',
        template: await readFile(path.join(templatesDirectory(), file)),
        output: 'document',
        data: tt99Data(statement(cols, rows), 'indirect', report),
      });
      const xml = await (await JSZip.loadAsync(out.bytes)).file('word/document.xml')!.async('string');
      const text = xml.replace(/<[^>]+>/gu, ' ');
      expect(text).not.toMatch(ISO);
      for (const title of titles) expect(text).toContain(title);
      expect(text).not.toContain('{d.');
    });
  });
});
