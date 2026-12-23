import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import type { PartyReach } from '../documents/party-reach.js';
import { readCompany } from '../accounting/company.js';
import { todayOf } from '../accounting/invoice-build.js';
import { precisionOf } from '../accounting/posting-math.js';
import type { DocumentCaller } from '../documents/service.js';
import type { DocumentService } from '../documents/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { receivableRows, receivableSummary } from './receivables-view.js';
import type { VisibleInvoices } from './receivables.js';

/**
 * "Xuất Excel" of Công nợ phải thu: a sheet by customer and a sheet by invoice, what the screen shows
 * (docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md 1). Returns are below zero on the invoice sheet.
 */

export interface ReceivablesExportRequest {
  readonly customer?: string;
  readonly customerGroup?: string;
  readonly territory?: string;
  readonly currency?: string;
  readonly due?: 'overdue' | 'week';
  readonly search?: string;
  readonly language: 'vi-VN' | 'en-US' | 'zh-CN';
}

const WORDS = {
  'vi-VN': {
    title: 'Công nợ phải thu',
    byCustomer: 'Theo khách hàng',
    byInvoice: 'Theo hoá đơn',
    customer: 'Khách hàng',
    currency: 'Tiền',
    overdue: 'Quá hạn',
    thisWeek: 'Đến hết tuần này',
    nextWeek: 'Tuần sau',
    later: 'Sau đó',
    returns: 'Hoá đơn trả',
    advances: 'Thu trước',
    debt: 'Phải thu theo hoá đơn',
    unbilled: 'Chưa lập hoá đơn',
    base: 'Quy ra {currency}',
    number: 'Chứng từ',
    einvoice: 'Số hoá đơn',
    invoiceDate: 'Ngày hoá đơn',
    dueDate: 'Hạn thu',
    grandTotal: 'Tổng tiền',
    paid: 'Đã thu',
    outstanding: 'Còn phải thu',
    overdueDays: 'Số ngày quá hạn',
    asOf: 'Tính đến {date}',
  },
  'en-US': {
    title: 'Receivables',
    byCustomer: 'By customer',
    byInvoice: 'By invoice',
    customer: 'Customer',
    currency: 'Currency',
    overdue: 'Overdue',
    thisWeek: 'Due by end of week',
    nextWeek: 'Next week',
    later: 'Later',
    returns: 'Returns',
    advances: 'Collected ahead',
    debt: 'Owed on invoices',
    unbilled: 'Not yet invoiced',
    base: 'In {currency}',
    number: 'Document',
    einvoice: 'Invoice number',
    invoiceDate: 'Invoice date',
    dueDate: 'Due date',
    grandTotal: 'Total',
    paid: 'Collected',
    outstanding: 'Outstanding',
    overdueDays: 'Days overdue',
    asOf: 'As of {date}',
  },
  'zh-CN': {
    title: '应收账款',
    byCustomer: '按客户',
    byInvoice: '按发票',
    customer: '客户',
    currency: '币种',
    overdue: '已逾期',
    thisWeek: '本周内到期',
    nextWeek: '下周',
    later: '以后',
    returns: '退货发票',
    advances: '预收款',
    debt: '发票应收',
    unbilled: '未开票',
    base: '折合{currency}',
    number: '单据',
    einvoice: '发票号码',
    invoiceDate: '发票日期',
    dueDate: '收款到期日',
    grandTotal: '合计',
    paid: '已收',
    outstanding: '未收金额',
    overdueDays: '逾期天数',
    asOf: '截至{date}',
  },
} as const;

export const receivablesTitle = (
  language: ReceivablesExportRequest['language'],
): string => WORDS[language].title;

const day = (value: string | null) =>
  value ? value.split('-').reverse().join('/') : null;

/** The invoices the person may read: all, or these. */
export async function receivableVisibility(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
): Promise<VisibleInvoices> {
  const type = registry.get('salesInvoice');
  if (!type) return new Set<string>();
  const scope = await documents.roleScope(caller, type, 'view');
  if (typeof scope === 'boolean') return scope ? true : new Set<string>();
  const found = await documents.list(
    caller,
    'salesInvoice',
    {},
    { idsOnly: true },
  );
  return new Set(found.items.map((item) => String(item.id)));
}

