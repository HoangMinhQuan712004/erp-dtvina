import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRegistry } from '../../documents/registry.js';
import { GROSS_NET_TEMPLATE } from '../financial/gross-net-template.js';
import type { BudgetReportFilters } from '../budget-report.js';
import type { AgingFilters } from './aging.js';
import type { DayBookFilters, InvalidEntriesFilters } from './audit-books.js';
import type {
  DimensionBalanceFilters,
  PartySummaryFilters,
  ProfitabilityFilters,
} from './analysis-b16.js';
import type { DepreciationLedgerFilters } from './assets.js';
import type { VatInput } from './vat-return.js';
import {
  dayBookSource,
  dimensionBalanceSource,
  invalidEntriesSource,
  partySummarySource,
  profitabilitySource,
  ratiosSource,
  vatReturnSource,
  voucherBalanceSource,
} from './output/sources-analysis.js';
import {
  assetBalancesSource,
  assetLedgerSource,
  assetRegisterSource,
  bankReconciliationSource,
  budgetSource,
} from './output/sources-other.js';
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
import type { ReportContext } from './shared.js';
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
  'grossNet',
  'financialStatement',
  'dayBook',
  'voucherBalance',
  'invalidEntries',
  'partySummary',
  'profitability',
  'dimensionBalance',
  'ratios',
  'vatReturn',
  'budgetVariance',
  'bankReconciliation',
  'assetRegister',
  'assetDepreciationLedger',
  'assetBalances',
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
  /** The connection the bank and budget reports read through. */
  readonly connection: () => DatabaseConnection;
  readonly registry: () => DocumentRegistry;
  /** The accounting document types that write the ledger (for the invalid entries check). */
  readonly ledgerTypes: () => readonly { key: string; collection: string }[];
}

export class AccountingReportExporter implements ReportExporter {
  constructor(private readonly deps: ReportExporterDeps) {}

  async filterLines(
    request: ReportExportRequest,
    t: Translate,
  ): Promise<readonly OutFilter[]> {
    return this.deps.service().filterLines(request.filters, t);
  }

  private async analysis(
    request: ReportExportRequest,
    t: Translate,
  ): Promise<{ ctx: ReportContext; t: Translate; labels: Labels }> {
    return {
      ctx: await this.deps.service().context(),
      t,
      labels: request.labels ?? {},
    };
  }

  async source(request: ReportExportRequest, t: Translate): Promise<OutSource> {
    const book = { service: this.deps.service(), t };
    const filters = request.filters;
    switch (request.report) {
      case 'generalLedger':
        return ledgerSource(
          book,
          'generalLedger',
          filters as unknown as LedgerFilters,
        );
      case 'partyLedger':
        return ledgerSource(
          book,
          'partyLedger',
          filters as unknown as PartyLedgerFilters,
        );
      case 'trialBalance':
        return trialSource(book, filters);
      case 'agingDetail':
      case 'agingSummary':
        return agingSource(
          book,
          request.report,
          filters as unknown as AgingFilters,
        );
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
      case 'grossNet': {
        // The seeded template of the profit and loss run on the form of B02 (seeded with the Thông tư 99 set).
        await this.deps.statutory('b02', 'indirect');
        const result = await this.deps.compute(
          'financialStatement',
          GROSS_NET_TEMPLATE.templateName,
          filters,
        );
        if (!isTemplate(result))
          throw new Error('A template statement was expected.');
        return templateSource(
          result,
          t('accountingReports.reports.grossNet'),
          request.labels ?? {},
          t,
        );
      }
      case 'financialStatement': {
        // A statement run on a template of the engine (`report_template`): the template is named in the filters.
        const { template, ...rest } = filters as { template: string } & Record<string, unknown>;
        const result = await this.deps.compute('financialStatement', template, rest);
        if (!isTemplate(result))
          throw new Error('A template statement was expected.');
        return templateSource(result, result.template.name, request.labels ?? {}, t);
      }
      case 'dayBook':
        return dayBookSource(
          await this.analysis(request, t),
          filters as unknown as DayBookFilters,
        );
      case 'voucherBalance':
        return voucherBalanceSource(await this.analysis(request, t), filters);
      case 'invalidEntries':
        return invalidEntriesSource(
          await this.analysis(request, t),
          this.deps.ledgerTypes(),
          filters as unknown as InvalidEntriesFilters,
        );
      case 'partySummary':
        return partySummarySource(
          await this.analysis(request, t),
          filters as unknown as PartySummaryFilters,
        );
      case 'profitability':
        return profitabilitySource(
          await this.analysis(request, t),
          filters as unknown as ProfitabilityFilters,
        );
      case 'dimensionBalance':
        return dimensionBalanceSource(
          await this.analysis(request, t),
          filters as unknown as DimensionBalanceFilters,
        );
      case 'ratios':
        return ratiosSource(
          await this.analysis(request, t),
          async (report, statement) => {
            const name = await this.deps.statutory(report, 'indirect');
            return (await this.deps.compute(
              'financialStatement',
              name,
              statement,
            )) as never;
          },
          filters as unknown as {
            fromFiscalYear: string;
            toFiscalYear: string;
          },
        );
      case 'vatReturn':
        return vatReturnSource(
          await this.analysis(request, t),
          filters as unknown as VatInput,
        );
      case 'budgetVariance':
        return budgetSource(
          this.deps.connection(),
          this.deps.registry(),
          t,
          request.labels ?? {},
          filters as unknown as Omit<BudgetReportFilters, 'limit' | 'offset'>,
        );
      case 'bankReconciliation':
        return bankReconciliationSource(
          this.deps.connection(),
          t,
          request.labels ?? {},
          filters as unknown as { account: string; reportDate: string },
        );
      case 'assetRegister':
        return assetRegisterSource(
          await this.deps.service().context(),
          t,
          filters,
        );
      case 'assetDepreciationLedger':
        return assetLedgerSource(
          await this.deps.service().context(),
          t,
          filters as unknown as DepreciationLedgerFilters,
        );
      case 'assetBalances':
        return assetBalancesSource(
          await this.deps.service().context(),
          t,
          filters,
        );
      case 'tt99b01':
      case 'tt99b02':
      case 'tt99b03': {
        const which = request.report.slice(4) as 'b01' | 'b02' | 'b03';
        const name = await this.deps.statutory(
          which,
          request.method ?? 'indirect',
        );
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
