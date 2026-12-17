import ExcelJS from 'exceljs';

import type { AccountingFramework } from '../framework.js';
import type { FxBalance, FxBook, FxBookKind } from './fx-books.js';
import { BORDER, FONT } from './output/frame.js';
import type {
  OutColumn,
  OutCompany,
  OutRow,
  OutSource,
} from './output/model.js';
import { linesIn, rowHeightFor } from './output/text-width.js';
import { PrintTooLarge, figureFormat } from './output/writers.js';

/**
 * The printed form of the books in a foreign currency, word for word and column for column (the comparison table is in
 * docs/design/ngoai-te-dac-ta.md 4.3). These forms have three header rows and two-level column groups, which the common
 * report frame (output/frame.ts) does not draw.
 */
export interface FxForm {
  readonly code: string;
  readonly issued: string;
  readonly title: string;
  readonly usedFor: string;
  /** Column 2, "Thời hạn được chiết khấu": only on the book of 131 and 331. */
  readonly discount: boolean;
  readonly preparer: string;
  readonly notes: readonly string[];
}

const TT99 =
  '(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)';
const TT133 =
  '(Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính)';
const PARTY_TITLE =
  'SỔ CHI TIẾT THANH TOÁN VỚI NGƯỜI MUA (NGƯỜI BÁN) BẰNG NGOẠI TỆ';
const PAYMENT_TITLE = 'SỔ THEO DÕI THANH TOÁN BẰNG NGOẠI TỆ';
const TT133_NOTE =
  'Ghi chú: Đối với trường hợp thuê dịch vụ làm kế toán, làm kế toán trưởng thì phải ghi rõ số Giấy chứng nhận đăng ký hành nghề dịch vụ kế toán, tên đơn vị cung cấp dịch vụ kế toán.';

export const FX_FORMS: Readonly<
  Record<AccountingFramework, Record<FxBookKind, FxForm>>
> = {
  tt99: {
    party: {
      code: 'S32-DN',
      issued: TT99,
      title: PARTY_TITLE,
      usedFor: '(Dùng cho TK: 131, 331)',
      discount: true,
      preparer: 'Người ghi sổ',
      notes: [],
    },
    payment: {
      code: 'S33-DN',
      issued: TT99,
      title: PAYMENT_TITLE,
      usedFor: '(Dùng cho các TK 136, 138, 141, 244, 334, 336, 338, 344)',
      discount: false,
      preparer: 'Người ghi sổ',
      notes: [],
    },
  },
  tt133: {
    party: {
      code: 'S13-DNN',
      issued: TT133,
      title: PARTY_TITLE,
      usedFor: '(Dùng cho TK: 131, 331)',
      discount: true,
      preparer: 'Người lập biểu',
      notes: [TT133_NOTE],
    },
    payment: {
      code: 'S14-DNN',
      issued: TT133,
      title: PAYMENT_TITLE,
      usedFor: '(Dùng cho các TK 136, 138, 141, 334, 336, 338)',
      discount: false,
      preparer: 'Người lập biểu',
      notes: [TT133_NOTE],
    },
  },
};

type Value = string | number | null;

/** The figures of a balance on the Nợ and Có sides: foreign, then the company's currency; zero is left blank. */
export const sidesOf = (
  balance: FxBalance,
): [number | null, number | null, number | null, number | null] => [
  balance.fx > 0 ? balance.fx : null,
  balance.base > 0 ? balance.base : null,
  balance.fx < 0 ? -balance.fx : null,
  balance.base < 0 ? -balance.base : null,
];

const dayOf = (iso: string | null): string =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';

