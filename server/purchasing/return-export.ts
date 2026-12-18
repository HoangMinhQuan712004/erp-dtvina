import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import { precisionOf } from '../accounting/posting-math.js';
import {
  listReturns,
  type ReturnCondition,
  type ReturnRow,
  type ReturnTab,
} from './return-list.js';
import type { Visible } from './payables.js';

/** "Xuất Excel" of the returns: what the list shows under its tab, search and filters, every page. */

export interface ReturnsExportRequest {
  readonly tab?: ReturnTab;
  readonly search?: string;
  readonly conditions?: readonly ReturnCondition[];
  readonly includeCancelled?: boolean;
  readonly ids?: readonly string[];
  readonly language: 'vi-VN' | 'en-US' | 'zh-CN';
}

const WORDS = {
  'vi-VN': {
    title: 'Phiếu trả hàng',
    number: 'Số',
    kind: 'Trả từ',
    source: 'Chứng từ gốc',
    supplier: 'Nhà cung cấp',
    status: 'Trạng thái',
    date: 'Ngày trả',
    slip: 'Số phiếu trả hàng',
    amount: 'Tiền trả lại',
    currency: 'Loại tiền',
    purchaseReceipt: 'Phiếu nhận',
    purchaseInvoice: 'Hoá đơn',
    draft: 'Nháp',
    confirmed: 'Đã xác nhận',
    awaitingAdjustment: 'Chờ hoá đơn điều chỉnh',
    cancelled: 'Đã huỷ',
    review: 'Chờ duyệt',
    returned: 'Bị trả lại',
  },
  'en-US': {
    title: 'Purchase returns',
    number: 'Number',
    kind: 'Returned from',
    source: 'Source document',
    supplier: 'Supplier',
    status: 'Status',
    date: 'Return date',
    slip: 'Return slip number',
    amount: 'Returned amount',
    currency: 'Currency',
    purchaseReceipt: 'Receipt',
    purchaseInvoice: 'Invoice',
    draft: 'Draft',
    confirmed: 'Confirmed',
    awaitingAdjustment: 'Waiting for the adjustment invoice',
    cancelled: 'Cancelled',
    review: 'In review',
    returned: 'Sent back',
  },
  'zh-CN': {
    title: '采购退货单',
    number: '编号',
    kind: '退货来源',
    source: '来源单据',
    supplier: '供应商',
    status: '状态',
    date: '退货日期',
    slip: '退货单号',
    amount: '退货金额',
    currency: '币种',
    purchaseReceipt: '收货单',
    purchaseInvoice: '发票',
    draft: '草稿',
    confirmed: '已确认',
    awaitingAdjustment: '等待调整发票',
    cancelled: '已取消',
    review: '审批中',
    returned: '已退回',
  },
} as const;

export const returnsTitle = (
  language: ReturnsExportRequest['language'],
): string => WORDS[language].title;

const day = (value: string | null) =>
  value ? value.split('-').reverse().join('/') : null;

export async function returnsWorkbook(
  connection: DatabaseConnection,
  request: ReturnsExportRequest,
  access: { readonly visible: Visible; readonly prices: boolean },
): Promise<{ readonly rows: number; readonly bytes: Buffer }> {
  const words = WORDS[request.language];
  const wanted = request.ids ? new Set(request.ids) : null;
  const found: ReturnRow[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const answer = await listReturns(connection, {
      ...access,
      tab: request.tab ?? 'all',
      search: request.search,
      conditions: request.conditions,
      includeCancelled: request.includeCancelled,
      page,
      pageSize: 500,
    });
    found.push(...answer.rows);
    if (answer.rows.length < 500) break;
  }
  const rows = wanted ? found.filter((row) => wanted.has(row.id)) : found;
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(words.title);
  const titles = [
    words.number,
    words.kind,
    words.source,
    words.supplier,
    words.status,
    words.date,
    words.slip,
    ...(access.prices ? [words.amount, words.currency] : []),
  ];
  sheet.addRow(titles).font = { bold: true };
  titles.forEach((_, at) => {
    sheet.getColumn(at + 1).width = at === 3 ? 34 : 18;
  });
  for (const row of rows) {
    const made = sheet.addRow([
      row.number,
      words[row.type],
      row.source.number,
      row.supplierName,
      words[row.status],
      day(row.date),
      row.returnDocumentNo,
      ...(access.prices ? [row.amount ?? null, row.currency] : []),
    ]);
    if (access.prices)
      made.getCell(8).numFmt = precisionOf(row.currency ?? 'VND')
        ? '#,##0.00'
        : '#,##0';
  }
  return {
    rows: rows.length,
    bytes: Buffer.from(await book.xlsx.writeBuffer()),
  };
}
