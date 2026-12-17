import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRegistry } from '../../documents/registry.js';
import type { BudgetReportFilters } from '../budget-report.js';
import type { StatutoryReport } from '../financial/template.js';
import type { AgingFilters } from './aging.js';
import { FX_FORMS, fxBookSource } from './fx-book-sheet.js';
import {
  fxBookContext,
  fxBookKeys,
  readFxBook,
  type FxBookFilters,
} from './fx-books.js';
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
import { bankReconciliationStatement } from './bank-reconciliation.js';
import type { LedgerFilters } from './general-ledger.js';
import type {
  FrameWords,
  OutCompany,
  OutFilter,
  OutSource,
} from './output/model.js';
import {
  voucherTypeName,
  agingSource,
  checkSource,
  ledgerSource,
  taxSource,
  trialSource,
  type Translate,
} from './output/sources-books.js';
import {
  formOf,
  formSpecOf,
  isTemplate,
  statementSource,
  templateSource,
  type Labels,
} from './output/sources-financial.js';
import { readCompanyRow } from '../records.js';
import {
  agingWithOriginal,
  partySummaryWithOriginal,
} from './original-export.js';
import { noteFrameworkOf, noteReportKey } from '../notes/note-types.js';
import { ReportError, type ReportContext } from './shared.js';
import type { AccountingReportService, PartyLedgerFilters } from './service.js';
import type { TaxStatementFilters } from './tax-statement.js';
import { reportLetterHead, reportLogo } from '../../print/letter-head.js';
import type { NoteView } from '../notes/note-service.js';
import { noteSource } from './output/sources-note.js';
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
  'tt99b01klt',
  'tt99b02klt',
  'tt99b03klt',
  'tt99b01a',
  'tt99b02a',
  'tt99b03a',
  'tt99b01b',
  'tt99b02b',
  'tt99b03b',
  'tt133b01a',
  'tt133b01b',
  'tt133b01klt',
  'tt133b01sn',
  'tt133b02',
  'tt133b02sn',
  'tt133b03',
  'tt133b09dnn',
  'tt133b09dnnklt',
  'tt133b09dnsn',
  'tt99b09dn',
  'tt99b09dnklt',
  'tt99b09a',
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
  'foreignPartyBook',
  'foreignPaymentBook',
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

