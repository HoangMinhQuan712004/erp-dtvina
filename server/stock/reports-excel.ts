import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import { companyToday } from '../accounting/company-today.js';
import { bookDetail, bookSummary, valueComparison } from './reports-books.js';
import type { Reach } from './reports-shared.js';
import { balanceReport, ledgerReport } from './reports.js';

/**
 * The Excel file of each stock report (K3): the same figures as the screen, every row up to {@link EXPORT_ROWS}, in one workbook. A
 * number stays a number and a date a date (the workbook formats them), so a person can sum and sort. The words of the heading follow the
 * language of the person; the figures do not depend on it.
 */

export const EXPORT_ROWS = 50_000;

export type StockReportKey =
  'ledger' | 'balance' | 'book' | 'summary' | 'comparison';
type Language = 'vi' | 'en' | 'zh';

const WORDS: Record<Language, Record<string, string>> = {
  vi: {
    ledger: 'Sổ kho',
    balance: 'Tồn kho',
    book: 'Sổ chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá',
    summary: 'Bảng tổng hợp chi tiết vật liệu, dụng cụ, sản phẩm, hàng hoá',
    comparison: 'Giá trị kho so với sổ cái',
    date: 'Ngày',
    voucher: 'Chứng từ',
    item: 'Mặt hàng',
    itemCode: 'Mã hàng',
    warehouse: 'Kho',
    inQty: 'Nhập',
    outQty: 'Xuất',
    qtyAfter: 'Tồn',
    rate: 'Đơn giá',
    valueChange: 'Giá trị thay đổi',
    valueAfter: 'Giá trị tồn',
    provisional: 'Tạm',
    qty: 'Số lượng',
    value: 'Giá trị',
    uom: 'Đơn vị tính',
    description: 'Diễn giải',
    counter: 'Tài khoản đối ứng',
    inValue: 'Nhập (thành tiền)',
    outValue: 'Xuất (thành tiền)',
    opening: 'Tồn đầu kỳ',
    closing: 'Tồn cuối kỳ',
    stockValue: 'Giá trị kho',
    accountValue: 'Giá trị sổ cái',
    difference: 'Chênh lệch',
    account: 'Tài khoản',
    total: 'Cộng',
    monthTotal: 'Cộng tháng',
    openingRow: 'Số dư đầu kỳ',
    pending: 'Chờ chốt kỳ',
    kind: 'Nguồn',
    stockLedger: 'Sổ kho',
    glEntry: 'Sổ cái',
    group: 'Nhóm hàng',
    rateAvg: 'Đơn giá bình quân',
  },
  en: {
    ledger: 'Stock ledger',
    balance: 'Stock balance',
    book: 'Detailed ledger of materials, tools, products and goods',
    summary:
      'Summary of the detailed ledgers of materials, tools, products and goods',
    comparison: 'Stock value against the general ledger',
    date: 'Date',
    voucher: 'Voucher',
    item: 'Item',
    itemCode: 'Item code',
    warehouse: 'Warehouse',
    inQty: 'In',
    outQty: 'Out',
    qtyAfter: 'Balance',
    rate: 'Rate',
    valueChange: 'Value change',
    valueAfter: 'Balance value',
    provisional: 'Provisional',
    qty: 'Quantity',
    value: 'Value',
    uom: 'Unit',
    description: 'Description',
    counter: 'Counter account',
    inValue: 'Receipts (value)',
    outValue: 'Issues (value)',
    opening: 'Opening',
    closing: 'Closing',
    stockValue: 'Stock value',
    accountValue: 'Ledger value',
    difference: 'Difference',
    account: 'Account',
    total: 'Total',
    monthTotal: 'Month total',
    openingRow: 'Opening balance',
    pending: 'Pending close',
    kind: 'Source',
    stockLedger: 'Stock ledger',
    glEntry: 'General ledger',
    group: 'Item group',
    rateAvg: 'Average rate',
  },
  zh: {
    ledger: '库存分类账',
    balance: '库存余额',
    book: '材料、工具、产品、商品明细账',
    summary: '材料、工具、产品、商品明细汇总表',
    comparison: '库存价值与总账对比',
    date: '日期',
    voucher: '凭证',
    item: '物料',
    itemCode: '物料编码',
    warehouse: '仓库',
    inQty: '入库',
    outQty: '出库',
    qtyAfter: '结存',
    rate: '单价',
    valueChange: '价值变动',
    valueAfter: '结存价值',
    provisional: '暂估',
    qty: '数量',
    value: '价值',
    uom: '单位',
    description: '摘要',
    counter: '对应科目',
    inValue: '入库金额',
    outValue: '出库金额',
    opening: '期初',
    closing: '期末',
    stockValue: '库存价值',
    accountValue: '总账价值',
    difference: '差异',
    account: '科目',
    total: '合计',
    monthTotal: '本月合计',
    openingRow: '期初余额',
    pending: '待结账',
    kind: '来源',
    stockLedger: '库存账',
    glEntry: '总账',
    group: '物料组',
    rateAvg: '平均单价',
  },
};

