import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import {
  receiptCall,
  replayReceipt,
  runReceipt,
  type OperationReceipt,
} from '../shared/operation-receipt.js';
import { AccountingError } from './errors.js';
import { fiscalYearName, fullYearEnd } from './fiscal-year.js';
import { FRAMEWORK_CHART_KEY } from './framework.js';
import { dateText, flag } from './records.js';
import type { AccountingService } from './service.js';

/**
 * The first setup of a new installation, done by one administrator from the home page: the declaration (company name, tax
 * code, accounting regime, first day of the fiscal year) and the "Bắt đầu sử dụng" list of five things to do after it
 * (.agents/rules/accounting.md, "Thiết lập ban đầu"). Nothing about it is remembered on the browser: whether the
 * declaration is done is read from the accounts and fiscal years themselves, so an installation that already has both never
 * sees it, and a declaration that broke half way continues where it stopped.
 */

/** The name the migration gives the one company; the form shows it as empty. */
const DEFAULT_COMPANY_NAME = 'Công ty';

/** Circular 99/2025 applies to fiscal years that start on or after this day. */
export const TT99_FIRST_DAY = '2026-01-01';

export interface SetupDeclaration {
  readonly companyName: string;
  readonly taxId?: string | null;
  /** The chart to load; not read when a chart is already loaded. */
  readonly chart?: string | null;
  /** The first day of the first fiscal year; not read when a fiscal year exists. */
  readonly fiscalYearStart?: string | null;
}

export interface SetupGuideItems {
  readonly bankAccount: boolean;
  readonly customers: boolean;
  readonly suppliers: boolean;
  readonly warehouses: boolean;
  readonly items: boolean;
  readonly openingBalances: boolean;
  readonly users: boolean;
}

export interface SetupStatus {
  /** A chart of accounts and a fiscal year both exist. */
  readonly declared: boolean;
  readonly company: { readonly name: string; readonly taxId: string | null };
  /** `key` is null for a chart loaded from a file. */
  readonly chart: { readonly loaded: boolean; readonly key: string | null };
  readonly fiscalYear: { readonly start: string } | null;
  /** The list of things to do; null until declared. `items` is null once it is hidden: nothing is looked up then. */
  readonly guide: {
    readonly hidden: boolean;
    readonly items: SetupGuideItems | null;
  } | null;
}

export interface SetupServiceDeps {
  readonly connection: () => DatabaseConnection;
  readonly accounting: AccountingService;
  readonly documents: DocumentService;
}

/** `YYYY-MM-DD` of a day that exists. */
function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}

export class SetupService {
  constructor(private readonly deps: SetupServiceDeps) {}

  /** A handful of one-row reads on indexed tables; the home page asks it once. */
  async status(): Promise<SetupStatus> {
    const connection = this.deps.connection();
    const company = await connection.query
      .selectFrom('companies')
      .select(['companyName', 'taxId', 'chartOfAccounts'])
      .where('id', '=', 'main')
      .executeTakeFirst<{
        companyName: string;
        taxId: string | null;
        chartOfAccounts: string | null;
      }>();
    const loaded = await this.exists('accounts');
    const year = await this.firstYear();
    const declared = loaded && year !== null;
    const name = company?.companyName ?? '';
    return {
      declared,
      company: {
        name: name === DEFAULT_COMPANY_NAME ? '' : name,
        taxId: company?.taxId ?? null,
      },
      chart: {
        loaded,
        key: loaded ? (company?.chartOfAccounts ?? null) : null,
      },
      fiscalYear: year,
      guide: declared ? await this.guide() : null,
    };
  }