export async function receivablesWorkbook(
  connection: DatabaseConnection,
  request: ReceivablesExportRequest,
  visible: VisibleInvoices,
  reach?: PartyReach,
): Promise<{ readonly rows: number; readonly bytes: Buffer }> {
  const words = WORDS[request.language];
  const today = todayOf();
  const currency = (await readCompany(connection)).defaultCurrency;
  const view = await receivableSummary(connection, {
    today,
    companyCurrency: currency,
    visible,
    ...(reach ? { reach } : {}),
    filters: {
      ...(request.customer ? { customer: request.customer } : {}),
      ...(request.customerGroup
        ? { customerGroup: request.customerGroup }
        : {}),
      ...(request.territory ? { territory: request.territory } : {}),
      ...(request.currency ? { currency: request.currency } : {}),
      ...(request.due ? { due: request.due } : {}),
      ...(request.search ? { search: request.search } : {}),
    },
  });
  const places = precisionOf(currency);
  const everything = Number.MAX_SAFE_INTEGER;
  const customers =
    receivableRows(view, {
      view: 'customer',
      cursor: undefined,
      limit: everything,
      places,
    })?.customers ?? [];
  const invoices =
    receivableRows(view, {
      view: 'invoice',
      cursor: undefined,
      limit: everything,
      places,
    })?.invoices ?? [];

  const book = new ExcelJS.Workbook();
  const sheet = (name: string, titles: readonly string[]) => {
    const made = book.addWorksheet(name);
    made.addRow([words.title]).font = { bold: true, size: 14 };
    made.addRow([words.asOf.replace('{date}', day(today) ?? '')]);
    made.addRow([...titles]).font = { bold: true };
    titles.forEach((_, at) => {
      made.getColumn(at + 1).width = at === 0 ? 34 : 18;
    });
    return made;
  };
  const money = (value: number | null, code: string) => ({
    value,
    format: precisionOf(code) ? '#,##0.00' : '#,##0',
  });
  const add = (
    made: ExcelJS.Worksheet,
    cells: readonly (string | number | null | ReturnType<typeof money>)[],
  ) => {
    const row = made.addRow(
      cells.map((cell) =>
        cell !== null && typeof cell === 'object' ? cell.value : cell,
      ),
    );
    cells.forEach((cell, at) => {
      if (cell !== null && typeof cell === 'object')
        row.getCell(at + 1).numFmt = cell.format;
    });
  };

  const byCustomer = sheet(words.byCustomer, [
    words.customer,
    words.currency,
    words.overdue,
    words.thisWeek,
    words.nextWeek,
    words.later,
    words.returns,
    words.advances,
    words.debt,
    words.unbilled,
    words.base.replace('{currency}', currency),
  ]);
  for (const line of customers)
    add(byCustomer, [
      line.name,
      line.currency,
      money(line.own.overdue, line.currency),
      money(line.own.thisWeek, line.currency),
      money(line.own.nextWeek, line.currency),
      money(line.own.later, line.currency),
      money(line.own.returns, line.currency),
      money(line.own.advances, line.currency),
      money(line.own.debt, line.currency),
      money(view.unbilled.get(line.customer) ?? 0, currency),
      money(line.base.debt, currency),
    ]);

  const byInvoice = sheet(words.byInvoice, [
    words.customer,
    words.number,
    words.einvoice,
    words.invoiceDate,
    words.dueDate,
    words.overdueDays,
    words.currency,
    words.grandTotal,
    words.paid,
    words.outstanding,
    words.base.replace('{currency}', currency),
  ]);
  for (const row of invoices)
    add(byInvoice, [
      row.customer.name,
      row.number,
      row.einvoiceNumber,
      day(row.postingDate),
      day(row.dueDate),
      row.daysOverdue || null,
      row.currency,
      money(row.grandTotal, row.currency),
      money(row.paid, row.currency),
      money(row.outstanding, row.currency),
      money(row.outstandingBase, currency),
    ]);

  return {
    rows: customers.length + invoices.length,
    bytes: Buffer.from(await book.xlsx.writeBuffer()),
  };
}