const QTY = '#,##0.######;-#,##0.######;';
const MONEY = '#,##0.##;[Red](#,##0.##);';
const DAY = 'dd/mm/yyyy';

type Cell = string | number | Date | null;

interface Table {
  readonly title: string;
  readonly lines: readonly string[];
  readonly head: readonly string[];
  readonly formats: readonly (string | undefined)[];
  readonly widths: readonly number[];
  readonly rows: readonly (readonly Cell[])[];
}

const day = (value: string | null): Date | null =>
  value ? new Date(`${value}T00:00:00Z`) : null;

async function table(
  connection: DatabaseConnection,
  report: StockReportKey,
  filters: Record<string, string>,
  reach: Reach,
  w: Record<string, string>,
  booksOff: boolean,
): Promise<Table> {
  const today = companyToday();
  if (report === 'ledger') {
    const data = await ledgerReport(connection, {
      from: filters.from,
      to: filters.to,
      item: filters.item,
      warehouse: filters.warehouse,
      kind:
        filters.kind === 'entry' ||
        filters.kind === 'count' ||
        filters.kind === 'invoice'
          ? filters.kind
          : undefined,
      offset: 0,
      limit: EXPORT_ROWS,
      maxPage: EXPORT_ROWS,
      reach,
    });
    return {
      title: w.ledger,
      lines: [`${w.date}: ${filters.from ?? ''} - ${filters.to ?? ''}`],
      head: [
        w.date,
        w.voucher,
        w.itemCode,
        w.item,
        w.warehouse,
        w.inQty,
        w.outQty,
        w.qtyAfter,
        w.rate,
        w.valueChange,
        w.valueAfter,
        w.provisional,
      ],
      formats: [
        DAY,
        undefined,
        undefined,
        undefined,
        undefined,
        QTY,
        QTY,
        QTY,
        MONEY,
        MONEY,
        MONEY,
        undefined,
      ],
      widths: [12, 18, 14, 34, 24, 12, 12, 12, 14, 16, 16, 10],
      rows: data.rows.map((row) => [
        day(row.date),
        row.voucherNumber ?? row.voucherNo,
        row.itemNumber,
        row.itemName,
        row.warehouseName,
        row.inQty || null,
        row.outQty || null,
        row.qtyAfter,
        row.rate,
        row.valueChange,
        row.valueAfter,
        row.provisional ? w.provisional : null,
      ]),
    };
  }
  if (report === 'balance') {
    const data = await balanceReport(connection, {
      asOf: filters.asOf,
      warehouse: filters.warehouse,
      group: filters.group,
      view: filters.view === 'warehouse' ? 'warehouse' : 'item',
      tile: filters.tile === 'provisional' ? 'provisional' : undefined,
      search: filters.search,
      includeZero: filters.zero === '1',
      offset: 0,
      limit: EXPORT_ROWS,
      maxPage: EXPORT_ROWS,
      reach,
    });
    const rows: Cell[][] = [];
    for (const node of data.nodes)
      for (const child of node.children) {
        const leaf = child as {
          warehouseName?: string | null;
          itemNumber?: string | null;
          name?: string | null;
          uomName?: string | null;
          qty: number;
          value: number;
          rate: number;
          provisional: boolean;
        };
        rows.push(
          data.view === 'item'
            ? [
                node.itemNumber,
                node.name,
                node.uomName,
                leaf.warehouseName ?? null,
                leaf.qty,
                leaf.rate,
                leaf.value,
                leaf.provisional ? w.provisional : null,
              ]
            : [
                leaf.itemNumber ?? null,
                leaf.name ?? null,
                leaf.uomName ?? null,
                node.name,
                leaf.qty,
                leaf.rate,
                leaf.value,
                leaf.provisional ? w.provisional : null,
              ],
        );
      }
    return {
      title: w.balance,
      lines: [`${w.date}: ${data.asOf}`],
      head: [
        w.itemCode,
        w.item,
        w.uom,
        w.warehouse,
        w.qty,
        w.rateAvg,
        w.value,
        w.provisional,
      ],
      formats: [
        undefined,
        undefined,
        undefined,
        undefined,
        QTY,
        MONEY,
        MONEY,
        undefined,
      ],
      widths: [14, 34, 12, 26, 14, 16, 18, 10],
      rows,
    };
  }
  if (report === 'book') {
    const data = await bookDetail(connection, {
      item: filters.item ?? '',
      warehouse: filters.warehouse ?? '',
      from: filters.from ?? today,
      to: filters.to ?? today,
      reach,
    });
    const rows: Cell[][] = [
      [
        null,
        day(data.from),
        w.openingRow,
        null,
        null,
        null,
        null,
        null,
        null,
        data.opening.qty,
        data.opening.value,
        null,
      ],
    ];
    for (const line of data.lines)
      rows.push(
        line.kind === 'monthTotal'
          ? [
              null,
              null,
              `${w.monthTotal} ${line.month ?? ''}`,
              null,
              null,
              line.inQty,
              line.inValue,
              line.outQty,
              line.outValue,
              null,
              null,
              null,
            ]
          : [
              line.number ?? line.voucherNo,
              day(line.date),
              line.description,
              line.counterAccounts || null,
              line.rate,
              line.inQty || null,
              line.inValue || null,
              line.outQty || null,
              line.outValue,
              line.qtyAfter,
              line.valueAfter,
              line.pending ? w.pending : null,
            ],
      );
    rows.push([
      null,
      null,
      w.total,
      null,
      null,
      data.totals.inQty,
      data.totals.inValue,
      data.totals.outQty,
      data.totals.outValue,
      data.totals.closingQty,
      data.totals.closingValue,
      null,
    ]);
    return {
      title: w.book,
      lines: [
        `${w.account}: ${data.account?.number ?? ''}`,
        `${w.warehouse}: ${data.warehouse.name ?? ''}`,
        `${w.item}: ${data.item.name ?? ''} (${w.uom}: ${data.item.uomName ?? ''})`,
        `${data.from} - ${data.to}`,
      ],
      head: [
        w.voucher,
        w.date,
        w.description,
        w.counter,
        w.rate,
        `${w.inQty} (${w.qty})`,
        `${w.inQty} (${w.value})`,
        `${w.outQty} (${w.qty})`,
        `${w.outQty} (${w.value})`,
        `${w.qtyAfter} (${w.qty})`,
        `${w.qtyAfter} (${w.value})`,
        '',
      ],
      formats: [
        undefined,
        DAY,
        undefined,
        undefined,
        MONEY,
        QTY,
        MONEY,
        QTY,
        MONEY,
        QTY,
        MONEY,
        undefined,
      ],
      widths: [18, 12, 34, 16, 14, 12, 16, 12, 16, 12, 16, 14],
      rows,
    };
  }
  if (report === 'summary') {
    const data = await bookSummary(connection, {
      account: filters.account,
      warehouse: filters.warehouse,
      from: filters.from ?? today,
      to: filters.to ?? today,
      everyAccount: booksOff,
      reach,
    });
    return {
      title: w.summary,
      lines: [
        ...(booksOff ? [] : [`${w.account}: ${data.account?.number ?? ''}`]),
        `${data.from} - ${data.to}`,
      ],
      head: ['STT', w.item, w.opening, w.inValue, w.outValue, w.closing],
      formats: [undefined, undefined, MONEY, MONEY, MONEY, MONEY],
      widths: [8, 44, 18, 18, 18, 18],
      rows: [
        ...data.rows.map((row, index): Cell[] => [
          index + 1,
          row.name,
          row.opening,
          row.inValue,
          row.outValue,
          row.closing,
        ]),
        [
          null,
          w.total,
          data.totals.opening,
          data.totals.inValue,
          data.totals.outValue,
          data.totals.closing,
        ],
      ],
    };
  }
  const data = await valueComparison(connection, {
    account: filters.account,
    from: filters.from,
    asOf: filters.asOf ?? today,
    offset: 0,
    limit: EXPORT_ROWS,
    maxPage: EXPORT_ROWS,
    reach,
  });
  return {
    title: w.comparison,
    lines: [`${w.date}: ${data.asOf}`],
    head: [
      w.date,
      w.voucher,
      w.kind,
      w.stockValue,
      w.accountValue,
      w.difference,
    ],
    formats: [DAY, undefined, undefined, MONEY, MONEY, MONEY],
    widths: [12, 26, 14, 18, 18, 18],
    rows: data.rows.map((row) => [
      day(row.date),
      row.number ?? row.voucherNo,
      row.kind === 'stock' ? w.stockLedger : w.glEntry,
      row.stockValue,
      row.accountValue,
      row.difference,
    ]),
  };
}