/** The rows of one book, one value for each column of its form ("x" where the form prints one). */
export function fxRows(
  book: FxBook,
  discount: boolean,
): { readonly values: readonly Value[]; readonly bold: boolean }[] {
  const figures = (values: readonly (number | null)[]): (number | null)[] =>
    values.map((value) => value || null);
  const lead = (label: string): Value[] => [null, null, null, label];
  const blank = (count: number): null[] =>
    Array.from({ length: count }, () => null);
  // After column D: E, 1, (2), the four movements, the four balances.
  const heading = discount ? 3 : 2;
  return [
    {
      values: [
        ...lead('- Số dư đầu kỳ'),
        ...blank(heading + 4),
        ...sidesOf(book.opening),
      ],
      bold: false,
    },
    {
      values: [...lead('- Số phát sinh'), ...blank(heading + 8)],
      bold: false,
    },
    ...book.lines.map((line) => ({
      values: [
        dayOf(line.postingDate),
        line.voucherNumber,
        dayOf(line.voucherDate),
        line.remarks,
        line.counter,
        line.rate,
        ...(discount ? [dayOf(line.discountDate)] : []),
        ...figures([line.debitFx, line.debit, line.creditFx, line.credit]),
        ...sidesOf(line.balance),
      ],
      bold: false,
    })),
    {
      values: [
        ...lead('- Cộng số phát sinh'),
        ...Array.from({ length: heading }, () => 'x'),
        ...figures([
          book.total.debitFx,
          book.total.debit,
          book.total.creditFx,
          book.total.credit,
        ]),
        'x',
        'x',
        'x',
        'x',
      ],
      bold: true,
    },
    {
      values: [
        ...lead('- Số dư cuối kỳ'),
        ...Array.from({ length: heading + 4 }, () => 'x'),
        ...sidesOf(book.closing),
      ],
      bold: true,
    },
  ];
}

/** Excel widths of the columns, A to the last figure. */
const widthsOf = (discount: boolean): number[] => [
  11,
  13,
  11,
  30,
  9,
  10,
  ...(discount ? [11] : []),
  ...Array.from({ length: 4 }, () => [11, 14]).flat(),
];

const sheetName = (book: FxBook | undefined, used: Set<string>): string => {
  const base = (
    book
      ? `${book.accountNumber} ${book.currency} ${book.partyName ?? ''}`
      : 'Sổ ngoại tệ'
  )
    .replace(/[*?:/\\[\]]/gu, ' ')
    .trim()
    .slice(0, 28);
  let name = base;
  for (let at = 2; used.has(name.toLowerCase()); at += 1)
    name = `${base} ${at}`;
  used.add(name.toLowerCase());
  return name;
};

interface Cell {
  readonly from: number;
  readonly to: number;
  readonly value: Value;
  readonly down?: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly size?: number;
  readonly align?: 'left' | 'center' | 'right';
  readonly border?: boolean;
}

function draw(
  sheet: ExcelJS.Worksheet,
  widths: readonly number[],
  row: number,
  cells: readonly Cell[],
  height?: number,
): void {
  let lines = 1;
  for (const cell of cells) {
    const target = sheet.getCell(row, cell.from);
    target.value = cell.value;
    target.font = {
      name: FONT,
      size: cell.size ?? 11,
      bold: cell.bold ?? false,
      italic: cell.italic ?? false,
    };
    target.alignment = {
      horizontal:
        cell.align ?? (typeof cell.value === 'number' ? 'right' : 'left'),
      vertical: 'middle',
      wrapText: true,
    };
    if (typeof cell.value === 'number')
      target.numFmt = figureFormat(cell.value);
    if (cell.border)
      for (let r = row; r <= row + (cell.down ?? 0); r += 1)
        for (let c = cell.from; c <= cell.to; c += 1)
          sheet.getCell(r, c).border = BORDER;
    if (cell.to > cell.from || cell.down)
      sheet.mergeCells(row, cell.from, row + (cell.down ?? 0), cell.to);
    if (typeof cell.value === 'string' && !cell.down) {
      const room = widths
        .slice(cell.from - 1, cell.to)
        .reduce((total, width) => total + width, 0);
      lines = Math.max(
        lines,
        linesIn(cell.value, room, cell.size ?? 11, cell.bold ? 'b' : 'r'),
      );
    }
  }
  sheet.getRow(row).height = height ?? (lines > 1 ? rowHeightFor(lines) : 16);
}