  /**
   * Saves the company, loads the chart and makes the first fiscal year. Each step writes in its own transaction through the
   * service that owns it (its checks and its audit row), and is left out when what it makes is already there: a retry after a
   * failure does only the rest, and a loaded chart is never loaded again. The receipt answers a repeat of a request that
   * succeeded.
   */
  async declare(
    caller: DocumentCaller,
    input: SetupDeclaration,
    receipt?: OperationReceipt,
  ): Promise<SetupStatus> {
    const connection = this.deps.connection();
    const call = receiptCall(receipt, { operation: 'setup.declare', input });
    const prior = await replayReceipt<SetupStatus>(connection, call);
    if (prior) return prior.data;

    const before = await this.status();
    if (!before.declared) {
      const companyName = input.companyName.trim();
      if (!companyName)
        throw new AccountingError(
          'ACCOUNTING_SETUP_COMPANY_NAME',
          'The company needs a name.',
          'companyName',
        );
      const chart = before.chart.loaded ? before.chart.key : input.chart;
      if (
        !before.chart.loaded &&
        !Object.values(FRAMEWORK_CHART_KEY).includes(chart ?? '')
      )
        throw new AccountingError(
          'ACCOUNTING_SETUP_CHART',
          'Choose the accounting regime.',
          'chart',
        );
      const start = input.fiscalYearStart ?? '';
      if (!before.fiscalYear) {
        if (!isDay(start))
          throw new AccountingError(
            'ACCOUNTING_SETUP_START',
            'Give the first day of the fiscal year.',
            'fiscalYearStart',
          );
        if (chart === FRAMEWORK_CHART_KEY.tt99 && start < TT99_FIRST_DAY)
          throw new AccountingError(
            'ACCOUNTING_SETUP_TT99_START',
            'Circular 99/2025 applies to fiscal years that start on or after 2026-01-01.',
            'fiscalYearStart',
          );
      }

      // The company first: the loader names the root cost centre after it.
      await this.deps.accounting.updateCompany(caller.userId, {
        companyName,
        taxId: input.taxId?.trim() || null,
      });
      if (!before.chart.loaded)
        await this.deps.accounting.loadTemplate(caller.userId, chart as string);
      if (!before.fiscalYear) await this.makeYear(caller, start);
    }

    // Read before the receipt's transaction opens: SQLite holds one connection.
    const after = await this.status();
    return runReceipt(connection, call, () => Promise.resolve(after));
  }

  /** Hides the "Bắt đầu sử dụng" block for everyone, for good. */
  async hideGuide(userId: string): Promise<void> {
    await this.deps
      .connection()
      .query.updateTable('systemSettings')
      .set({
        setupGuideHidden: true,
        updatedById: userId,
        updatedAt: new Date(),
      })
      .where('id', '=', 'main')
      .execute();
  }

  private async makeYear(caller: DocumentCaller, start: string): Promise<void> {
    const end = fullYearEnd(start);
    try {
      await this.deps.documents.create(caller, 'fiscalYear', {
        values: {
          name: fiscalYearName(start, end),
          yearStartDate: start,
          yearEndDate: end,
        },
      });
    } catch (error) {
      // Two requests at once: the other one made it.
      if (!(await this.firstYear())) throw error;
    }
  }

  private async firstYear(): Promise<{ start: string } | null> {
    const row = await this.deps
      .connection()
      .query.selectFrom('fiscalYears')
      .select(['yearStartDate'])
      .orderBy('yearStartDate')
      .limit(1)
      .executeTakeFirst<{ yearStartDate: unknown }>();
    return row ? { start: dateText(row.yearStartDate) ?? '' } : null;
  }

  private async exists(
    table: string,
    where: readonly (readonly [string, string, unknown])[] = [],
  ): Promise<boolean> {
    let query = this.deps.connection().query.selectFrom(table).select(['id']);
    for (const [column, operator, value] of where)
      query = query.where(column, operator as '=', value as string);
    return Boolean(await query.limit(1).executeTakeFirst());
  }

  private async guide(): Promise<NonNullable<SetupStatus['guide']>> {
    const settings = await this.deps
      .connection()
      .query.selectFrom('systemSettings')
      .select(['setupGuideHidden'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ setupGuideHidden: unknown }>();
    if (flag(settings?.setupGuideHidden)) return { hidden: true, items: null };
    // What a migration or the chart loader makes by itself (the root warehouse) has no creator and does not count.
    const typed = [['createdById', 'is not', null]] as const;
    const live = ['status', '!=', 'cancelled'] as const;
    const [
      bankAccount,
      customers,
      suppliers,
      warehouses,
      items,
      openingSales,
      openingPurchase,
      openingJournal,
      openingAsset,
      people,
      invitation,
    ] = await Promise.all([
      this.exists('bankAccounts', typed),
      this.exists('customers', typed),
      this.exists('suppliers', typed),
      this.exists('warehouses', typed),
      this.exists('items', typed),
      this.exists('salesInvoices', [['isOpening', '=', true], live]),
      this.exists('purchaseInvoices', [['isOpening', '=', true], live]),
      this.exists('journalEntries', [
        ['voucherType', '=', 'openingEntry'],
        live,
      ]),
      this.exists('assets', [['assetType', '=', 'existingAsset'], live]),
      this.deps
        .connection()
        .query.selectFrom('user')
        .select(['id'])
        .limit(2)
        .execute(),
      this.exists('userInvitations'),
    ]);
    return {
      hidden: false,
      items: {
        bankAccount,
        customers,
        suppliers,
        warehouses,
        items,
        openingBalances:
          openingSales || openingPurchase || openingJournal || openingAsset,
        users: people.length > 1 || invitation,
      },
    };
  }
}
