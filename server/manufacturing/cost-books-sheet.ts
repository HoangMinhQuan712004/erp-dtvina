import ExcelJS from 'exceljs';

import type { OutCompany } from '../accounting/reports/output/model.js';
import { BORDER, FONT } from '../accounting/reports/output/frame.js';
import type {
  CostBooks,
  CostCard,
  CostFramework,
  CostLedger,
} from './cost-books.js';

/**
 * The printed forms of the cost books, word for word and column for column: S37-DN and S36-DN of Thông tư 99 (the originals are pages 537
 * and 536 of `storage/legal-sources/tt99/tt99-ban-ky-so-btc.pdf`, a scan), S18-DNN and S17-DNN of Thông tư 133 (`tt133/tt133full.txt` lines
 * 13286-13310 and 13250-13280). The comparison with the originals is in docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md, "Sổ".
 */
interface Form {
  readonly code: string;
  readonly issued: string;
  readonly preparer: string;
  readonly note: string | null;
}

const TT99_ISSUED =
  '(Kèm theo Thông tư số 99/2025/TT-BTC ngày 27 tháng 10 năm 2025 của Bộ trưởng Bộ Tài chính)';
const TT133_ISSUED =
  '(Ban hành theo Thông tư số 133/2016/TT-BTC ngày 26/8/2016 của Bộ Tài chính)';
const TT133_NOTE =
  'Ghi chú: Đối với trường hợp thuê dịch vụ làm kế toán, làm kế toán trưởng thì phải ghi rõ số Giấy chứng nhận đăng ký hành nghề dịch vụ kế toán, tên đơn vị cung cấp dịch vụ kế toán.';

export const CARD_FORMS: Readonly<Record<CostFramework, Form>> = {
  tt99: { code: 'S37-DN', issued: TT99_ISSUED, preparer: 'Người ghi sổ', note: null },
  tt133: {
    code: 'S18-DNN',
    issued: TT133_ISSUED,
    preparer: 'Người lập biểu',
    note: TT133_NOTE,
  },
};

export const LEDGER_FORMS: Readonly<Record<CostFramework, Form>> = {
  tt99: { code: 'S36-DN', issued: TT99_ISSUED, preparer: 'Người ghi sổ', note: null },
  tt133: {
    code: 'S17-DNN',
    issued: TT133_ISSUED,
    preparer: 'Người lập biểu',
    note: TT133_NOTE,
  },
};

const LEDGER_USED_FOR: Readonly<Record<CostFramework, string>> = {
  tt99: '(Dùng cho các TK 621, 622, 623, 627, 154, 641, 642, 242, 335, 632)',
  tt133: '(Dùng cho các TK 154, 631, 642, 242, 335, 632)',
};

const NUMBER = '#,##0;-#,##0;0';

interface Cell {
  readonly from: number;
  readonly to: number;
  readonly value: string | number | null;
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly align?: 'left' | 'center' | 'right';
  readonly border?: boolean;
  readonly size?: number;
  readonly numeric?: boolean;
  readonly toRow?: number;
  readonly wrap?: boolean;
}

function put(sheet: ExcelJS.Worksheet, row: number, cells: readonly Cell[]): void {
  for (const cell of cells) {
    const last = cell.toRow ?? row;
    if (cell.from !== cell.to || last !== row)
      sheet.mergeCells(row, cell.from, last, cell.to);
    const target = sheet.getCell(row, cell.from);
    target.value = cell.value;
    target.font = {
      name: FONT,
      size: cell.size ?? 11,
      bold: cell.bold === true,
      italic: cell.italic === true,
    };
    target.alignment = {
      horizontal: cell.align ?? (cell.numeric ? 'right' : 'left'),
      vertical: 'middle',
      wrapText: cell.wrap ?? true,
    };
    if (cell.numeric) target.numFmt = NUMBER;
    if (cell.border)
      for (let r = row; r <= last; r += 1)
        for (let c = cell.from; c <= cell.to; c += 1)
          sheet.getCell(r, c).border = BORDER;
  }
}

