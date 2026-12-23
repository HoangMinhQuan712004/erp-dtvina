import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import type { PartyReach } from '../documents/party-reach.js';
import { readCompany } from '../accounting/company.js';
import { todayOf } from '../accounting/invoice-build.js';
import { precisionOf } from '../accounting/posting-math.js';
import {
  payableEntries,
  supplierLines,
  supplierNames,
  voucherLabels,
  type Visible,
} from './payables.js';

/** "Xuất Excel" of the payables: a sheet by supplier and a sheet by invoice, what the person sees on the screen. */

export interface PayablesExportRequest {
  readonly supplier?: string;
  readonly currency?: string;
  readonly search?: string;
  readonly language: 'vi-VN' | 'en-US' | 'zh-CN';
}

const WORDS = {
  'vi-VN': {
    title: 'Công nợ phải trả',
    bySupplier: 'Theo nhà cung cấp',
    byInvoice: 'Theo hoá đơn',
    supplier: 'Nhà cung cấp',
    currency: 'Tiền',
    overdue: 'Quá hạn',
    thisWeek: 'Đến hết tuần này',
    nextWeek: 'Tuần sau',
    later: 'Sau đó',
    debt: 'Nợ theo hoá đơn',
    unbilled: 'Đã nhận, chưa có hoá đơn',
    prepaid: 'Trả trước',
    base: 'Nợ quy ra {currency}',
    number: 'Chứng từ',
    billNo: 'Số hoá đơn',
    invoiceDate: 'Ngày hoá đơn',
    dueDate: 'Hạn trả',
    outstanding: 'Còn nợ',
    overdueDays: 'Số ngày quá hạn',
    asOf: 'Tính đến {date}',
  },
  'en-US': {
    title: 'Payables',
    bySupplier: 'By supplier',
    byInvoice: 'By invoice',
    supplier: 'Supplier',
    currency: 'Currency',
    overdue: 'Overdue',
    thisWeek: 'Due by end of week',
    nextWeek: 'Next week',
    later: 'Later',
    debt: 'Owed on invoices',
    unbilled: 'Received, not invoiced',
    prepaid: 'Paid ahead',
    base: 'Owed in {currency}',
    number: 'Document',
    billNo: 'Invoice number',
    invoiceDate: 'Invoice date',
    dueDate: 'Due date',
    outstanding: 'Outstanding',
    overdueDays: 'Days overdue',
    asOf: 'As of {date}',
  },
  'zh-CN': {
    title: '应付账款',
    bySupplier: '按供应商',
    byInvoice: '按发票',
    supplier: '供应商',
    currency: '币种',
    overdue: '已逾期',
    thisWeek: '本周内到期',
    nextWeek: '下周',
    later: '以后',
    debt: '发票欠款',
    unbilled: '已收货未开票',
    prepaid: '预付款',
    base: '折合{currency}',
    number: '单据',
    billNo: '发票号码',
    invoiceDate: '发票日期',
    dueDate: '到期日',
    outstanding: '未付金额',
    overdueDays: '逾期天数',
    asOf: '截至{date}',
  },
} as const;

export const payablesTitle = (
  language: PayablesExportRequest['language'],
): string => WORDS[language].title;

const day = (value: string | null) =>
  value ? value.split('-').reverse().join('/') : null;

export async function payablesWorkbook(
  connection: DatabaseConnection,
  request: PayablesExportRequest,
  access: { readonly visible: Visible; readonly prices: boolean },
  reach?: PartyReach,
): Promise<{ readonly rows: number; readonly bytes: Buffer }> {
  const words = WORDS[request.language];
  const today = todayOf();
  const currency = (await readCompany(connection)).defaultCurrency;
  const all = await payableEntries(connection, {
    today,
    companyCurrency: currency,
    supplier: request.supplier,
    visible: access.visible,
    ...(reach ? { reach } : {}),
  });
  const names = await supplierNames(
    connection,
    all.map((entry) => entry.supplier),
  );
  const wanted = request.search?.trim().toLocaleLowerCase('vi');
  const entries = all.filter(
    (entry) =>
      (!request.currency || entry.currency === request.currency) &&
      (!wanted ||
        (names.get(entry.supplier) ?? '')
          .toLocaleLowerCase('vi')
          .includes(wanted)),
  );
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

  const bySupplier = sheet(words.bySupplier, [
    words.supplier,
    words.currency,
    words.overdue,
    words.thisWeek,
    words.nextWeek,
    words.later,
    words.debt,
    words.unbilled,
    words.prepaid,
    words.base.replace('{currency}', currency),
  ]);
  const lines = supplierLines(entries, names, precisionOf(currency));
  for (const line of lines)
    add(bySupplier, [
      line.name,
      line.currency,
      money(line.own.overdue, line.currency),
      money(line.own.thisWeek, line.currency),
      money(line.own.nextWeek, line.currency),
      money(line.own.later, line.currency),
      money(line.own.debt, line.currency),
      money(access.prices ? line.own.unbilled : null, line.currency),
      money(line.own.prepaid, line.currency),
      money(line.base.debt, currency),
    ]);

  const debts = entries
    .filter((entry) => entry.kind === 'debt')
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const labels = await voucherLabels(connection, debts);
  const byInvoice = sheet(words.byInvoice, [
    words.supplier,
    words.number,
    words.billNo,
    words.invoiceDate,
    words.dueDate,
    words.overdueDays,
    words.currency,
    words.outstanding,
    words.base.replace('{currency}', currency),
  ]);
  for (const entry of debts) {
    const label = labels.get(entry.voucherId);
    add(byInvoice, [
      names.get(entry.supplier) ?? entry.supplier,
      label?.number ?? null,
      label?.billNo ?? null,
      day(label?.billDate ?? label?.postingDate ?? entry.date),
      day(entry.dueDate),
      entry.overdueDays || null,
      entry.currency,
      money(entry.amount, entry.currency),
      money(entry.base, currency),
    ]);
  }
  return {
    rows: lines.length + debts.length,
    bytes: Buffer.from(await book.xlsx.writeBuffer()),
  };
}
