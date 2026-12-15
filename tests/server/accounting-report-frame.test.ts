// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  buildPrintWorkbook,
  figureFormat,
  writeXlsx,
} from '../../server/accounting/reports/output/writers.js';
import {
  defaultOptions,
  type FrameWords,
  type OutRow,
  type OutSource,
} from '../../server/accounting/reports/output/model.js';
import {
  formOf,
  formSpecOf,
} from '../../server/accounting/reports/output/sources-financial.js';
import { FORM_SPECS } from '../../server/accounting/reports/output/form-specs.js';

// The frame of every Excel and PDF report (`.agents/rules/import-export.md`, "Mẫu xuất báo cáo"): company and form number on top, the
// title, a bordered table with its header (and the row of column numbers of a form), the signatures. The files are read back with ExcelJS.

const WORDS: FrameWords = {
  taxId: 'Mã số thuế',
  unit: 'Đơn vị tính',
  madeOn: 'Lập, ngày ... tháng ... năm ...',
  preparer: 'Người lập biểu',
  accountant: 'Kế toán trưởng',
  director: 'Giám đốc',
  sign: '(Ký, họ tên)',
  signStamp: '(Ký, họ tên, đóng dấu)',
};
const COMPANY = {
  name: 'CÔNG TY TNHH PHẦN MỀM SUPERB AI',
  address: 'Số 152B ngõ 207 Xuân Đỉnh, Hà Nội',
  taxId: '0109876543',
  currency: 'VND',
};

type Line = [
  string,
  string,
  number | null,
  number | null,
  OutRow['kind'],
  number,
];
const FORM_LINES: Line[] = [
  ['TÀI SẢN', '', null, null, 'group', 0],
  [
    'I. Tiền và các khoản tương đương tiền',
    '110',
    1042017924,
    100000000,
    'group',
    0,
  ],
  ['II. Đầu tư tài chính', '120', 0, null, 'group', 0],
  ['2. Trả trước cho người bán', '132', 940001, 0, 'row', 1],
  ['- Giá trị hao mòn lũy kế (*)', '152', -3158422, 0, 'row', 1],
  ['Tỷ giá', '153', 25000.1234, null, 'row', 1],
  ['TỔNG CỘNG TÀI SẢN', '200', 2264873221, 100000000, 'total', 0],
];

const formSource = (extra: Partial<OutSource> = {}): OutSource => {
  const spec = formSpecOf('tt133b01a')!;
  return {
    title: 'Báo cáo tình hình tài chính',
    tree: true,
    numberRow: true,
    company: COMPANY,
    words: WORDS,
    form: formOf(spec, { from: '2026-01-01', to: '2026-12-31' }),
    columns: [
      { key: 'name', label: 'CHỈ TIÊU', type: 'text', width: 52, tree: true },
      {
        key: 'indicator',
        label: 'Mã số',
        type: 'text',
        width: 9,
        align: 'center',
      },
      {
        key: 'note',
        label: 'Thuyết minh',
        type: 'text',
        width: 12,
        align: 'center',
      },
      { key: 'cur', label: 'Số cuối năm', type: 'money' },
      { key: 'prev', label: 'Số đầu năm', type: 'money' },
    ],
    async *rows() {
      for (const [name, indicator, cur, prev, kind, indent] of FORM_LINES)
        yield { cells: { name, indicator, cur, prev }, kind, indent };
    },
    ...extra,
  };
};

const bookSource = (
  rows: number,
  extra: Partial<OutSource> = {},
): OutSource => ({
  title: 'Sổ cái',
  tree: false,
  period: '01/01/2026 - 31/12/2026',
  company: COMPANY,
  words: WORDS,
  columns: [
    { key: 'date', label: 'Ngày', type: 'date' },
    { key: 'voucher', label: 'Chứng từ', type: 'text', width: 24 },
    { key: 'debit', label: 'Nợ', type: 'money' },
    { key: 'credit', label: 'Có', type: 'money' },
    { key: 'qty', label: 'Số lượng', type: 'number' },
    { key: 'rate', label: 'Tỷ lệ', type: 'percent' },
  ],
  async *rows() {
    for (let at = 0; at < rows; at += 1)
      yield {
        cells: {
          date: '2026-03-01',
          voucher: `PT-${at}`,
          debit: at % 3 === 0 ? 0 : 1000 * at,
          credit: at % 2 === 0 ? 1234.5 : null,
          qty: 3,
          rate: 12.5,
        },
        kind: at === rows - 1 ? 'total' : 'row',
      };
  },
  ...extra,
});