function frame(
  sheet: ExcelJS.Worksheet,
  form: Form,
  company: OutCompany,
  last: number,
  title: string,
  subtitles: readonly string[],
): number {
  const half = Math.floor(last / 2);
  put(sheet, 1, [
    { from: 1, to: half, value: `Đơn vị: ${company.name}`, bold: true },
    { from: half + 1, to: last, value: `Mẫu số ${form.code}`, bold: true, align: 'center', size: 12 },
  ]);
  put(sheet, 2, [
    { from: 1, to: half, value: `Địa chỉ: ${company.address}`, bold: true },
    { from: half + 1, to: last, value: form.issued, italic: true, align: 'center', size: 10 },
  ]);
  sheet.getRow(2).height = 30;
  put(sheet, 4, [{ from: 1, to: last, value: title, bold: true, align: 'center', size: 14 }]);
  let row = 5;
  for (const line of subtitles) {
    put(sheet, row, [{ from: 1, to: last, value: line, bold: true, align: 'center' }]);
    row += 1;
  }
  return row + 1;
}

function signatures(
  sheet: ExcelJS.Worksheet,
  form: Form,
  last: number,
  start: number,
): number {
  let row = start;
  const third = Math.max(Math.floor(last / 3), 1);
  const groups: [number, number][] = [
    [1, third],
    [third + 1, last - third],
    [last - third + 1, last],
  ];
  put(sheet, row, [
    { from: groups[2][0], to: last, value: 'Ngày..... tháng.... năm .......', italic: true, align: 'center' },
  ]);
  row += 1;
  put(
    sheet,
    row,
    [form.preparer, 'Kế toán trưởng', 'Người đại diện theo pháp luật'].map((value, at) => ({
      from: groups[at][0],
      to: groups[at][1],
      value,
      bold: true,
      align: 'center' as const,
    })),
  );
  row += 1;
  put(
    sheet,
    row,
    ['(Ký, họ tên)', '(Ký, họ tên)', '(Ký, họ tên, đóng dấu)'].map((value, at) => ({
      from: groups[at][0],
      to: groups[at][1],
      value,
      italic: true,
      align: 'center' as const,
    })),
  );
  row += 5;
  if (form.note) {
    put(sheet, row, [{ from: 1, to: last, value: form.note, italic: true, size: 10 }]);
    row += 1;
  }
  return row;
}

function setup(sheet: ExcelJS.Worksheet, widths: readonly number[]): void {
  widths.forEach((width, at) => {
    sheet.getColumn(at + 1).width = width;
  });
  sheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.3, top: 0.5, bottom: 0.6, header: 0.2, footer: 0.3 },
  };
  sheet.headerFooter = { oddFooter: '&R&P/&N' };
  sheet.views = [{ showGridLines: false }];
}

const monthText = (to: string): string => {
  const [year, month] = to.split('-');
  return `Tháng ${month} năm ${year}`;
};

