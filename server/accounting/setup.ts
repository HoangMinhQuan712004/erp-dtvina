import {
  installCommonMasters,
  installCompanyMasters,
} from '../catalogs/default-masters/install.js';
import type { DatabaseConnection } from '@nocobase/db';

import {
  TOTAL_CAP,
  type DocumentCaller,
  type DocumentService,
} from '../documents/service.js';
import {
  receiptCall,
  replayReceipt,
  runReceipt,
  type OperationReceipt,
} from '../shared/operation-receipt.js';
import { companyToday } from './company-today.js';
import { AccountingError } from './errors.js';
import { fiscalYearName, fullYearEnd } from './fiscal-year.js';
import { FRAMEWORK_CHART_KEY } from './framework.js';
import { dateText } from './records.js';
import { writeDefaultMethod } from '../stock/context.js';
import type { AccountingService } from './service.js';

/**
 * The first setup of a new installation, done by one administrator from the home page: the declaration (company name, tax
 * code, accounting regime, first day of the fiscal year) and the seven steps of "Thiết lập ban đầu" after it
 * (.agents/rules/accounting.md, "Thiết lập ban đầu"). Nothing about it is remembered on the browser: whether the
 * declaration is done is read from the accounts and fiscal years themselves, so an installation that already has both never
 * sees it, and a declaration that broke half way continues where it stopped. What a person chose (put it off, skip a step)
 * and that it is over are kept on `systemSettings`, one answer for the whole application.
 */

/** The name the migration gives the one company; the form shows it as empty. */
const DEFAULT_COMPANY_NAME = 'Công ty';

/** Circular 99/2025 applies to fiscal years that start on or after this day. */
export const TT99_FIRST_DAY = '2026-01-01';

export interface SetupDeclaration {
  readonly companyName: string;
  readonly taxId?: string | null;
  /** The address the prints put under the company's name (the setup of Loại công ty asks it). */
  readonly address?: string | null;
  /** The chart to load; not read when a chart is already loaded. */
  readonly chart?: string | null;
  /** The first day of the first fiscal year; not read when a fiscal year exists. */
  readonly fiscalYearStart?: string | null;
  /** How stock that goes out is priced; only with the stock module on, and not once stock has moved. */
  readonly valuationMethod?: SetupValuationMethod;
  readonly vatMethod?: 'deduction' | 'direct';
}

/** The methods the first setup offers, the one chosen for you first. */
export const SETUP_VALUATION_METHODS = [
  'FIFO',
  'Moving Average',
  'Weighted Average (Period)',
  'Specific Identification',
] as const;
export type SetupValuationMethod = (typeof SETUP_VALUATION_METHODS)[number];

/** The steps after the declaration, in the order shown. The company itself is the first and always done. */
export const SETUP_STEPS = [
  'bank',
  'customers',
  'suppliers',
  'stock',
  'opening',
  'users',
] as const;
export type SetupStepKey = (typeof SETUP_STEPS)[number];

export type SetupGuideState = 'open' | 'later' | 'finished';

/** `count` stops at {@link TOTAL_CAP}, as a list's total does; `capped` says there are more. */
export interface SetupStep {
  readonly key: SetupStepKey;
  readonly done: boolean;
  readonly skipped: boolean;
  readonly count: number;
  readonly capped: boolean;
}

export interface SetupStatus {
  /** A chart of accounts and a fiscal year both exist. */
  readonly declared: boolean;
  readonly company: { readonly name: string; readonly taxId: string | null };
  /** `key` is null for a chart loaded from a file. */
  readonly chart: { readonly loaded: boolean; readonly key: string | null };
  readonly fiscalYear: { readonly start: string } | null;
  /** Null until declared. `steps` is null once the setup is over: nothing is counted then. */
  readonly guide: {
    readonly state: SetupGuideState;
    readonly steps: readonly SetupStep[] | null;
  } | null;
}

export interface SetupServiceDeps {
  readonly connection: () => DatabaseConnection;
  readonly accounting: AccountingService;
  readonly documents: DocumentService;
  /**
   * With Kế toán off (.agents/rules/features.md) the books are kept underneath and nobody is asked about them: the
   * declaration is the company's name and tax code, and the chart, the fiscal year and the stock accounting are these.
   * `undefined` while Kế toán is on.
   */
  readonly unattended?: () => Promise<UnattendedBooks | undefined>;
  /** Drops what the posting service holds of the company, after the method of valuation was written. */
  readonly forget?: () => void;
}