let directory = '';
beforeAll(async () => {
  directory = await mkdtemp(path.join(tmpdir(), 'erp2-frame-'));
});
afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

/** A streaming file (the export's own path), read back. */
async function streamed(
  source: OutSource,
  options = defaultOptions('xlsx'),
): Promise<{ sheet: ExcelJS.Worksheet; rows: number }> {
  const file = path.join(
    directory,
    `${Math.random().toString(36).slice(2)}.xlsx`,
  );
  const writer = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename: file,
    useStyles: true,
    useSharedStrings: false,
  });
  const rows = await writeXlsx(writer, source, options, async () => undefined);
  await writer.commit();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(file);
  return { sheet: workbook.worksheets[0]!, rows };
}

const textOf = (row: ExcelJS.Row): string[] =>
  (row.values as unknown[])
    .slice(1)
    .map((value) => (value == null ? '' : String(value)));

const allText = (sheet: ExcelJS.Worksheet): string[] => {
  const out: string[] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => out.push(...textOf(row)));
  return out;
};

/** The sheet row that holds a text in its first cell. */
const rowOf = (sheet: ExcelJS.Worksheet, text: string): ExcelJS.Row => {
  let found: ExcelJS.Row | undefined;
  sheet.eachRow((row) => {
    if (!found && String(row.getCell(1).value ?? '') === text) found = row;
  });
  if (!found) throw new Error(`No row starts with "${text}".`);
  return found;
};

