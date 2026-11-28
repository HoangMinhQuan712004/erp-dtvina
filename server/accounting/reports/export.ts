import type ExcelJS from 'exceljs';

import type { AgingFilters } from './aging.js';
import type {
  LedgerFilters,
  LedgerResult,
  LedgerRow,
} from './general-ledger.js';
import type { LedgerCheckFilters } from './ledger-check.js';
import type { AccountingReportService, PartyLedgerFilters } from './service.js';
import type { TaxStatementFilters } from './tax-statement.js';
import { RATE_GROUPS } from './tax-statement.js';
import type { TrialBalanceInput } from './trial-balance.js';

/**
 * "Xuất Excel" of the stage-1 accounting reports, run by the background job of `server/excel` (`.agents/rules/import-export.md`,
 * "Báo cáo kế toán"): it writes what the screen shows for the same filters, group rows and total rows kept, through the same
 * service methods, a page of a thousand lines at a time so a ledger of millions grows memory by one page.
 */
export type ReportExportRequest = (
  | { readonly report: 'generalLedger'; readonly filters: LedgerFilters }
  | { readonly report: 'partyLedger'; readonly filters: PartyLedgerFilters }
  | { readonly report: 'trialBalance'; readonly filters: TrialBalanceInput }
  | { readonly report: 'agingDetail'; readonly filters: AgingFilters }
  | { readonly report: 'agingSummary'; readonly filters: AgingFilters }
  | { readonly report: 'taxStatement'; readonly filters: TaxStatementFilters }
  | { readonly report: 'ledgerCheck'; readonly filters: LedgerCheckFilters }
) & {
  readonly locale?: string | undefined;
  readonly typeTitle?: string | undefined;
};

export type ReportKey = ReportExportRequest['report'];
export const REPORT_KEYS: readonly ReportKey[] = [
  'generalLedger',
  'partyLedger',
  'trialBalance',
  'agingDetail',
  'agingSummary',
  'taxStatement',
  'ledgerCheck',
];

export type Translate = (
  key: string,
  variables?: Record<string, string>,
) => string;

export interface ReportExporter {
  write(args: {
    readonly workbook: ExcelJS.stream.xlsx.WorkbookWriter;
    readonly request: ReportExportRequest;
    readonly t: Translate;
    /** Called after each page with the rows written so far; yields to the event loop. */
    readonly tick: (rows: number) => Promise<void>;
  }): Promise<number>;
}

const NUMBER = '#,##0.##;[Red]-#,##0.##';
const PAGE = 1000;

type Cell = string | number | null;

class Sheet {
  private rows = 0;
  constructor(
    readonly sheet: ExcelJS.Worksheet,
    columns: readonly { key: string; width: number; numeric?: boolean }[],
  ) {
    sheet.columns = columns.map((column) => ({
      key: column.key,
      width: column.width,
      ...(column.numeric ? { style: { numFmt: NUMBER } } : {}),
    }));
  }
  get count(): number {
    return this.rows;
  }
  /** One line; `bold` for a title, a group or a total. */
  add(cells: readonly Cell[], bold = false): void {
    const row = this.sheet.addRow([...cells]);
    if (bold) row.font = { bold: true };
    row.commit();
    this.rows += 1;
  }
  done(): void {
    this.sheet.commit();
  }
}

const widthOf = (title: string, minimum = 14): number =>
  Math.min(Math.max(title.length + 4, minimum), 50);

function open(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  name: string,
  titles: readonly {
    key: string;
    title: string;
    numeric?: boolean;
    width?: number;
  }[],
  heading: string[],
): Sheet {
  const sheet = workbook.addWorksheet(name.slice(0, 31), {
    views: [{ state: 'frozen', ySplit: heading.length + 1 }],
  });
  const made = new Sheet(
    sheet,
    titles.map((column) => ({
      key: column.key,
      width: column.width ?? widthOf(column.title, column.numeric ? 16 : 14),
      ...(column.numeric ? { numeric: true } : {}),
    })),
  );
  for (const line of heading) made.add([line], true);
  made.add(
    titles.map((column) => column.title),
    true,
  );
  return made;
}

const dash = (value: string | null | undefined): string => value ?? '';

export class AccountingReportExporter implements ReportExporter {
  constructor(private readonly service: () => AccountingReportService) {}

