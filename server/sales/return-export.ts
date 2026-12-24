import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import {
  listSalesReturns,
  type SalesReturnAccess,
  type SalesReturnCondition,
  type SalesReturnRow,
  type SalesReturnTab,
} from './return-list.js';

/** "Xuất Excel" of the sales returns: what the list shows under its tab, search and filters, every page. */

export interface SalesReturnsExportRequest {
  readonly tab?: SalesReturnTab;
  readonly search?: string;
  readonly conditions?: readonly SalesReturnCondition[];
  readonly includeCancelled?: boolean;
  readonly ids?: readonly string[];
  readonly language: 'vi-VN' | 'en-US' | 'zh-CN';
}

const WORDS = {
  'vi-VN': {
    title: 'Trả lại hàng bán',
    number: 'Số',
    customer: 'Khách hàng',
    kind: 'Loại phiếu',
    status: 'Trạng thái',
    date: 'Ngày',
    amount: 'Tiền trả lại',
    owed: 'Còn hoàn khách',
    reason: 'Lý do',
    deliveryNote: 'Phiếu trả',
    salesInvoice: 'Hoá đơn trả',
    draft: 'Nháp',
    review: 'Chờ duyệt',
    returned: 'Bị trả lại',
    confirmed: 'Đã xác nhận',
    cancelled: 'Đã huỷ',
  },
  'en-US': {
    title: 'Sales returns',
    number: 'Number',
    customer: 'Customer',
    kind: 'Document',
    status: 'Status',
    date: 'Date',
    amount: 'Amount',
    owed: 'Still to pay back',
    reason: 'Reason',
    deliveryNote: 'Return note',
    salesInvoice: 'Return invoice',
    draft: 'Draft',
    review: 'In review',
    returned: 'Sent back',
    confirmed: 'Confirmed',
    cancelled: 'Cancelled',
  },
  'zh-CN': {
    title: '销售退货单',
    number: '编号',
    customer: '客户',
    kind: '单据类型',
    status: '状态',
    date: '日期',
    amount: '金额',
    owed: '待退客户',
    reason: '原因',
    deliveryNote: '退货单',
    salesInvoice: '退货发票',
    draft: '草稿',
    review: '审批中',
    returned: '已退回',
    confirmed: '已确认',
    cancelled: '已取消',
  },
} as const;

export const salesReturnsTitle = (
  language: SalesReturnsExportRequest['language'],
): string => WORDS[language].title;

const day = (value: string | null) =>
  value ? value.split('-').reverse().join('/') : null;

export async function salesReturnsWorkbook(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  access: SalesReturnAccess,
  request: SalesReturnsExportRequest,
): Promise<{ readonly rows: number; readonly bytes: Buffer }> {
  const words = WORDS[request.language];
  const rows: SalesReturnRow[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const answer = await listSalesReturns(
      connection,
      documents,
      caller,
      access,
      { ...request, page, pageSize: 500 },
    );
    rows.push(...answer.rows);
    if (answer.rows.length < 500) break;
  }
  const prices = rows.some((row) => row.grandTotal !== undefined);
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(words.title);
  const titles = [
    words.number,
    words.customer,
    words.status,
    words.kind,
    words.date,
    words.reason,
    ...(prices ? [words.amount, words.owed] : []),
  ];
  sheet.addRow(titles).font = { bold: true };
  titles.forEach((_, at) => {
    sheet.getColumn(at + 1).width = at === 1 ? 34 : 18;
  });
  for (const row of rows) {
    const made = sheet.addRow([
      row.number,
      row.customerName,
      words[
        row.status === 'draft' ||
        row.status === 'review' ||
        row.status === 'returned' ||
        row.status === 'cancelled'
          ? row.status
          : 'confirmed'
      ],
      words[row.type],
      day(row.date),
      row.returnReason,
      ...(prices
        ? [
            row.grandTotal === undefined ? null : Math.abs(row.grandTotal),
            row.refundDue || null,
          ]
        : []),
    ]);
    if (prices) {
      made.getCell(7).numFmt = '#,##0';
      made.getCell(8).numFmt = '#,##0';
    }
  }
  return {
    rows: rows.length,
    bytes: Buffer.from(await book.xlsx.writeBuffer()),
  };
}
