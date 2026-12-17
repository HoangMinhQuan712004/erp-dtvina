import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { parseAgeingRange } from '../settings.js';
import {
  agingDetail,
  agingSummary,
  type AgingDetail,
  type AgingFilters,
  type AgingPage,
  type AgingSummary,
} from './aging.js';
import {
  generalLedger,
  type LedgerFilters,
  type LedgerPageInput,
  type LedgerResult,
  type LedgerSort,
} from './general-ledger.js';
import {
  ledgerCheck,
  type LedgerCheck,
  type LedgerCheckFilters,
} from './ledger-check.js';
import {
  reportContext,
  loadAccounts,
  fiscalYearAt,
  type FiscalYear,
  type ReportContext,
  str,
  rowsOf,
  type Row,
} from './shared.js';
import {
  taxStatement,
  type TaxStatement,
  type TaxStatementFilters,
} from './tax-statement.js';
import {
  dimensionFiltersOf,
  type DimensionFilters,
} from './dimension-filter.js';
import {
  trialBalance,
  type TrialBalanceInput,
  type TrialBalanceResult,
} from './trial-balance.js';
import { companyToday } from '../company-today.js';
import { appliedFilterLines } from './output/filter-lines.js';
import { FX_FORMS } from './fx-book-sheet.js';
import {
  fxBookContext,
  fxBookKeys,
  readFxBook,
  type FxBook,
  type FxBookFilters,
  type FxBookKey,
  type FxBookKind,
} from './fx-books.js';
import type { OutFilter } from './output/model.js';

export interface PartyLedgerFilters extends DimensionFilters {
  readonly partyType: 'customer' | 'supplier';
  readonly from: string;
  readonly to: string;
  readonly parties?: readonly string[] | undefined;
  /** The party accounts; the receivable (customer) or payable (supplier) accounts when absent. */
  readonly accounts?: readonly string[] | undefined;
  readonly costCenters?: readonly string[] | undefined;
  readonly voucher?: string | undefined;
  readonly showCancelled?: boolean | undefined;
  readonly showOpeningEntries?: boolean | undefined;
}

export interface ReportDefaults {
  readonly ageingRanges: readonly number[];
  readonly fiscalYear: FiscalYear | null;
  readonly currency: string;
}

/**
 * The accounting reports of stage 1 (accounting-plan.md, B9): one method for each report, each a read of the ledgers that answers
 * the figures of its screen. Authorization is the route's (`accounting.reports` view); a report reads every line, whatever
 * the scope of the voucher it came from, and the screen opens the voucher only as far as the viewer's own scope allows.
 */
export class AccountingReportService {
  constructor(private readonly database: () => DatabaseConnection) {}

  /** The read context the report sources of `output/` read through. */
  context(): Promise<ReportContext> {
    return reportContext(this.database());
  }

  /** What a screen shows before the person chooses anything. */
  async defaults(): Promise<ReportDefaults> {
    const ctx = await this.context();
    const settings: Row | undefined = (
      await rowsOf(
        ctx.knex('account_settings').select('default_ageing_range').limit(1),
      )
    )[0];
    const company: Row | undefined = (
      await rowsOf(ctx.knex('companies').select('default_currency').limit(1))
    )[0];
    const today = companyToday();
    return {
      ageingRanges: parseAgeingRange(str(settings?.default_ageing_range ?? '')),
      fiscalYear: await fiscalYearAt(ctx, today),
      currency: str(company?.default_currency ?? 'VND'),
    };
  }

  async generalLedger(input: LedgerPageInput): Promise<LedgerResult> {
    return generalLedger(await this.context(), input);
  }

  /** "Sổ chi tiết công nợ": the ledger of the party accounts, grouped by party. */
  async partyLedger(
    filters: PartyLedgerFilters,
    page: {
      cursor?: string | undefined;
      page?: number | undefined;
      limit?: number | undefined;
      skipCount?: boolean | undefined;
      sort?: LedgerSort | undefined;
    } = {},
  ): Promise<LedgerResult> {
    const ctx = await this.context();
    const type = filters.partyType === 'customer' ? 'receivable' : 'payable';
    const accounts = filters.accounts?.length
      ? [...filters.accounts]
      : (await loadAccounts(ctx))
          .filter((node) => node.accountType === type && !node.isGroup)
          .map((node) => node.id);
    if (!accounts.length)
      return {
        from: filters.from,
        to: filters.to,
        groupBy: 'party',
        openingCounted: true,
        summary: {
          opening: { debit: 0, credit: 0 },
          total: { debit: 0, credit: 0 },
          closing: { debit: 0, credit: 0 },
        },
        groups: [],
        rows: [],
        nextCursor: null,
        prevCursor: null,
        page: 1,
        total: 0,
        totalCapped: false,
        sort: null,
      };
    const ledger: LedgerFilters = {
      from: filters.from,
      to: filters.to,
      accounts,
      partyType: filters.partyType,
      ...(filters.parties?.length ? { parties: filters.parties } : {}),
      ...(filters.costCenters?.length
        ? { costCenters: filters.costCenters }
        : {}),
      ...(filters.voucher ? { voucher: filters.voucher } : {}),
      ...dimensionFiltersOf(filters),
      groupBy: 'party',
      showCancelled: filters.showCancelled === true,
      showOpeningEntries: filters.showOpeningEntries === true,
    };
    return generalLedger(ctx, { filters: ledger, ...page });
  }

  /** The filters of a report as an export or a print writes them above the table (`output/filter-lines.ts`). */
  async filterLines(
    filters: Readonly<Record<string, unknown>>,
    t: (key: string, variables?: Record<string, string>) => string,
  ): Promise<OutFilter[]> {
    return appliedFilterLines(await this.context(), filters, t);
  }

  /** The books in a foreign currency of the period, and one of them (`page`, from 1). */
  async foreignBooks(
    kind: FxBookKind,
    filters: FxBookFilters,
    page = 1,
  ): Promise<{
    readonly form: { readonly code: string; readonly discount: boolean };
    readonly companyCurrency: string;
    readonly books: readonly FxBookKey[];
    readonly book: FxBook | null;
  }> {
    const ctx = await this.context();
    const { framework, companyCurrency } = await fxBookContext(ctx);
    const books = await fxBookKeys(ctx, kind, filters);
    const key = books[Math.min(page, books.length) - 1];
    const { code, discount } = FX_FORMS[framework][kind];
    return {
      form: { code, discount },
      companyCurrency,
      books,
      book: key ? await readFxBook(ctx, key, filters) : null,
    };
  }

  async trialBalance(input: TrialBalanceInput): Promise<TrialBalanceResult> {
    return trialBalance(await this.context(), input);
  }

  async agingDetail(
    filters: AgingFilters,
    page?: AgingPage,
  ): Promise<AgingDetail> {
    return agingDetail(await this.context(), filters, page);
  }

  async agingSummary(
    filters: AgingFilters,
    page?: AgingPage,
  ): Promise<AgingSummary> {
    return agingSummary(await this.context(), filters, page);
  }

  async taxStatement(
    filters: TaxStatementFilters,
    page?: { page?: number; limit?: number; unlimited?: boolean },
  ): Promise<TaxStatement> {
    return taxStatement(await this.context(), filters, page);
  }

  async ledgerCheck(
    filters: LedgerCheckFilters,
    page?: { offset?: number; limit?: number; unlimited?: boolean },
  ): Promise<LedgerCheck> {
    return ledgerCheck(await this.context(), filters, page);
  }
}

export const accountingReportServiceToken: ServiceToken<AccountingReportService> =
  createServiceToken<AccountingReportService>('erp2.accounting-reports');