/** S37-DN or S18-DNN: the four rows of the form, in the columns Tổng số tiền, Nguyên liệu vật liệu, Nhân công trực tiếp, Chi phí sản xuất chung. */
export function drawCard(
  sheet: ExcelJS.Worksheet,
  company: OutCompany,
  books: CostBooks,
  card: CostCard,
): void {
  const form = CARD_FORMS[books.framework];
  const last = 10;
  setup(sheet, [40, 16, 16, 16, 16, 12, 12, 12, 12, 12]);
  let row = frame(sheet, form, company, last, 'THẺ TÍNH GIÁ THÀNH SẢN PHẨM, DỊCH VỤ', [
    monthText(books.to),
    `Tên sản phẩm, dịch vụ: ${card.itemName}`,
  ]);
  const khoan = ['Nguyên liệu, vật liệu', 'Nhân công trực tiếp', 'Chi phí sản xuất chung'];
  put(sheet, row, [
    { from: 1, to: 1, toRow: row + 1, value: 'Chỉ tiêu', bold: true, align: 'center', border: true },
    { from: 2, to: 2, toRow: row + 1, value: 'Tổng số tiền', bold: true, align: 'center', border: true },
    { from: 3, to: last, value: 'Chia ra theo khoản mục', bold: true, align: 'center', border: true },
  ]);
  put(
    sheet,
    row + 1,
    Array.from({ length: 8 }, (_, at) => ({
      from: 3 + at,
      to: 3 + at,
      value: khoan[at] ?? '.....',
      bold: true,
      align: 'center' as const,
      border: true,
    })),
  );
  sheet.getRow(row + 1).height = 34;
  row += 2;
  put(
    sheet,
    row,
    ['A', ...Array.from({ length: 9 }, (_, at) => String(at + 1))].map((value, at) => ({
      from: at + 1,
      to: at + 1,
      value,
      italic: true,
      align: 'center' as const,
      border: true,
    })),
  );
  row += 1;
  const rows: [string, typeof card.opening, boolean][] = [
    ['1. Chi phí SXKD dở dang đầu kỳ', card.opening, false],
    ['2. Chi phí SXKD phát sinh trong kỳ', card.incurred, false],
    ['3. Giá thành sản phẩm, dịch vụ trong kỳ', card.cost, true],
    ['4. Chi phí SXKD dở dang cuối kỳ', card.ending, false],
  ];
  for (const [label, figures, bold] of rows) {
    put(sheet, row, [
      { from: 1, to: 1, value: label, bold, border: true },
      { from: 2, to: 2, value: figures.total, numeric: true, bold, border: true },
      { from: 3, to: 3, value: figures.material, numeric: true, bold, border: true },
      { from: 4, to: 4, value: figures.labor, numeric: true, bold, border: true },
      { from: 5, to: 5, value: figures.overhead, numeric: true, bold, border: true },
      ...Array.from({ length: 5 }, (_, at) => ({
        from: 6 + at,
        to: 6 + at,
        value: null,
        border: true,
      })),
    ]);
    row += 1;
  }
  signatures(sheet, form, last, row + 1);
}