export interface UnattendedBooks {
  /** The chart of the regime the project's configuration names. */
  readonly chart: string;
  /** Makes the fiscal year of today; nobody may create one as a document while Kế toán is off. */
  readonly openYear: (day: string) => Promise<void>;
  /** The stock accounting of a company whose chart was just loaded. */
  readonly stockDefaults: () => Promise<void>;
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
      // The steps after the declaration are the books' own (bank, opening balances): none while they are not shown.
      guide:
        declared && !(await this.deps.unattended?.())
          ? await this.guide()
          : null,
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
      const books = await this.deps.unattended?.();
      const chart = before.chart.loaded
        ? before.chart.key
        : (books?.chart ?? input.chart);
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
      if (!books && !before.fiscalYear) {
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
        ...(input.address !== undefined
          ? { address: input.address?.trim() || null }
          : {}),
        ...(input.vatMethod ? { vatMethod: input.vatMethod } : {}),
      });
      // The default masters ERPNext installs with a company (warehouses, price lists, modes of payment, departments) and the
      // common ones (units, groups, banks, payment terms, provinces); a row that exists by name is left alone. Before the chart
      // so that its masters file can point the modes of payment at accounts.
      await connection.transaction(async (tx) => {
        await installCommonMasters(tx.query);
        await installCompanyMasters(tx.query);
      });
      if (!before.chart.loaded) {
        await this.deps.accounting.loadTemplate(caller.userId, chart as string);
        // A company that already had its chart keeps the method it uses.
        await books?.stockDefaults();
      }
      // After the chart and the defaults of the books: what the person chose wins.
      const method = input.valuationMethod;
      if (method && !(await this.exists('stockLedgerEntries'))) {
        await connection.transaction((tx) => writeDefaultMethod(tx, method));
        this.deps.forget?.();
      }
      if (!before.fiscalYear) {
        if (books) await books.openYear(companyToday());
        else await this.makeYear(caller, start);
      }
    }

    // Read before the receipt's transaction opens: SQLite holds one connection.
    const after = await this.status();
    return runReceipt(connection, call, () => Promise.resolve(after));
  }

  /** "Làm sau" and "Tiếp tục thiết lập". A finished setup stays finished. */
  async setState(userId: string, state: 'open' | 'later'): Promise<void> {
    await this.deps
      .connection()
      .query.updateTable('systemSettings')
      .set({ setupState: state, updatedById: userId, updatedAt: new Date() })
      .where('id', '=', 'main')
      .where('setupState', '!=', 'finished')
      .execute();
  }

  /** "Bỏ qua bước này": the step counts as done from now on. Skipping it twice changes nothing. */
  async skip(userId: string, step: SetupStepKey): Promise<void> {
    // The list is written only if nobody changed it since it was read, so two skips at once both stay.
    for (let attempt = 0; attempt < SETUP_STEPS.length + 1; attempt += 1) {
      const { skippedText, skipped } = await this.settings();
      if (skipped.has(step)) return;
      await this.deps
        .connection()
        .query.updateTable('systemSettings')
        .set({
          setupSkippedSteps: [...skipped, step].join(','),
          updatedById: userId,
          updatedAt: new Date(),
        })
        .where('id', '=', 'main')
        .where('setupSkippedSteps', '=', skippedText)
        .execute();
    }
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

  private async settings(): Promise<{
    state: SetupGuideState;
    skippedText: string;
    skipped: Set<SetupStepKey>;
  }> {
    const row = await this.deps
      .connection()
      .query.selectFrom('systemSettings')
      .select(['setupState', 'setupSkippedSteps'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ setupState: string; setupSkippedSteps: string }>();
    const skippedText = row?.setupSkippedSteps ?? '';
    return {
      state: (row?.setupState ?? 'open') as SetupGuideState,
      skippedText,
      skipped: new Set(
        skippedText.split(',').filter(Boolean) as SetupStepKey[],
      ),
    };
  }

  private async exists(table: string): Promise<boolean> {
    const query = this.deps.connection().query.selectFrom(table).select(['id']);
    return Boolean(await query.limit(1).executeTakeFirst());
  }

  /** The rows that match, read no further than one past the cap. */
  private async count(
    table: string,
    where: readonly (readonly [string, string, unknown])[] = [],
  ): Promise<number> {
    let query = this.deps.connection().query.selectFrom(table).select(['id']);
    for (const [column, operator, value] of where)
      query = query.where(column, operator as '=', value as string);
    return (await query.limit(TOTAL_CAP + 1).execute()).length;
  }

  private async guide(): Promise<NonNullable<SetupStatus['guide']>> {
    const { state, skipped } = await this.settings();
    if (state === 'finished') return { state, steps: null };
    // What a migration or the chart loader makes by itself (the root warehouse) has no creator and does not count.
    const typed = [['createdById', 'is not', null]] as const;
    const live = ['status', '!=', 'cancelled'] as const;
    const [
      bank,
      customers,
      suppliers,
      warehouses,
      items,
      openingSales,
      openingPurchase,
      openingJournal,
      openingAsset,
      people,
      invitations,
    ] = await Promise.all([
      this.count('bankAccounts', typed),
      this.count('customers', typed),
      this.count('suppliers', typed),
      this.count('warehouses', typed),
      this.count('items', typed),
      this.count('salesInvoices', [['isOpening', '=', true], live]),
      this.count('purchaseInvoices', [['isOpening', '=', true], live]),
      this.count('journalEntries', [
        ['voucherType', '=', 'openingEntry'],
        live,
      ]),
      this.count('assets', [['assetType', '=', 'existingAsset'], live]),
      this.count('user'),
      this.count('userInvitations'),
    ]);
    const opening =
      openingSales + openingPurchase + openingJournal + openingAsset;
    const found: Record<SetupStepKey, { done: boolean; count: number }> = {
      bank: { done: bank > 0, count: bank },
      customers: { done: customers > 0, count: customers },
      suppliers: { done: suppliers > 0, count: suppliers },
      stock: { done: items > 0 && warehouses > 0, count: items },
      opening: { done: opening > 0, count: opening },
      users: { done: people > 1 || invitations > 0, count: people },
    };
    const steps = SETUP_STEPS.map((key) => ({
      key,
      done: found[key].done,
      skipped: !found[key].done && skipped.has(key),
      count: Math.min(found[key].count, TOTAL_CAP),
      capped: found[key].count > TOTAL_CAP,
    }));
    // Every step done or skipped: over for good, whatever is deleted later.
    if (steps.some((step) => !step.done && !step.skipped))
      return { state, steps };
    await this.deps
      .connection()
      .query.updateTable('systemSettings')
      .set({ setupState: 'finished' })
      .where('id', '=', 'main')
      .execute();
    return { state: 'finished', steps: null };
  }
}
