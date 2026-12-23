import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import { companyToday } from '../accounting/company-today.js';
import { bookDetail, bookSummary, valueComparison } from './reports-books.js';
import type { Reach } from './reports-shared.js';
import { balanceReport, ledgerReport } from './reports.js';
import { batchBalance } from './traceability.js';
import { qualitySummary } from './quality-report.js';
import { variantReport } from './variant-views.js';

/**
 * The Excel file of each stock report (K3): the same figures as the screen, every row up to {@link EXPORT_ROWS}, in one workbook. A
 * number stays a number and a date a date (the workbook formats them), so a person can sum and sort. The words of the heading follow the
 * language of the person; the figures do not depend on it.
 */

export const EXPORT_ROWS = 50_000;

export type StockReportKey =
  | 'ledger'
  | 'balance'
  | 'book'
  | 'summary'
  | 'comparison'
  | 'variants'
  | 'batchBalance'
  | 'quality';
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
    variants: 'Chi tiết biến thể mặt hàng',
    batchBalance: 'Tồn theo lô',
    quality: 'Tóm tắt kiểm tra chất lượng',
    qualityNumber: 'Số phiếu kiểm',
    qualitySample: 'Số mẫu',
    qualityResult: 'Kết quả',
    qualityAccepted: 'Đạt',
    qualityRejected: 'Không đạt',
    qualityType: 'Loại kiểm',
    batch: 'Lô',
    expiry: 'Hạn dùng',
    daysLeft: 'Còn (ngày)',
    issued30: 'Xuất 30 ngày',
    coverDays: 'Đủ bán (ngày)',
    avgPurchase: 'Giá mua bình quân',
    templateItem: 'Mặt hàng mẫu',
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
    variants: 'Item variant details',
    batchBalance: 'Batch-wise balance',
    quality: 'Quality inspection summary',
    qualityNumber: 'Inspection no.',
    qualitySample: 'Sample size',
    qualityResult: 'Result',
    qualityAccepted: 'Accepted',
    qualityRejected: 'Rejected',
    qualityType: 'Inspection type',
    batch: 'Batch',
    expiry: 'Expiry date',
    daysLeft: 'Days left',
    issued30: 'Issued in 30 days',
    coverDays: 'Days of stock',
    avgPurchase: 'Average purchase price',
    templateItem: 'Template item',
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
    variants: '物料变体明细',
    batchBalance: '按批次库存',
    quality: '质量检验汇总',
    qualityNumber: '检验单号',
    qualitySample: '样本数',
    qualityResult: '结果',
    qualityAccepted: '合格',
    qualityRejected: '不合格',
    qualityType: '检验类型',
    batch: '批次',
    expiry: '有效期至',
    daysLeft: '剩余天数',
    issued30: '近30天出库',
    coverDays: '可售天数',
    avgPurchase: '平均采购价',
    templateItem: '模板物料',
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
      tile:
        filters.tile === 'provisional' || filters.tile === 'low'
          ? filters.tile
          : undefined,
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
  if (report === 'batchBalance') {
    const to = filters.to ?? today;
    const data = await batchBalance(connection, reach, {
      from: filters.from ?? `${today.slice(0, 4)}-01-01`,
      to,
      itemCode: filters.itemCode || undefined,
      warehouse: filters.warehouse || undefined,
      hideEmpty: filters.hideEmpty !== '0',
    });
    const dated = data.showExpiry;
    return {
      title: w.batchBalance,
      lines: [`${filters.from ?? `${today.slice(0, 4)}-01-01`} - ${to}`],
      head: [
        w.item,
        w.warehouse,
        w.batch,
        ...(dated ? [w.expiry, w.daysLeft] : []),
        w.opening,
        w.inQty,
        w.outQty,
        w.closing,
        w.uom,
      ],
      formats: [
        undefined,
        undefined,
        undefined,
        ...(dated ? [DAY, '#,##0'] : []),
        QTY,
        QTY,
        QTY,
        QTY,
        undefined,
      ],
      widths: [40, 24, 18, ...(dated ? [14, 12] : []), 14, 12, 12, 14, 12],
      rows: data.rows.map((row): Cell[] => [
        String(row.itemName),
        String(row.warehouseName),
        String(row.batchNo),
        ...(dated
          ? [
              typeof row.expiryDate === 'string' && row.expiryDate
                ? new Date(`${row.expiryDate}T00:00:00Z`)
                : null,
              typeof row.daysLeft === 'number' ? row.daysLeft : null,
            ]
          : []),
        Number(row.opening),
        Number(row.qtyIn),
        Number(row.qtyOut),
        Number(row.closing),
        typeof row.uomName === 'string' ? row.uomName : '',
      ]),
    };
  }
  if (report === 'quality') {
    // K57c: the approved quality checks of the period, the same rows as the screen; the caller's view of the items is the `reach`.
    const from = filters.from ?? `${today.slice(0, 8)}01`;
    const to = filters.to ?? today;
    const data = await qualitySummary(connection, reach, {
      from,
      to,
      ...(filters.result === 'Accepted' || filters.result === 'Rejected'
        ? { result: filters.result }
        : {}),
      ...(filters.itemCode ? { itemCode: filters.itemCode } : {}),
      ...(filters.inspectedBy ? { inspectedBy: filters.inspectedBy } : {}),
    });
    const result = (value: string | null): string =>
      value === 'Accepted'
        ? w.qualityAccepted
        : value === 'Rejected'
          ? w.qualityRejected
          : (value ?? '');
    return {
      title: w.quality,
      lines: [`${from} - ${to}`],
      head: [
        w.qualityNumber,
        w.date,
        w.itemCode,
        w.item,
        w.qualityType,
        w.voucher,
        w.qualitySample,
        w.qualityResult,
      ],
      formats: [
        undefined,
        DAY,
        undefined,
        undefined,
        undefined,
        undefined,
        QTY,
        undefined,
      ],
      widths: [20, 14, 18, 36, 18, 20, 12, 14],
      rows: data.rows.map((row): Cell[] => [
        row.number ?? '',
        day(row.reportDate),
        row.itemCode,
        row.itemName ?? '',
        row.inspectionType,
        row.referenceNumber ?? row.referenceName,
        row.sampleSize,
        result(row.inspectionStatus),
      ]),
    };
  }
  if (report === 'variants') {
    const split = (value: string | undefined): string[] =>
      value ? value.split(',').filter(Boolean) : [];
    const data = await variantReport(connection, {
      templates: split(filters.templates),
      itemGroups: split(filters.itemGroups),
      warehouses: split(filters.warehouses),
    });
    return {
      title: w.variants,
      lines: [],
      head: [
        w.itemCode,
        w.item,
        w.group,
        ...data.attributes.map((attribute) => attribute.name),
        w.uom,
        w.qtyAfter,
        w.issued30,
        w.coverDays,
        w.avgPurchase,
      ],
      formats: [
        undefined,
        undefined,
        undefined,
        ...data.attributes.map(() => undefined),
        undefined,
        QTY,
        QTY,
        '#,##0',
        MONEY,
      ],
      widths: [
        18,
        40,
        20,
        ...data.attributes.map(() => 16),
        12,
        12,
        14,
        12,
        16,
      ],
      rows: data.rows.map((row): Cell[] => [
        row.code,
        row.parent ? `    ${row.name}` : row.name,
        row.itemGroupName,
        ...data.attributes.map(
          (attribute) => row.attributes[attribute.id] ?? '',
        ),
        row.stockUomName,
        row.stockQty,
        row.issuedQty,
        row.coverDays,
        row.avgRate,
      ]),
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

/** Every money column is written in the money format: without "Giá mua, giá vốn" the sheet has none of them. */
function withoutMoneyColumns(table: Table): Table {
  const cut = <T>(list: readonly T[]): T[] =>
    list.filter((_, index) => table.formats[index] !== MONEY);
  return {
    ...table,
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
  money = true,
): Promise<{ bytes: Buffer; name: string; rows: number }> {
  const w = WORDS[language];
  const full = await table(connection, report, filters, reach, w, booksOff);
  // The detail book's column of the accounts opposite, and the line naming the stock account.
  const shown =
    booksOff && report === 'book' ? withoutCounterColumn(full, w) : full;
  const content = money ? shown : withoutMoneyColumns(shown);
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