  async write({
    workbook,
    request,
    t,
    tick,
  }: Parameters<ReportExporter['write']>[0]): Promise<number> {
    const service = this.service();
    const title = t(`accountingReports.reports.${request.report}`);
    switch (request.report) {
      case 'generalLedger':
        return this.ledger(
          workbook,
          t,
          tick,
          title,
          (cursor) =>
            service.generalLedger({
              filters: request.filters,
              cursor,
              limit: PAGE,
              skipCount: true,
            }),
          false,
        );
      case 'partyLedger':
        return this.ledger(
          workbook,
          t,
          tick,
          title,
          (cursor) =>
            service.partyLedger(request.filters, {
              cursor,
              limit: PAGE,
              skipCount: true,
            }),
          true,
        );
      case 'trialBalance':
        return this.trial(
          workbook,
          t,
          tick,
          title,
          await service.trialBalance(request.filters),
        );
      case 'agingDetail':
        return this.agingDetail(
          workbook,
          t,
          tick,
          title,
          await service.agingDetail(request.filters, {
            unlimited: true,
            slice: request.filters.slice,
          }),
        );
      case 'agingSummary':
        return this.agingSummary(
          workbook,
          t,
          tick,
          title,
          await service.agingSummary(request.filters, {
            unlimited: true,
            slice: request.filters.slice,
          }),
        );
      case 'taxStatement':
        return this.taxes(
          workbook,
          t,
          tick,
          title,
          await service.taxStatement(request.filters, { unlimited: true }),
        );
      case 'ledgerCheck':
        return this.check(
          workbook,
          t,
          tick,
          title,
          await service.ledgerCheck(request.filters, { unlimited: true }),
        );
    }
  }

  private async ledger(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    t: Translate,
    tick: (rows: number) => Promise<void>,
    title: string,
    page: (cursor?: string) => Promise<LedgerResult>,
    party: boolean,
  ): Promise<number> {
    const col = (key: string, numeric = false) => ({
      key,
      title: t(`accountingReports.columns.${key}`),
      ...(numeric ? { numeric: true } : {}),
    });
    const first = await page();
    const sheet = open(
      workbook,
      title,
      [
        col('postingDate'),
        col('voucherNumber'),
        col('voucherType'),
        col('account'),
        col('debit', true),
        col('credit', true),
        col('balance', true),
        col('against'),
        col('partyType'),
        col('party'),
        col('costCenter'),
        col('dueDate'),
        col('remarks'),
        col('againstVoucher'),
        col('billNo'),
      ],
      [title, `${first.from} – ${first.to}`],
    );
    const words = (kind: string, value: string | null): string =>
      value ? t(`accountingReports.${kind}.${value}`) : '';
    const rowCells = (row: LedgerRow): Cell[] => [
      row.postingDate,
      dash(row.voucherNumber ?? row.voucherNo),
      words('voucherTypes', row.voucherType) || row.voucherType,
      [row.accountNumber, row.accountName].filter(Boolean).join(' - '),
      row.debit,
      row.credit,
      row.balance,
      dash(row.against),
      words('partyTypes', row.partyType),
      dash(row.partyName ?? row.party),
      dash(row.costCenterName),
      dash(row.dueDate),
      dash(row.remarks),
      dash(row.againstVoucherNumber ?? row.againstVoucher),
      dash(row.billNo),
    ];
    const side = (
      label: string,
      value: { debit: number; credit: number },
      balance?: number,
    ): Cell[] => [
      '',
      '',
      '',
      label,
      value.debit,
      value.credit,
      balance ?? value.debit - value.credit,
    ];
    const groups = new Map<string, LedgerResult['groups'][number]>();
    let current: string | null = null;
    let written = 0;
    const close = (key: string | null) => {
      const group = key ? groups.get(key) : undefined;
      if (!group) return;
      sheet.add(side(t('accountingReports.rows.total'), group.total), true);
      sheet.add(side(t('accountingReports.rows.closing'), group.closing), true);
    };
    if (first.groupBy === 'none' || first.groupBy === 'voucher')
      sheet.add(
        side(t('accountingReports.rows.opening'), first.summary!.opening),
        true,
      );
    let result = first;
    for (;;) {
      for (const group of result.groups) groups.set(group.key, group);
      for (const row of result.rows) {
        if (row.group !== current) {
          close(current);
          current = row.group;
          const group = row.group ? groups.get(row.group) : undefined;
          if (group) {
            sheet.add(
              [
                party
                  ? dash(group.partyName ?? group.party)
                  : [group.accountNumber, group.accountName]
                      .filter(Boolean)
                      .join(' - '),
              ],
              true,
            );
            sheet.add(
              side(t('accountingReports.rows.opening'), group.opening),
              true,
            );
          }
        }
        sheet.add(rowCells(row));
        written += 1;
      }
      await tick(written);
      if (!result.nextCursor) break;
      result = await page(result.nextCursor);
    }
    close(current);
    const summary = first.summary!;
    sheet.add(side(t('accountingReports.rows.total'), summary.total), true);
    sheet.add(side(t('accountingReports.rows.closing'), summary.closing), true);
    sheet.done();
    return written;
  }

