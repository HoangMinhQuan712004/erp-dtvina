import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';
import type { z } from 'zod';

import {
  money,
  rowsOf,
  str,
  type AccountNode,
  type ReportContext,
} from '../reports/shared.js';
import type { DimensionFilters } from '../reports/dimension-filter.js';
import {
  readBalances,
  type BalanceResult,
  type Bucket,
  type PcvEntries,
} from './read-balances.js';
import type { StatementContext } from './statements.js';

/**
 * The register of custom sources (docs/design/accounting-fields/gd2-bao-cao.md 5.4): ERPNext's "Custom API" calls a Python function
 * by its dotted path; this application does not run a function a user names. A source is TypeScript registered here under a name
 * with a prefix (`tt99.partyBalance`), a schema for its parameters (checked when a template is saved and when it runs), a function
 * that gives one value for each column of the run, and a drill. A source only reads, through {@link RunEnv}: it is handed no SQL of
 * its own and the number of statements it makes does not grow with the rows it returns.
 */
export interface EngineColumn {
  readonly key: string;
  readonly label: string;
  /** `main` is the period or the date asked for, `compare` the one it is set against, `period` one of a list of periods. */
  readonly role: 'main' | 'compare' | 'period';
  readonly from: string;
  readonly to: string;
  /** The first day of the fiscal year `to` falls in (accumulated movement starts there). */
  readonly toYearStart: string;
  /** The first day of the fiscal year of the whole range, and its last day (what the unclosed profit reads from). */
  readonly rangeStart: string;
}

export interface SourceDetail {
  readonly kind: string;
  readonly id?: string;
  readonly label: string;
  readonly amount: number;
}

export interface SourceValue {
  readonly value: number;
  readonly details?: readonly SourceDetail[];
}

export interface SourceDrill {
  readonly screen: 'aging' | 'generalLedger' | 'partyLedger' | 'journalList';
  readonly filters: Record<string, unknown>;
}

export interface CustomSource<P = unknown> {
  readonly name: string;
  readonly schema: z.ZodType<P>;
  /** One value for each column key. */
  compute(
    env: RunEnv,
    params: P,
  ): Promise<Readonly<Record<string, SourceValue>>>;
  /**
   * Called for every row of the run before the first row is computed, so a source can tell what it will read and have it read in one
   * statement for all the rows (`movement-batch.ts`). Never reads.
   */
  plan?(env: RunEnv, params: P): void;
  /**
   * Called for every row once every row has been planned: starts, without waiting, the statements the source will ask for, so the
   * statements of a run go to the database together (B16 part 2, step 0.2). The answer comes from the same memo, through `compute`.
   */
  start?(env: RunEnv, params: P): void;
  drill?(params: P, column: EngineColumn): SourceDrill | null;
}

export interface SourceRegistry {
  add(source: CustomSource<never>): () => void;
  get(name: string): CustomSource<unknown> | undefined;
  has(name: string): boolean;
  names(): string[];
}

export function createSourceRegistry(): SourceRegistry {
  const sources = new Map<string, CustomSource<unknown>>();
  return {
    add(source) {
      sources.set(source.name, source);
      return () => {
        sources.delete(source.name);
      };
    },
    get: (name) => sources.get(name),
    has: (name) => sources.has(name),
    names: () => [...sources.keys()].sort(),
  };
}

export const reportSourceRegistryToken: ServiceToken<SourceRegistry> =
  createServiceToken<SourceRegistry>('erp2.accounting-report-sources');

/** The category of each account: its own, else the nearest ancestor's (gd2-bao-cao.md 5.3: inherited when read, never written). */
export async function loadCategories(
  ctx: ReportContext,
  accounts: readonly AccountNode[],
): Promise<Map<string, string | null>> {
  const own = new Map<string, string | null>();
  for (const row of await rowsOf(
    ctx.knex('accounts').select('id', 'account_category'),
  ))
    own.set(
      str(row.id),
      row.account_category ? str(row.account_category) : null,
    );
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const out = new Map<string, string | null>();
  for (const account of accounts) {
    let found: string | null = null;
    for (
      let at: AccountNode | undefined = account;
      at;
      at = at.parent ? byId.get(at.parent) : undefined
    ) {
      const category = own.get(at.id);
      if (category) {
        found = category;
        break;
      }
    }
    out.set(account.id, found);
  }
  return out;
}

export interface RunFilterState {
  readonly dimensions: DimensionFilters;
  readonly costCenters: readonly string[] | undefined;
}

/**
 * What a run shares between its rows and its sources: the account tree and the categories, read once, and a memo of the statements
 * (a source asks for "the closing balances of every account" and gets one statement however many rows ask).
 */