/** S36-DN or S17-DNN: the entries of one account in the period, the debit shared in the columns "Chia ra". */
export function drawLedger(
  sheet: ExcelJS.Worksheet,
  company: OutCompany,
  ledger: CostLedger,
): void {
  const form = LEDGER_FORMS[ledger.framework];
  const last = 13;
  setup(sheet, [13, 12, 12, 40, 12, 16, 14, 14, 14, 14, 14, 14, 14]);
  let row = frame(sheet, form, company, last, 'SỔ CHI PHÍ SẢN XUẤT, KINH DOANH', [
    LEDGER_USED_FOR[ledger.framework],
    `- Tài khoản: ${ledger.account} ${ledger.accountName}`,
    `- Tên phân xưởng: ${ledger.costCenterName ?? ''}`,
    '- Tên sản phẩm, dịch vụ: ',
  ]);
  const top = row;
  put(sheet, top, [
    { from: 1, to: 1, toRow: top + 2, value: 'Ngày, tháng ghi sổ', bold: true, align: 'center', border: true },
    { from: 2, to: 3, value: 'Chứng từ', bold: true, align: 'center', border: true },
    { from: 4, to: 4, toRow: top + 2, value: 'Diễn giải', bold: true, align: 'center', border: true },
    { from: 5, to: 5, toRow: top + 2, value: 'Tài khoản đối ứng', bold: true, align: 'center', border: true },
    { from: 6, to: last, value: `Ghi Nợ Tài khoản ${ledger.account}`, bold: true, align: 'center', border: true },
  ]);
  put(sheet, top + 1, [
    { from: 2, to: 2, toRow: top + 2, value: 'Số hiệu', bold: true, align: 'center', border: true },
    { from: 3, to: 3, toRow: top + 2, value: 'Ngày, tháng', bold: true, align: 'center', border: true },
    { from: 6, to: 6, toRow: top + 2, value: 'Tổng số tiền', bold: true, align: 'center', border: true },
    { from: 7, to: last, value: 'Chia ra', bold: true, align: 'center', border: true },
  ]);
  put(
    sheet,
    top + 2,
    Array.from({ length: 7 }, (_, at) => ({
      from: 7 + at,
      to: 7 + at,
      value: ledger.columns[at]?.label ?? '...',
      bold: true,
      align: 'center' as const,
      border: true,
    })),
  );
  sheet.getRow(top + 2).height = 44;
  row = top + 3;
  put(
    sheet,
    row,
    ['A', 'B', 'C', 'D', 'E', ...Array.from({ length: 8 }, (_, at) => String(at + 1))].map(
      (value, at) => ({
        from: at + 1,
        to: at + 1,
        value,
        italic: true,
        align: 'center' as const,
        border: true,
      }),
    ),
  );
  row += 1;
  const full = (
    label: string,
    options: {
      readonly total?: number | null;
      readonly contra?: string;
      readonly date?: string;
      readonly number?: string;
      readonly voucherDate?: string;
      readonly parts?: Readonly<Record<string, number>>;
      readonly bold?: boolean;
    } = {},
  ): void => {
    put(sheet, row, [
      { from: 1, to: 1, value: options.date ?? null, align: 'center', border: true },
      { from: 2, to: 2, value: options.number ?? null, align: 'center', border: true },
      { from: 3, to: 3, value: options.voucherDate ?? null, align: 'center', border: true },
      { from: 4, to: 4, value: label, bold: options.bold === true, border: true },
      { from: 5, to: 5, value: options.contra ?? null, align: 'center', border: true },
      { from: 6, to: 6, value: options.total ?? null, numeric: true, bold: options.bold === true, border: true },
      ...Array.from({ length: 7 }, (_, at) => {
        const key = ledger.columns[at]?.key;
        const value = key && options.parts ? (options.parts[key] ?? null) : null;
        return { from: 7 + at, to: 7 + at, value, numeric: true, bold: options.bold === true, border: true };
      }),
    ]);
    row += 1;
  };
  const day = (value: string): string => {
    const [y, m, d] = value.split('-');
    return `${d}/${m}/${y}`;
  };
  full('- Số dư đầu kỳ', { total: ledger.opening });
  full('- Số phát sinh trong kỳ');
  for (const line of ledger.lines)
    full(line.remarks || line.voucherType, {
      date: day(line.postingDate),
      number: line.voucherNumber,
      voucherDate: day(line.voucherDate),
      contra: line.contra,
      total: line.debit > 0 ? line.debit : null,
      parts: line.parts,
    });
  full('- Cộng số phát sinh trong kỳ', {
    total: ledger.debit,
    parts: ledger.columnTotals,
    bold: true,
  });
  for (const credit of ledger.credits)
    full(`- Ghi Có TK ${credit.account}`, { total: credit.amount });
  if (!ledger.credits.length) full('- Ghi Có TK ...');
  full('- Số dư cuối kỳ', { total: ledger.closing, bold: true });
  row += 1;
  put(sheet, row, [{ from: 1, to: last, value: '- Sổ này có ... trang, đánh số từ trang 01 đến trang ...' }]);
  row += 1;
  put(sheet, row, [{ from: 1, to: last, value: '- Ngày mở sổ: ...' }]);
  signatures(sheet, form, last, row + 2);
}

/** One workbook: a sheet for each cost card, or one for the ledger of an account. */
export async function cardsWorkbook(
  company: OutCompany,
  books: CostBooks,
  cards: readonly CostCard[],
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  const used = new Set<string>();
  const list = cards.length ? cards : [undefined];
  for (const card of list) {
    const base = (card?.itemName || CARD_FORMS[books.framework].code).slice(0, 28);
    let name = base;
    for (let n = 2; used.has(name); n += 1) name = `${base.slice(0, 25)} ${n}`;
    used.add(name);
    drawCard(
      workbook.addWorksheet(name.replace(/[\\/?*[\]:]/gu, ' ')),
      company,
      books,
      card ?? {
        itemId: null,
        itemName: '',
        orders: [],
        completedQty: 0,
        opening: { total: 0, material: 0, labor: 0, overhead: 0 },
        incurred: { total: 0, material: 0, labor: 0, overhead: 0 },
        cost: { total: 0, material: 0, labor: 0, overhead: 0 },
        ending: { total: 0, material: 0, labor: 0, overhead: 0 },
      },
    );
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}

export async function ledgerWorkbook(
  company: OutCompany,
  ledger: CostLedger,
): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  drawLedger(workbook.addWorksheet(ledger.account), company, ledger);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