function drawBook(
  sheet: ExcelJS.Worksheet,
  form: FxForm,
  company: OutCompany,
  book: FxBook | undefined,
): void {
  const widths = widthsOf(form.discount);
  const last = widths.length;
  widths.forEach((width, at) => {
    sheet.getColumn(at + 1).width = width;
  });
  const whole = (value: string, extra: Partial<Cell> = {}): Cell => ({
    from: 1,
    to: last,
    value,
    align: 'center',
    ...extra,
  });
  let row = 1;
  const right = last - 5;
  draw(sheet, widths, row, [
    { from: 1, to: 4, value: `Đơn vị: ${company.name || '……………………'}` },
    {
      from: right,
      to: last,
      value: `Mẫu số ${form.code}`,
      bold: true,
      align: 'center',
    },
  ]);
  row += 1;
  draw(
    sheet,
    widths,
    row,
    [
      { from: 1, to: 4, value: `Địa chỉ: ${company.address || '……………………'}` },
      {
        from: right,
        to: last,
        value: form.issued,
        italic: true,
        size: 10,
        align: 'center',
      },
    ],
    32,
  );
  row += 2;
  draw(sheet, widths, row, [whole(form.title, { bold: true, size: 14 })], 22);
  row += 1;
  draw(sheet, widths, row, [whole(form.usedFor, { italic: true })]);
  row += 1;
  draw(sheet, widths, row, [
    whole(
      `Tài khoản: ${book ? `${book.accountNumber} - ${book.accountName}` : '……………………'}`,
    ),
  ]);
  row += 1;
  draw(sheet, widths, row, [
    whole(`Đối tượng: ${book?.partyName ?? '……………………'}`),
  ]);
  row += 1;
  draw(sheet, widths, row, [
    whole(`Loại ngoại tệ: ${book?.currency ?? '……………………'}`),
  ]);
  row += 2;

  // The three header rows, then the row of letters and numbers.
  const head = (from: number, to: number, value: string, down = 0): Cell => ({
    from,
    to,
    value,
    down,
    bold: true,
    align: 'center',
    border: true,
  });
  const top = row;
  const rate = 6;
  const moved = form.discount ? 8 : 7;
  const balance = moved + 4;
  draw(
    sheet,
    widths,
    top,
    [
      head(1, 1, 'Ngày, tháng ghi sổ', 2),
      head(2, 3, 'Chứng từ', 1),
      head(4, 4, 'Diễn giải', 2),
      head(5, 5, 'TK đối ứng', 2),
      head(rate, rate, 'Tỷ giá hối đoái', 2),
      ...(form.discount
        ? [head(rate + 1, rate + 1, 'Thời hạn được chiết khấu', 2)]
        : []),
      head(moved, moved + 3, 'Số phát sinh'),
      head(balance, balance + 3, 'Số dư'),
    ],
    18,
  );
  draw(
    sheet,
    widths,
    top + 1,
    [
      head(moved, moved + 1, 'Nợ'),
      head(moved + 2, moved + 3, 'Có'),
      head(balance, balance + 1, 'Nợ'),
      head(balance + 2, balance + 3, 'Có'),
    ],
    18,
  );
  draw(
    sheet,
    widths,
    top + 2,
    [
      head(2, 2, 'Số hiệu'),
      head(3, 3, 'Ngày, tháng'),
      ...[moved, moved + 2, balance, balance + 2].flatMap((at) => [
        head(at, at, 'Ngoại tệ'),
        head(at + 1, at + 1, 'Quy ra VNĐ'),
      ]),
    ],
    32,
  );
  const numbers = [
    'A',
    'B',
    'C',
    'D',
    'E',
    ...Array.from({ length: last - 5 }, (_, at) => String(at + 1)),
  ];
  draw(
    sheet,
    widths,
    top + 3,
    numbers.map((label, at) => ({
      from: at + 1,
      to: at + 1,
      value: label,
      italic: true,
      align: 'center',
      border: true,
    })),
  );
  row = top + 4;
  for (const line of book ? fxRows(book, form.discount) : []) {
    draw(
      sheet,
      widths,
      row,
      line.values.map((value, at) => ({
        from: at + 1,
        to: at + 1,
        value,
        bold: line.bold,
        border: true,
        ...(value === 'x' || at === 0 || at === 2
          ? { align: 'center' as const }
          : {}),
      })),
    );
    row += 1;
  }

  row += 1;
  draw(sheet, widths, row, [
    whole('- Sổ này có ... trang, đánh số từ trang 01 đến trang ...', {
      align: 'left',
    }),
  ]);
  row += 1;
  draw(sheet, widths, row, [whole('- Ngày mở sổ: ...', { align: 'left' })]);
  row += 1;
  const third = Math.floor(last / 3);
  const groups: [number, number][] = [
    [1, third],
    [third + 1, last - third],
    [last - third + 1, last],
  ];
  draw(sheet, widths, row, [
    {
      from: groups[2][0],
      to: last,
      value: 'Ngày..... tháng.... năm .......',
      italic: true,
      align: 'center',
    },
  ]);
  row += 1;
  draw(
    sheet,
    widths,
    row,
    [form.preparer, 'Kế toán trưởng', 'Người đại diện theo pháp luật'].map(
      (value, at) => ({
        from: groups[at][0],
        to: groups[at][1],
        value,
        bold: true,
        align: 'center',
      }),
    ),
  );
  row += 1;
  draw(
    sheet,
    widths,
    row,
    ['(Ký, họ tên)', '(Ký, họ tên)', '(Ký, họ tên, đóng dấu)'].map(
      (value, at) => ({
        from: groups[at][0],
        to: groups[at][1],
        value,
        italic: true,
        align: 'center',
      }),
    ),
  );
  row += 5;
  for (const note of form.notes) {
    draw(sheet, widths, row, [
      whole(note, { italic: true, align: 'left', size: 10 }),
    ]);
    row += 1;
  }

  sheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printTitlesRow: `${top}:${top + 3}`,
    margins: {
      left: 0.4,
      right: 0.3,
      top: 0.5,
      bottom: 0.6,
      header: 0.2,
      footer: 0.3,
    },
  };
  sheet.headerFooter = { oddFooter: '&R&P/&N' };
  sheet.views = [{ showGridLines: false }];
}