/** The words of the common frame (signatures, tax code, unit) in the person's language. */
const frameWords = (t: Translate): FrameWords => ({
  taxId: t('accountingReports.frame.taxId'),
  unit: t('accountingReports.frame.unit'),
  madeOn: t('accountingReports.frame.madeOn'),
  preparer: t('accountingReports.frame.preparer'),
  accountant: t('accountingReports.frame.accountant'),
  director: t('accountingReports.frame.director'),
  sign: t('accountingReports.frame.sign'),
  signStamp: t('accountingReports.frame.signStamp'),
});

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
    report: StatutoryReport,
    method: 'indirect' | 'direct',
    framework?: 'tt99' | 'tt133',
  ) => Promise<string>;
  /** The connection the bank and budget reports read through. */
  readonly connection: () => DatabaseConnection;
  readonly registry: () => DocumentRegistry;
  /** The accounting document types that write the ledger (for the invalid entries check). */
  readonly ledgerTypes: () => readonly { key: string; collection: string }[];
  /** A saved Thuyết minh (B09) as the screen draws it (`NoteService.view`), so the file has the screen's figures. */
  readonly note?: ((id: string) => Promise<NoteView>) | undefined;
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

  /**
   * The source of a report. A print (PDF) carries the company's letter head for reports (`default_letter_head_report`, the one
   * `report_print.js` takes), a file does not. A print and an Excel file carry the company's logo where that letter head has no
   * picture; a CSV file holds the figures alone.
   */
  async source(request: ReportExportRequest, t: Translate): Promise<OutSource> {
    const source = await this.plainSource(request, t);
    if (request.format === 'csv') return source;
    const letterHead = await reportLetterHead(this.deps.connection());
    const logo = await reportLogo(this.deps.connection(), letterHead);
    const company = await this.company();
    return {
      ...source,
      company,
      words: frameWords(t),
      ...(logo ? { logo } : {}),
      ...(letterHead && request.format === 'pdf' ? { letterHead } : {}),
    };
  }

  /** The company lines at the top of the file: what the Company page holds; a line it has not filled is not written. */
  private async company(): Promise<OutCompany> {
    const row: Record<string, unknown> = await readCompanyRow(
      this.deps.connection(),
    ).catch((): Record<string, unknown> => ({}));
    const text = (value: unknown): string =>
      typeof value === 'string' ? value.trim() : '';
    return {
      name: text(row.companyName),
      address: text(row.address),
      taxId: text(row.taxId),
      currency: text(row.defaultCurrency) || 'VND',
    };
  }

  private async plainSource(
    request: ReportExportRequest,
    t: Translate,
  ): Promise<OutSource> {
    const book = {
      service: this.deps.service(),
      t,
      labels: request.labels ?? {},
    };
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
        return agingWithOriginal(
          book.service,
          (service) =>
            agingSource(
              { ...book, service },
              request.report as 'agingDetail' | 'agingSummary',
              filters as unknown as AgingFilters,
            ),
          t('accountingReports.columns.original'),
          request.locale,
        );
      case 'taxStatement':
        return taxSource(book, filters as unknown as TaxStatementFilters);
      case 'ledgerCheck':
        return checkSource(book, filters);
      case 'balanceSheet':
      case 'profitAndLoss':
      case 'cashFlow':
      case 'grossNet': {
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
      case 'financialStatement': {
        // A statement run on a template of the engine (`report_template`): the template is named in the filters.
        const { template, ...rest } = filters as { template: string } & Record<
          string,
          unknown
        >;
        const result = await this.deps.compute(
          'financialStatement',
          template,
          rest,
        );
        if (!isTemplate(result))
          throw new Error('A template statement was expected.');
        return templateSource(
          result,
          result.template.name,
          request.labels ?? {},
          t,
        );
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
      case 'partySummary': {
        const analysis = await this.analysis(request, t);
        const summary = filters as unknown as PartySummaryFilters;
        return partySummaryWithOriginal(
          analysis.ctx,
          summary,
          await partySummarySource(analysis, summary),
          t('accountingReports.columns.original'),
          request.locale,
        );
      }
      case 'profitability':
        return profitabilitySource(
          await this.analysis(request, t),
          filters as unknown as ProfitabilityFilters,
        );
      case 'dimensionBalance':
        return dimensionBalanceSource(
          await this.analysis(request, t),
          filters as unknown as DimensionBalanceFilters,
          this.deps.connection(),
          this.deps.registry(),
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
      case 'bankReconciliation': {
        const input = filters as unknown as {
          account: string;
          reportDate: string;
        };
        const source = await bankReconciliationSource(
          this.deps.connection(),
          t,
          request.labels ?? {},
          input,
        );
        const { foreign, accountCurrency } = await bankReconciliationStatement(
          this.deps.connection(),
          { ...input, limit: 1, offset: 0 },
        );
        // A file of an account in another currency says which one.
        return foreign
          ? { ...source, title: `${source.title} (${accountCurrency})` }
          : source;
      }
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
      case 'foreignPartyBook':
      case 'foreignPaymentBook': {
        const ctx = await this.deps.service().context();
        const kind =
          request.report === 'foreignPartyBook' ? 'party' : 'payment';
        const input = filters as unknown as FxBookFilters;
        const { framework } = await fxBookContext(ctx);
        const keys = await fxBookKeys(ctx, kind, input);
        return fxBookSource(FX_FORMS[framework][kind], async function* () {
          for (const key of keys) {
            const own = await readFxBook(ctx, key, input);
            yield {
              ...own,
              // A voucher with no words of its own is told by its kind and number, as on the screen.
              lines: own.lines.map((line) => ({
                ...line,
                remarks:
                  line.remarks ||
                  `${voucherTypeName(book, line.voucherType)} ${line.voucherNumber}`,
              })),
            };
          }
        });
      }
      case 'tt133b09dnn':
      case 'tt133b09dnnklt':
      case 'tt133b09dnsn':
      case 'tt99b09dn':
      case 'tt99b09dnklt':
      case 'tt99b09a': {
        const noteId = (filters as { noteId?: unknown }).noteId;
        if (!this.deps.note || typeof noteId !== 'string')
          throw new Error('The Thuyết minh is not available.');
        const view = await this.deps.note(noteId);
        // The file is the form the report names: a B09-DNSN is not written under the name of a B09-DNN.
        if (
          `${noteFrameworkOf(view.note.formKey)}${noteReportKey(view.note.formKey)}` !==
          request.report
        )
          throw new ReportError(
            'ACCOUNTING_REPORT_BASIS_MISMATCH',
            'The note is not of the form this report names.',
          );
        const spec = formSpecOf(request.report);
        return noteSource(
          view,
          t(`accountingReports.reports.${request.report}`),
          t,
          spec
            ? formOf(spec, { from: view.note.start, to: view.note.end })
            : undefined,
        );
      }
      case 'tt99b01':
      case 'tt99b02':
      case 'tt99b03':
      case 'tt99b01klt':
      case 'tt99b02klt':
      case 'tt99b03klt':
      case 'tt99b01a':
      case 'tt99b02a':
      case 'tt99b03a':
      case 'tt99b01b':
      case 'tt99b02b':
      case 'tt99b03b':
      case 'tt133b01a':
      case 'tt133b01b':
      case 'tt133b01klt':
      case 'tt133b01sn':
      case 'tt133b02':
      case 'tt133b02sn':
      case 'tt133b03': {
        const framework = request.report.startsWith('tt133') ? 'tt133' : 'tt99';
        const which = request.report.slice(framework.length) as StatutoryReport;
        const name = await this.deps.statutory(
          which,
          request.method ?? 'indirect',
          framework,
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
          { report: request.report, method: request.method ?? 'indirect' },
        );
      }
    }
  }
}
