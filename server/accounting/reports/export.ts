import type { AgingFilters } from './aging.js';
import type { LedgerFilters } from './general-ledger.js';
import type { OutFilter, OutSource } from './output/model.js';
import {
  agingSource,
  checkSource,
  ledgerSource,
  taxSource,
  trialSource,
  type Translate,
} from './output/sources-books.js';
import {
  isTemplate,
  statementSource,
  templateSource,
  type Labels,
} from './output/sources-financial.js';
import type { AccountingReportService, PartyLedgerFilters } from './service.js';
import type { TaxStatementFilters } from './tax-statement.js';
import type { RunFilters } from '../financial/engine.js';
import type { RunReport, RunResult } from '../financial/runs.js';

/**
 * The output of an accounting report (Excel, CSV, PDF), the way ERPNext's report menu offers it ("Export", "Print" and the
 * PDF of the print view). `report` names the report, `filters` are the screen's own filters (the server reads every row,
 * not a page), the rest are the choices of the export dialog (`frappe/public/js/frappe/views/reports/query_report.js`,
 * `export_report()`) and of the print view (`report_print.js`).
 */
export const REPORT_KEYS = [
  'generalLedger',
  'partyLedger',
  'trialBalance',
  'agingDetail',
  'agingSummary',
  'taxStatement',
  'ledgerCheck',
  'balanceSheet',
  'profitAndLoss',
  'cashFlow',
  'tt99b01',
  'tt99b02',
  'tt99b03',
] as const;
export type ReportKey = (typeof REPORT_KEYS)[number];

export interface ReportOutputChoices {
  readonly format: 'xlsx' | 'csv' | 'pdf';
  readonly includeFilters?: boolean | undefined;
  readonly includeIndentation?: boolean | undefined;
  readonly includeHiddenColumns?: boolean | undefined;
  /** "Label: value" of each applied filter, written in the person's words by the screen (as ERPNext's `applied_filters`). */
  readonly appliedFilters?: readonly OutFilter[] | undefined;
  readonly csv?:
    | {
        readonly delimiter: string;
        readonly quoting: 0 | 1 | 2 | 3;
        readonly decimalSep: string;
      }
    | undefined;
  readonly orientation?: 'portrait' | 'landscape' | undefined;
  /** The columns a print picks; every visible column when absent. */
  readonly pick?: readonly string[] | undefined;
  /** The screen's own words for a statement's rows that are not accounts, by the server's English label. */
  readonly labels?: Labels | undefined;
  readonly method?: 'indirect' | 'direct' | undefined;
  readonly locale?: string | undefined;
  readonly typeTitle?: string | undefined;
}

export type ReportExportRequest = ReportOutputChoices & {
  readonly report: ReportKey;
  readonly filters: Record<string, unknown>;
};

export type { Translate };

export interface ReportExporter {
  /** The table of the report for the request's filters, every row. */
  source(request: ReportExportRequest, t: Translate): Promise<OutSource>;
  /** The applied filters in the person's words, for "Include filters" and a print's heading. */
  filterLines(
    request: ReportExportRequest,
    t: Translate,
  ): Promise<readonly OutFilter[]>;
}

export interface ReportExporterDeps {
  readonly service: () => AccountingReportService;
  /** Runs a statement on the account tree or a template (`ReportRunService.compute`). */
  readonly compute: (
    report: RunReport,
    template: string | undefined,
    filters: RunFilters,
  ) => Promise<RunResult>;
  /** The name of the statutory template and the seeding of the Thông tư 99 set the first time it is asked for. */
  readonly statutory: (
    report: 'b01' | 'b02' | 'b03',
    method: 'indirect' | 'direct',
  ) => Promise<string>;
}

export class AccountingReportExporter implements ReportExporter {
  constructor(private readonly deps: ReportExporterDeps) {}

  async filterLines(
    request: ReportExportRequest,
    t: Translate,
  ): Promise<readonly OutFilter[]> {
    return this.deps.service().filterLines(request.filters, t);
  }

  async source(
    request: ReportExportRequest,
    t: Translate,
  ): Promise<OutSource> {
    const book = { service: this.deps.service(), t };
    const filters = request.filters;
    switch (request.report) {
      case 'generalLedger':
        return ledgerSource(book, 'generalLedger', filters as unknown as LedgerFilters);
      case 'partyLedger':
        return ledgerSource(book, 'partyLedger', filters as unknown as PartyLedgerFilters);
      case 'trialBalance':
        return trialSource(book, filters);
      case 'agingDetail':
      case 'agingSummary':
        return agingSource(book, request.report, filters as unknown as AgingFilters);
      case 'taxStatement':
        return taxSource(book, filters as unknown as TaxStatementFilters);
      case 'ledgerCheck':
        return checkSource(book, filters);
      case 'balanceSheet':
      case 'profitAndLoss':
      case 'cashFlow': {
        const result = await this.deps.compute(
          request.report,
          undefined,
          filters,
        );
        if (isTemplate(result))
          throw new Error('A statement of the account tree was expected.');
        return statementSource(
          result,
          t(`accountingReports.reports.${request.report}`),
          request.labels ?? {},
          t,
        );
      }
      case 'tt99b01':
      case 'tt99b02':
      case 'tt99b03': {
        const which = request.report.slice(4) as 'b01' | 'b02' | 'b03';
        const name = await this.deps.statutory(which, request.method ?? 'indirect');
        const result = await this.deps.compute(
          'financialStatement',
          name,
          filters,
        );
        if (!isTemplate(result))
          throw new Error('A template statement was expected.');
        return templateSource(
          result,
          t(`accountingReports.reports.${request.report}`),
          request.labels ?? {},
          t,
        );
      }
    }
  }
}