  private async trial(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    t: Translate,
    tick: (rows: number) => Promise<void>,
    title: string,
    result: Awaited<ReturnType<AccountingReportService['trialBalance']>>,
  ): Promise<number> {
    const col = (key: string, numeric = false) => ({
      key,
      title: t(`accountingReports.columns.${key}`),
      ...(numeric ? { numeric: true } : {}),
    });
    const sheet = open(
      workbook,
      title,
      [
        col('accountNumber'),
        { ...col('accountName'), width: 44 },
        col('openingDebit', true),
        col('openingCredit', true),
        col('periodDebit', true),
        col('periodCredit', true),
        col('closingDebit', true),
        col('closingCredit', true),
      ],
      [title, `${result.from} – ${result.to}`],
    );
    for (const row of result.rows)
      sheet.add(
        [
          dash(row.number),
          `${'  '.repeat(row.indent)}${row.name}`,
          row.openingDebit,
          row.openingCredit,
          row.debit,
          row.credit,
          row.closingDebit,
          row.closingCredit,
        ],
        row.isGroup && row.indent === 0,
      );
    const total = result.total;
    sheet.add(
      [
        '',
        t('accountingReports.rows.total'),
        total.openingDebit,
        total.openingCredit,
        total.debit,
        total.credit,
        total.closingDebit,
        total.closingCredit,
      ],
      true,
    );
    sheet.done();
    await tick(result.rows.length);
    return result.rows.length;
  }

  private bucketTitles(
    t: Translate,
    ranges: readonly number[],
  ): { key: string; title: string; numeric: boolean }[] {
    const titles = ranges.map((upper, index) => ({
      key: `bucket${index}`,
      title: `${index === 0 ? 0 : ranges[index - 1] + 1} - ${upper}`,
      numeric: true,
    }));
    titles.push({
      key: `bucket${ranges.length}`,
      title: `${ranges[ranges.length - 1] + 1}+`,
      numeric: true,
    });
    return [
      {
        key: 'notDue',
        title: t('accountingReports.columns.notDue'),
        numeric: true,
      },
      ...titles,
    ];
  }

  private async agingDetail(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    t: Translate,
    tick: (rows: number) => Promise<void>,
    title: string,
    result: Awaited<ReturnType<AccountingReportService['agingDetail']>>,
  ): Promise<number> {
    const col = (key: string, numeric = false) => ({
      key,
      title: t(`accountingReports.columns.${key}`),
      ...(numeric ? { numeric: true } : {}),
    });
    const sheet = open(
      workbook,
      title,
      [
        col('postingDate'),
        col('party'),
        col('voucherType'),
        col('voucherNumber'),
        col('dueDate'),
        col('invoiced', true),
        col('paid', true),
        col('creditNote', true),
        col('outstanding', true),
        col('age'),
        ...this.bucketTitles(t, result.ranges),
        col('costCenter'),
      ],
      [title, result.reportDate],
    );
    for (const row of result.rows)
      sheet.add([
        dash(row.postingDate),
        dash(row.partyName ?? row.party),
        t(`accountingReports.voucherTypes.${row.voucherType}`),
        dash(row.voucherNumber ?? row.voucherNo),
        dash(row.dueDate),
        row.invoiced,
        row.paid,
        row.creditNote,
        row.outstanding,
        row.age,
        row.notDue,
        ...row.buckets,
        dash(row.costCenter),
      ]);
    const totals = result.totals;
    sheet.add(
      [
        '',
        t('accountingReports.rows.total'),
        '',
        '',
        '',
        totals.invoiced,
        totals.paid,
        totals.creditNote,
        totals.outstanding,
        '',
        totals.notDue,
        ...totals.buckets,
      ],
      true,
    );
    sheet.done();
    await tick(result.rows.length);
    return result.rows.length;
  }

