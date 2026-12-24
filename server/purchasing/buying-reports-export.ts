import type { DatabaseConnection } from '@nocobase/db';
import ExcelJS from 'exceljs';

import { precisionOf } from '../accounting/posting-math.js';
import { columnsFor, REPORT_TITLES } from './buying-report-columns.js';
import {
  runReport,
  type ReportAccess,
  type ReportFilters,
  type ReportKey,
} from './buying-reports.js';

/** "Xuất Excel" of a buying report: every row up to the cap, in the person's own view scope and price level. */
const TOTAL_WORD = {
  'vi-VN': 'Cộng',
  'en-US': 'Total',
  'zh-CN': '合计',
} as const;

export interface PurchaseReportExportRequest {
  readonly report: ReportKey;
  readonly filters: ReportFilters;
  readonly language: 'vi-VN' | 'en-US' | 'zh-CN';
}

export const purchaseReportTitle = (
  request: PurchaseReportExportRequest,
): string => REPORT_TITLES[request.report][request.language];

const dmy = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)
    ? value.split('-').reverse().join('/')
    : null;

export async function purchaseReportWorkbook(
  connection: DatabaseConnection,
  request: PurchaseReportExportRequest,
  access: ReportAccess,
  context: { today: string; companyCurrency: string },
): Promise<{ readonly rows: number; readonly bytes: Buffer }> {
  const result = await runReport(connection, request.report, {
    access,
    filters: request.filters,
    limit: 0,
    all: true,
    ...context,
  });
  const language = request.language;
  const all = columnsFor(request.report, request.filters);
  const seesPrices = result.rows.some((row) =>
    all.some(
      (column) =>
        column.price &&
        row[column.key] !== null &&
        row[column.key] !== undefined,
    ),
  );
  const columns = all.filter(
    (column) => !column.price || seesPrices || !result.rows.length,
  );
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet(
    REPORT_TITLES[request.report][language].slice(0, 31),
  );
  const periods =
    request.report === 'analysis' ||
    (request.report === 'itemHistory' && !request.filters.detail)
      ? (result.columns ?? [])
      : [];
  const heads = [
    ...columns.map((column) => column.label[language]),
    ...(seesPrices || request.filters.measure === 'qty' ? periods : []),
  ];
  sheet.addRow(heads).font = { bold: true };
  heads.forEach((_, at) => {
    sheet.getColumn(at + 1).width = 18;
  });
  const money = precisionOf(context.companyCurrency) ? '#,##0.00' : '#,##0';
  for (const row of result.rows) {
    const cells = columns.map((column) => {
      // The file shows the item's own code and the unit's name, not the ids a row carries (MH4f).
      const value =
        column.key === 'itemCode'
          ? (row.itemNo ?? row.itemCode)
          : column.key === 'uom'
            ? (row.uomName ?? row.uom)
            : row[column.key];
      if (column.kind === 'date') return dmy(value);
      if (column.kind === 'flag') return value ? '✓' : null;
      return (value ?? null) as string | number | null;
    });
    const amounts = (row.amounts ?? null) as Record<string, number> | null;
    const series = (row.series ?? null) as (number | null)[] | null;
    const made = sheet.addRow([
      ...cells,
      ...(seesPrices || request.filters.measure === 'qty'
        ? periods.map((period, at) =>
            request.report === 'analysis'
              ? (amounts?.[period] ?? null)
              : (series?.[at] ?? null),
          )
        : []),
    ]);
    columns.forEach((column, at) => {
      if (column.kind === 'money') made.getCell(at + 1).numFmt = money;
    });
  }
  // The total line of the analysis, as the screen shows it under the table.
  if (request.report === 'analysis' && result.rows.length) {
    const totals = result.totals;
    const last = sheet.addRow([
      ...columns.map((column, at) =>
        at === 0 ? TOTAL_WORD[language] : (totals[column.key] ?? null),
      ),
      ...(seesPrices || request.filters.measure === 'qty'
        ? periods.map((period) => totals[period] ?? null)
        : []),
    ]);
    last.font = { bold: true };
    columns.forEach((column, at) => {
      if (column.kind === 'money') last.getCell(at + 1).numFmt = money;
    });
  }
  return {
    rows: result.rows.length,
    bytes: Buffer.from(await book.xlsx.writeBuffer()),
  };
}