/** A source that draws its own workbook: the Excel file and the print keep the form, the CSV file takes the columns. */
export interface DrawnSource extends OutSource {
  draw(
    company: OutCompany,
    maxRows?: number,
  ): Promise<{ bytes: Uint8Array; rows: number }>;
}

export const isDrawn = (source: OutSource): source is DrawnSource =>
  'draw' in source;

/** The columns of the form under their printed headings, with the three lines above the table as columns of a CSV file. */
function columnsOf(discount: boolean): OutColumn[] {
  const column = (
    key: string,
    label: string,
    type: OutColumn['type'] = 'text',
  ): OutColumn => ({ key, label, type });
  return [
    column('account', 'Tài khoản'),
    column('party', 'Đối tượng'),
    column('currency', 'Loại ngoại tệ'),
    column('postingDate', 'Ngày, tháng ghi sổ'),
    column('voucherNumber', 'Số hiệu'),
    column('voucherDate', 'Ngày, tháng'),
    column('remarks', 'Diễn giải'),
    column('counter', 'TK đối ứng'),
    column('rate', 'Tỷ giá hối đoái', 'number'),
    ...(discount ? [column('discountDate', 'Thời hạn được chiết khấu')] : []),
    ...['Số phát sinh', 'Số dư'].flatMap((group, at) =>
      ['Nợ', 'Có'].flatMap((side) =>
        ['Ngoại tệ', 'Quy ra VNĐ'].map((unit, part) =>
          column(`f${at}${side}${part}`, `${group} ${side} ${unit}`, 'number'),
        ),
      ),
    ),
  ];
}

export function fxBookSource(
  form: FxForm,
  books: () => AsyncIterable<FxBook>,
): DrawnSource {
  const columns = columnsOf(form.discount);
  return {
    title: form.title,
    tree: false,
    columns,
    async *rows(): AsyncIterable<OutRow> {
      for await (const book of books())
        for (const line of fxRows(book, form.discount)) {
          const values = [
            `${book.accountNumber} - ${book.accountName}`,
            book.partyName,
            book.currency,
            ...line.values.map((value) => (value === 'x' ? null : value)),
          ];
          yield {
            kind: line.bold ? 'total' : 'row',
            cells: Object.fromEntries(
              columns.map((column, at) => [column.key, values[at] ?? null]),
            ),
          };
        }
    },
    draw: (company, maxRows) => fxBookWorkbook(form, company, books(), maxRows),
  };
}

/** The workbook: one sheet for each book (the form is kept by account, party and currency); a blank form when none. */
export async function fxBookWorkbook(
  form: FxForm,
  company: OutCompany,
  books: AsyncIterable<FxBook>,
  maxRows = Number.POSITIVE_INFINITY,
): Promise<{ bytes: Uint8Array; rows: number }> {
  const workbook = new ExcelJS.Workbook();
  const used = new Set<string>();
  let rows = 0;
  let sheets = 0;
  const add = (book: FxBook | undefined) => {
    drawBook(workbook.addWorksheet(sheetName(book, used)), form, company, book);
    sheets += 1;
  };
  for await (const book of books) {
    add(book);
    rows += book.lines.length;
    if (rows > maxRows) throw new PrintTooLarge(maxRows);
  }
  if (!sheets) add(undefined);
  const buffer = await workbook.xlsx.writeBuffer();
  return { bytes: new Uint8Array(buffer), rows };
}