  private async agingSummary(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    t: Translate,
    tick: (rows: number) => Promise<void>,
    title: string,
    result: Awaited<ReturnType<AccountingReportService['agingSummary']>>,
  ): Promise<number> {
    const col = (key: string, numeric = false) => ({
      key,
      title: t(`accountingReports.columns.${key}`),
      ...(numeric ? { numeric: true } : {}),
    });
    const sheet = open(
      workbook,
      title,
      [
        col('party'),
        col('advance', true),
        col('invoiced', true),
        col('paid', true),
        col('creditNote', true),
        col('outstanding', true),
        ...this.bucketTitles(t, result.ranges),
        col('creditLimit', true),
        col('group'),
        col('territory'),
        col('glBalance', true),
        col('difference', true),
      ],
      [title, result.reportDate],
    );
    for (const row of result.rows)
      sheet.add([
        dash(row.partyName ?? row.party),
        row.advance,
        row.invoiced,
        row.paid,
        row.creditNote,
        row.outstanding,
        row.notDue,
        ...row.buckets,
        row.creditLimit,
        dash(row.groupName),
        dash(row.territoryName),
        row.glBalance,
        row.difference,
      ]);
    const totals = result.totals;
    sheet.add(
      [
        t('accountingReports.rows.total'),
        '',
        totals.invoiced,
        totals.paid,
        totals.creditNote,
        totals.outstanding,
        totals.notDue,
        ...totals.buckets,
      ],
      true,
    );
    sheet.done();
    await tick(result.rows.length);
    return result.rows.length;
  }

  private async taxes(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    t: Translate,
    tick: (rows: number) => Promise<void>,
    title: string,
    result: Awaited<ReturnType<AccountingReportService['taxStatement']>>,
  ): Promise<number> {
    const col = (key: string, numeric = false) => ({
      key,
      title: t(`accountingReports.columns.${key}`),
      ...(numeric ? { numeric: true } : {}),
    });
    const sheet = open(
      workbook,
      title,
      [
        col('seq'),
        col('invoiceNumber'),
        col('invoiceDate'),
        col('partyName'),
        col('taxId'),
        col('taxable', true),
        col('tax', true),
        col('note'),
      ],
      [
        `${title} – ${t(`accountingReports.kinds.${result.kind}`)}`,
        `${result.from} – ${result.to}`,
      ],
    );
    for (const group of RATE_GROUPS) {
      const rows = result.rows.filter((row) => row.group === group);
      const total = result.groups.find((item) => item.group === group)!;
      if (!rows.length) continue;
      sheet.add([t(`accountingReports.rateGroups.${group}`)], true);
      for (const row of rows)
        sheet.add([
          row.seq,
          dash(row.invoiceNumber ?? row.invoiceId),
          row.invoiceDate,
          dash(row.partyName),
          dash(row.taxId),
          row.taxable,
          row.tax,
          dash(row.note),
        ]);
      sheet.add(
        [
          '',
          t('accountingReports.rows.subtotal'),
          '',
          '',
          '',
          total.taxable,
          total.tax,
        ],
        true,
      );
    }
    sheet.add(
      [
        '',
        t('accountingReports.rows.total'),
        '',
        '',
        '',
        result.total.taxable,
        result.total.tax,
      ],
      true,
    );
    sheet.done();
    await tick(result.rows.length);
    return result.rows.length;
  }

  private async check(
    workbook: ExcelJS.stream.xlsx.WorkbookWriter,
    t: Translate,
    tick: (rows: number) => Promise<void>,
    title: string,
    result: Awaited<ReturnType<AccountingReportService['ledgerCheck']>>,
  ): Promise<number> {
    const col = (key: string, numeric = false) => ({
      key,
      title: t(`accountingReports.columns.${key}`),
      ...(numeric ? { numeric: true } : {}),
    });
    const parties = open(
      workbook,
      title,
      [
        col('account'),
        col('party'),
        col('glBalance', true),
        col('paymentLedgerBalance', true),
        col('difference', true),
      ],
      [title],
    );
    for (const row of result.parties)
      parties.add([
        [row.accountNumber].filter(Boolean).join(' '),
        dash(row.partyName ?? row.party),
        row.glBalance,
        row.paymentLedgerBalance,
        row.difference,
      ]);
    parties.done();
    const vouchers = open(
      workbook,
      t('accountingReports.rows.vouchers'),
      [
        col('account'),
        col('party'),
        col('voucherType'),
        col('voucherNo'),
        col('againstVoucher'),
        col('glBalance', true),
        col('paymentLedgerBalance', true),
      ],
      [title],
    );
    for (const row of result.vouchers)
      vouchers.add([
        dash(row.accountNumber),
        dash(row.partyName ?? row.party),
        t(`accountingReports.voucherTypes.${row.voucherType}`),
        row.voucherNo,
        row.againstVoucherNo,
        row.glBalance,
        row.paymentLedgerBalance,
      ]);
    vouchers.done();
    await tick(result.parties.length + result.vouchers.length);
    return result.parties.length + result.vouchers.length;
  }
}