export class RunEnv {
  private readonly memo = new Map<string, Promise<unknown>>();
  /** The number of statements the run has made (the performance test counts them). */
  statements = 0;
  /** The accounts a term line could not place for lack of data (account id → amount): the screen warns about them (main column only). */
  readonly termWarnings = new Map<string, number>();
  /** The accounts that need a classification the company has not given (account id → reason and amount): the screen warns about them. */
  readonly classWarnings = new Map<
    string,
    {
      reason: 'cashFlowRole' | 'borrowingCost' | 'investmentProperty' | 'exchangeDifferenceOpen';
      amount: number;
    }
  >();
  /**
   * Set for the Circular 99 cash flow statements (B03): a voucher flagged as an opening one and dated inside the period is part of the
   * opening cash and is no cash flow, so an opening balance counts it and a movement leaves it out.
   */
  cashFlow = false;

  constructor(
    readonly ctx: ReportContext,
    readonly scope: StatementContext,
    readonly columns: readonly EngineColumn[],
    readonly categories: ReadonlyMap<string, string | null>,
    /** The result of the template run by name, for a source that reads another template (profit before tax). */
    readonly otherTemplate: (
      name: string,
    ) => Promise<Readonly<Record<string, number>>>,
  ) {}

  get accounts(): readonly AccountNode[] {
    return this.scope.accounts;
  }

  get precision(): number {
    return this.scope.precision;
  }

  private readonly plans = new Map<string, Map<string, unknown>>();

  /** What the rows of the run have said they will read, by kind (see {@link CustomSource.plan}). */
  planned<T>(kind: string): Map<string, T> {
    let found = this.plans.get(kind);
    if (!found) {
      found = new Map();
      this.plans.set(kind, found);
    }
    return found as Map<string, T>;
  }

  once<T>(key: string, make: () => Promise<T>): Promise<T> {
    let found = this.memo.get(key) as Promise<T> | undefined;
    if (!found) {
      found = make();
      this.memo.set(key, found);
    }
    return found;
  }

  /** The ledger accounts (not groups) of the categories, the ones that inherit from a group included. */
  leavesOf(names: readonly string[]): AccountNode[] {
    const wanted = new Set(names);
    return this.accounts.filter(
      (account) =>
        !account.isGroup && wanted.has(this.categories.get(account.id) ?? ''),
    );
  }

  /** One statement for the balances of every column: net of debit minus credit by account, by `bucketKey(column)`. */
  async balances(
    kind: 'closing' | 'opening' | 'movement' | 'movementAccumulated',
    pcv: PcvEntries,
    columns: readonly EngineColumn[] = this.columns,
  ): Promise<BalanceResult> {
    // The balances at a day are read for every column of the run once: a row that asks for the main column only takes them from there
    // (a movement is not shared this way, its compare column would widen the range the statement reads).
    if (
      columns !== this.columns &&
      (kind === 'closing' || kind === 'opening') &&
      columns.every((column) =>
        this.columns.some(
          (own) =>
            own.key === column.key &&
            own.from === column.from &&
            own.to === column.to,
        ),
      )
    )
      return this.balances(kind, pcv);
    return this.once(
      `balances:${kind}:${pcv}:${columns.map((c) => c.key).join(',')}`,
      async () => {
        this.statements += 2;
        const buckets: Bucket[] = columns.map((column) => ({
          key: column.key,
          from:
            kind === 'closing' || kind === 'opening'
              ? null
              : kind === 'movement'
                ? column.from
                : column.toYearStart,
          to: kind === 'opening' ? dayBefore(column.from) : column.to,
          ...(this.cashFlow && kind === 'opening'
            ? { openingEntries: { from: column.from, to: column.to } }
            : {}),
          ...(this.cashFlow && kind !== 'closing' && kind !== 'opening'
            ? { excludeOpening: true }
            : {}),
        }));
        const lastTo = columns.reduce(
          (latest, column) => (column.to > latest ? column.to : latest),
          columns[0]?.to ?? '',
        );
        return readBalances(this.ctx, {
          buckets,
          closingBefore:
            kind === 'movement' || kind === 'movementAccumulated'
              ? null
              : lastTo,
          pcvEntries: pcv,
          costCenters: this.scope.costCenters,
          dimensions: this.scope.dimensions,
          book: this.scope.book,
        });
      },
    );
  }

  /** The value a net balance has to be shown at: rounded to the currency. */
  round(value: number): number {
    return money(value);
  }
}

export function dayBefore(date: string): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - 1);
  return at.toISOString().slice(0, 10);
}