describe('a form of a Thông tư', () => {
  it('draws the paper form: company, Mẫu số, title, period, unit, numbered header, signatures, notes', async () => {
    const { sheet, rows } = await streamed(formSource());
    expect(rows).toBe(FORM_LINES.length);

    expect(sheet.getCell('A1').value).toBe(COMPANY.name);
    expect(sheet.getCell('A1').font?.bold).toBe(true);
    expect(sheet.getCell('A2').value).toBe(COMPANY.address);
    expect(sheet.getCell('A3').value).toBe(`Mã số thuế: ${COMPANY.taxId}`);
    // "Mẫu số" bold at the right, its issuing line in italics under it, merged across the right columns.
    expect(sheet.getCell('D1').value).toBe('Mẫu số: B01a - DNN');
    expect(sheet.getCell('D1').font?.bold).toBe(true);
    expect(sheet.getCell('D2').value).toBe(
      '(Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính)',
    );
    expect(sheet.getCell('D2').font?.italic).toBe(true);

    const title = rowOf(sheet, 'BÁO CÁO TÌNH HÌNH TÀI CHÍNH');
    expect(title.getCell(1).font).toMatchObject({
      bold: true,
      size: 16,
      name: 'Times New Roman',
    });
    expect(title.getCell(1).alignment?.horizontal).toBe('center');
    const period = rowOf(sheet, 'Tại ngày 31 tháng 12 năm 2026');
    expect(period.getCell(1).font?.italic).toBe(true);
    expect(allText(sheet)).toContain(
      '(Áp dụng cho doanh nghiệp đáp ứng giả định hoạt động liên tục)',
    );
    expect(allText(sheet)).toContain('Đơn vị tính: VND');

    // The columns are in the order of the circular and the numbers 1..5 stand under them.
    const header = rowOf(sheet, 'CHỈ TIÊU');
    expect(textOf(header)).toEqual([
      'CHỈ TIÊU',
      'Mã số',
      'Thuyết minh',
      'Số cuối năm',
      'Số đầu năm',
    ]);
    expect(header.getCell(1).font?.bold).toBe(true);
    expect(header.getCell(1).alignment?.horizontal).toBe('center');
    const numbers = sheet.getRow(header.number + 1);
    expect(textOf(numbers)).toEqual(['1', '2', '3', '4', '5']);
    // The panes freeze under the numbered header.
    expect(sheet.views[0]).toMatchObject({
      state: 'frozen',
      ySplit: numbers.number,
    });

    // Every cell of the table has a thin border; the figures are numbers, a zero is blank, a negative is red in brackets.
    const heading = sheet.getRow(numbers.number + 1);
    for (let at = 1; at <= 5; at += 1)
      expect(heading.getCell(at).border).toMatchObject({
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      });
    const cash = rowOf(sheet, 'I. Tiền và các khoản tương đương tiền');
    expect(cash.getCell(2).value).toBe('110');
    expect(cash.getCell(4).value).toBe(1042017924);
    expect(cash.getCell(4).numFmt).toBe('#,##0;[Red](#,##0);');
    expect(cash.getCell(1).font?.bold).toBe(true);
    expect(cash.getCell(2).alignment?.horizontal).toBe('center');
    const zero = rowOf(sheet, 'II. Đầu tư tài chính');
    expect(zero.getCell(4).value).toBe(0);
    expect(zero.getCell(4).numFmt).toBe('#,##0;[Red](#,##0);');
    const negative = rowOf(sheet, '- Giá trị hao mòn lũy kế (*)');
    expect(negative.getCell(4).value).toBe(-3158422);
    expect(negative.getCell(4).numFmt).toContain('[Red](#,##0)');
    expect(negative.getCell(1).alignment?.indent).toBe(1);
    // A real fraction keeps its own decimals; no format ends in a bare dot.
    const rate = rowOf(sheet, 'Tỷ giá');
    expect(rate.getCell(4).numFmt).toBe('#,##0.0000;[Red](#,##0.0000);');
    sheet.eachRow((row) =>
      row.eachCell((cell) => expect(cell.numFmt ?? '').not.toMatch(/\.#+/u)),
    );

    // The signatures under the table, and the notes of the form.
    const text = allText(sheet);
    expect(text).toEqual(
      expect.arrayContaining([
        'Lập, ngày... tháng... năm...',
        'NGƯỜI LẬP BIỂU',
        'KẾ TOÁN TRƯỞNG',
        'NGƯỜI ĐẠI DIỆN THEO PHÁP LUẬT',
        '(Ký, họ tên)',
        '(Ký, họ tên, đóng dấu)',
        'Ghi chú:',
      ]),
    );
    expect(text.join('\n')).not.toMatch(/undefined|null|NaN/u);
    // A4, one page wide, the header rows on every page.
    expect(sheet.pageSetup).toMatchObject({
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      orientation: 'portrait',
    });
    expect(sheet.pageSetup.printTitlesRow).toBe(
      `${header.number}:${numbers.number}`,
    );
    expect(sheet.headerFooter.oddFooter).toBe('&R&P/&N');
  });

  it('knows the words of every form of the circulars the export offers', () => {
    for (const key of [
      'tt99b01',
      'tt99b02',
      'tt99b03:indirect',
      'tt99b03:direct',
      'tt99b01klt',
      'tt99b01a',
      'tt99b02a',
      'tt99b03a:indirect',
      'tt99b01b',
      'tt133b01a',
      'tt133b01b',
      'tt133b01klt',
      'tt133b01sn',
      'tt133b02',
      'tt133b02sn',
      'tt133b03:direct',
      'tt133b09dnn',
      'tt99b09dn',
    ]) {
      const spec = FORM_SPECS[key];
      expect(spec).toBeDefined();
      expect(spec!.code).toMatch(/^[BF] ?\d{2}/u);
      expect(spec!.signers).toHaveLength(3);
    }
    // The method picks the form of the cash flow statement.
    expect(formSpecOf('tt133b03', 'direct')?.lines).toContain(
      '(Theo phương pháp trực tiếp)',
    );
    expect(formSpecOf('tt99b01')?.period).toBe('asAt');
    expect(formSpecOf('trialBalance')).toBeUndefined();
  });

  it('names the locale in a Vietnamese PDF so the separators are "." and ","; Excel keeps the plain format', async () => {
    const sheetOf = async (
      format: 'pdf' | 'xlsx',
      locale: string,
    ): Promise<ExcelJS.Worksheet> => {
      const built = await buildPrintWorkbook(
        formSource(),
        { ...defaultOptions(format), orientation: 'portrait', locale },
        { company: '', printedAt: '15/12/2026 10:00' },
        1000,
      );
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(
        Buffer.from(built.bytes) as unknown as ExcelJS.Buffer,
      );
      return workbook.worksheets[0]!;
    };
    const cashOf = (sheet: ExcelJS.Worksheet) =>
      rowOf(sheet, 'I. Tiền và các khoản tương đương tiền').getCell(4);
    expect(cashOf(await sheetOf('pdf', 'vi-VN')).numFmt).toBe(
      '[$-42A]#,##0;[Red](#,##0);',
    );
    expect(cashOf(await sheetOf('pdf', 'en-US')).numFmt).toBe(
      '#,##0;[Red](#,##0);',
    );
    // The Excel file is never tied to a language: the person's own Excel shows the separators.
    expect(cashOf(await sheetOf('xlsx', 'vi-VN')).numFmt).toBe(
      '#,##0;[Red](#,##0);',
    );
  });

  it('sets the main headings of a form one size above its detail lines', async () => {
    const built = await buildPrintWorkbook(
      formSource(),
      { ...defaultOptions('pdf'), orientation: 'portrait' },
      { company: '', printedAt: '15/12/2026 10:00' },
      1000,
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      Buffer.from(built.bytes) as unknown as ExcelJS.Buffer,
    );
    const sheet = workbook.worksheets[0]!;
    const big = rowOf(sheet, 'I. Tiền và các khoản tương đương tiền').getCell(
      1,
    );
    const small = rowOf(sheet, '2. Trả trước cho người bán').getCell(1);
    expect(big.font?.size).toBe(12);
    expect(small.font?.size).toBe(11);
  });

  it('writes the same frame into the print workbook that LibreOffice turns into the PDF', async () => {
    const built = await buildPrintWorkbook(
      formSource(),
      { ...defaultOptions('pdf'), orientation: 'portrait' },
      { company: '', printedAt: '15/12/2026 10:00' },
      1000,
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      Buffer.from(built.bytes) as unknown as ExcelJS.Buffer,
    );
    const sheet = workbook.worksheets[0]!;
    expect(built.rows).toBe(FORM_LINES.length);
    expect(sheet.getCell('A1').value).toBe(COMPANY.name);
    expect(sheet.getCell('D1').value).toBe('Mẫu số: B01a - DNN');
    const header = rowOf(sheet, 'CHỈ TIÊU');
    expect(textOf(sheet.getRow(header.number + 1))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ]);
    expect(sheet.pageSetup.fitToPage).toBe(true);
    expect(sheet.headerFooter.oddFooter).toContain('&R&P/&N');
  });
});

describe('a book or an analysis report', () => {
  it('has the common frame: company, title, period, applied filters on one line, grey header, totals bold, signatures', async () => {
    const { sheet, rows } = await streamed(bookSource(50), {
      ...defaultOptions('xlsx'),
      includeFilters: true,
      appliedFilters: [
        { label: 'Tài khoản', value: '131' },
        { label: 'Đối tượng', value: 'Khách A' },
        { label: 'Trống', value: '' },
      ],
    });
    expect(rows).toBe(50);
    expect(sheet.getCell('A1').value).toBe(COMPANY.name);
    expect(sheet.getCell('A3').value).toBe(`Mã số thuế: ${COMPANY.taxId}`);
    const title = rowOf(sheet, 'SỔ CÁI');
    expect(title.getCell(1).font?.size).toBe(16);
    expect(
      rowOf(sheet, '01/01/2026 - 31/12/2026').getCell(1).font?.italic,
    ).toBe(true);
    // One small italic line holds the filters that have a value.
    const filters = rowOf(sheet, 'Tài khoản: 131; Đối tượng: Khách A');
    expect(filters.getCell(1).font?.italic).toBe(true);
    expect(allText(sheet).join('\n')).not.toContain('Trống');
    // Money columns bring the unit line.
    expect(allText(sheet)).toContain('Đơn vị tính: VND');

    const header = rowOf(sheet, 'Ngày');
    expect(textOf(header)).toEqual([
      'Ngày',
      'Chứng từ',
      'Nợ',
      'Có',
      'Số lượng',
      'Tỷ lệ',
    ]);
    expect(header.getCell(1).fill).toMatchObject({
      type: 'pattern',
      fgColor: { argb: 'FFF2F2F2' },
    });
    expect(sheet.views[0]).toMatchObject({
      state: 'frozen',
      ySplit: header.number,
    });

    const first = sheet.getRow(header.number + 1);
    expect(first.getCell(1).value).toBeInstanceOf(Date);
    expect(first.getCell(1).numFmt).toBe('dd/mm/yyyy');
    expect(first.getCell(4).value).toBe(1234.5);
    expect(first.getCell(4).numFmt).toBe('#,##0.00;[Red](#,##0.00);');
    expect(first.getCell(5).numFmt).toBe('#,##0;[Red](#,##0);');
    expect(first.getCell(3).value).toBe(0);
    const last = sheet.getRow(header.number + 50);
    expect(last.getCell(2).font?.bold).toBe(true);
    for (let at = 1; at <= 6; at += 1)
      expect(last.getCell(at).border?.bottom?.style).toBe('thin');

    // The generic signatures, in the person's words.
    const text = allText(sheet);
    expect(text).toEqual(
      expect.arrayContaining(['Người lập biểu', 'Kế toán trưởng', 'Giám đốc']),
    );
    // Six columns, one page wide, still portrait; seven would go landscape.
    expect(sheet.pageSetup.orientation).toBe('portrait');
    expect(sheet.pageSetup.printTitlesRow).toBe(
      `${header.number}:${header.number}`,
    );
  });

  it('leaves out a company line the Company page has not filled, and the whole block when there is no company', async () => {
    const partial = await streamed(
      bookSource(3, {
        company: { name: 'Công ty A', address: '', taxId: '', currency: 'VND' },
      }),
    );
    expect(partial.sheet.getCell('A1').value).toBe('Công ty A');
    expect(String(partial.sheet.getCell('A2').value ?? '')).not.toContain(
      'Mã số thuế',
    );
    expect(allText(partial.sheet).join('\n')).not.toMatch(
      /undefined|null|Mã số thuế/u,
    );

    const none = await streamed(bookSource(3, { company: undefined }));
    expect(none.sheet.getCell('A1').value).toBe('SỔ CÁI');
  });

  it('takes the orientation of its width and, for a PDF, the one the person chose', async () => {
    const wide: OutSource = bookSource(2, {
      columns: Array.from({ length: 8 }, (_, at) => ({
        key: `c${at}`,
        label: `Cột ${at}`,
        type: 'text' as const,
      })),
    });
    expect((await streamed(wide)).sheet.pageSetup.orientation).toBe(
      'landscape',
    );
    const built = await buildPrintWorkbook(
      wide,
      { ...defaultOptions('pdf'), orientation: 'portrait' },
      { company: '', printedAt: '' },
      100,
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(
      Buffer.from(built.bytes) as unknown as ExcelJS.Buffer,
    );
    expect(workbook.worksheets[0]!.pageSetup.orientation).toBe('portrait');
  });

  it('streams a long ledger: every line written, the signatures after the last one', async () => {
    const { sheet, rows } = await streamed(bookSource(6000));
    expect(rows).toBe(6000);
    const header = rowOf(sheet, 'Ngày');
    expect(sheet.getRow(header.number + 6000).getCell(2).value).toBe('PT-5999');
    expect(allText(sheet)).toContain('Giám đốc');
    expect(sheet.rowCount).toBeGreaterThan(header.number + 6000);
  });

  it('groups two columns under one heading (the interim forms)', async () => {
    const { sheet } = await streamed(
      bookSource(2, {
        columns: [
          { key: 'name', label: 'CHỈ TIÊU', type: 'text' },
          { key: 'a', label: 'Năm nay', type: 'money', group: 'Quý II' },
          { key: 'b', label: 'Năm trước', type: 'money', group: 'Quý II' },
        ],
      }),
    );
    const upper = rowOf(sheet, 'CHỈ TIÊU');
    expect(upper.getCell(2).value).toBe('Quý II');
    expect(upper.getCell(3).value).toBe('Quý II');
    expect(sheet.getRow(upper.number + 1).getCell(2).value).toBe('Năm nay');
    expect(sheet.getRow(upper.number + 1).getCell(3).value).toBe('Năm trước');
    expect(sheet.views[0]).toMatchObject({ ySplit: upper.number + 1 });
  });
});

describe('the number formats', () => {
  it('has no decimals for a whole figure and its own for a fraction', () => {
    expect(figureFormat(0)).toBe('#,##0;[Red](#,##0);');
    expect(figureFormat(-5)).toBe('#,##0;[Red](#,##0);');
    expect(figureFormat(1234.5)).toBe('#,##0.00;[Red](#,##0.00);');
    expect(figureFormat(0.125)).toBe('#,##0.000;[Red](#,##0.000);');
    expect(figureFormat(25000.123456789)).toBe(
      '#,##0.000000;[Red](#,##0.000000);',
    );
  });
});