/** The words of a report's title, for the name of its file. */
export function stockReportTitle(
  report: StockReportKey,
  language: Language,
): string {
  return WORDS[language][report] ?? report;
}

function withoutCounterColumn(table: Table, w: Record<string, string>): Table {
  const at = table.head.indexOf(w.counter);
  const cut = <T>(list: readonly T[]): T[] =>
    list.filter((_, index) => index !== at);
  return {
    ...table,
    lines: table.lines.filter((line) => !line.startsWith(`${w.account}:`)),
    head: cut(table.head),
    formats: cut(table.formats),
    widths: cut(table.widths),
    rows: table.rows.map((row) => cut(row)),
  };
}

export async function stockReportWorkbook(
  connection: DatabaseConnection,
  report: StockReportKey,
  filters: Record<string, string>,
  reach: Reach,
  language: Language,
  booksOff = false,
): Promise<{ bytes: Buffer; name: string; rows: number }> {
  const w = WORDS[language];
  const full = await table(connection, report, filters, reach, w, booksOff);
  // The detail book's column of the accounts opposite, and the line naming the stock account.
  const content =
    booksOff && report === 'book' ? withoutCounterColumn(full, w) : full;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(content.title.slice(0, 31));
  const title = sheet.addRow([content.title]);
  title.font = { bold: true, size: 14, name: 'Times New Roman' };
  for (const line of content.lines) sheet.addRow([line]);
  sheet.addRow([]);
  const head = sheet.addRow([...content.head]);
  head.font = { bold: true, name: 'Times New Roman' };
  head.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  const headRow = head.number;
  content.widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
    const format = content.formats[index];
    if (format) sheet.getColumn(index + 1).numFmt = format;
  });
  for (const values of content.rows) sheet.addRow([...values]);
  sheet.views = [{ state: 'frozen', ySplit: headRow }];
  const buffer = await workbook.xlsx.writeBuffer();
  return {
    bytes: Buffer.from(buffer),
    name: `stock-${report}.xlsx`,
    rows: content.rows.length,
  };
}
