/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access --
   The stock core reads the ledger with raw knex (FOR UPDATE, ON CONFLICT, keyset paging, which the typed query builder cannot say); knex rows are
   untyped, so each value is narrowed where it is read (`numberOf`, `dateText`, `String`). */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { companyToday } from '../accounting/company-today.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import type { AuditService } from '../audit/service.js';
import type { OperationReceipt } from '../shared/operation-receipt.js';
import { readStockContext, type StockContext } from './context.js';
import {
  periodBounds,
  periodOf,
  previousPeriod,
  kindOfPeriod,
  readPeriodSetup,
  type PeriodBounds,
  type PeriodKind,
  type PeriodSetup,
} from './period-calendar.js';
import { stockError } from './errors.js';
import type { StockErrorReason } from './error-reasons.js';
import { InventoryAccounts, stockGlAccounts } from './gl.js';
import { stockAccountFor } from './panels.js';
import {
  LEDGER_TABLE,
  REPOST_TABLE,
  enqueueRepost,
  instantOf,
  isValueRow,
  lockPairs,
  previousLive,
  sleRowOf,
  type SleRow,
} from './ledger.js';
import { PERIOD_METHODS, type ValuationMethod } from './methods.js';
import { PricingReader } from './pricing.js';
import { receipted } from './receipted.js';
import type { RepostService } from './repost.js';
import { flt } from './strategy.js';

/**
 * Closing the price of a period (docs/design/kho-fields/k1-phuong-phap.md 3.3, 3.6, 3.7, 4.7 last paragraph) for a company that keeps stock
 * by `perpetual`. Three methods leave an issue at a price the close replaces: `Weighted Average (Period)`, `Standard Cost` and `Book Rate`.
 * In the period they are provisional; the close of the period (a month, a quarter or a year of the company: `period-calendar.ts`) gives each issue its final price and writes the entries of the vouchers again:
 *
 * - `Weighted Average (Period)`: one price for the item over all warehouses, `(opening value + receipts value) / (opening quantity +
 *   receipts quantity)`. Receipts are what comes from outside (a purchase, a production receipt, a count that finds more, a return of sale
 *   at its rate); the two legs of a transfer are left out, since one price over all warehouses leaves a transfer value-neutral; a return of
 *   purchase counts as a receipt taken away. The value of the issues is `opening + receipts − closing quantity × price`, the rounding
 *   difference going to the last issue of the period.
 * - `Book Rate`, `Standard Cost` (S1): the factor `(actual opening + actual receipts) / (book opening + book receipts)` of the item
 *   (TT133 Điều 24 1.d); an issue's final value is its book value times the factor, the rounding difference going to the last issue.
 *
 * A close is a job: `request` makes the month `Queued`, `runPending` claims it with one conditional UPDATE (so two processes never run
 * it twice) and goes item by item; an item is done when its row in `stockValuationPeriodItems` exists, so a run that stops goes on from
 * there, and running it again changes nothing. Items are valued again pair by pair through the repost service; when all are done the
 * month is `Closed` and its days are shut to stock vouchers (`StockLedgerService.assertOpen` reads the table). A month can be opened
 * again only while the next one is not closed.
 */

export const PERIOD_TABLE = 'stock_valuation_periods';
export const PERIOD_ITEMS_TABLE = 'stock_valuation_period_items';
export const STUCK_MS = 15 * 60 * 1000;
const CLUSTER = 20;

export const PERIOD_STATUSES = [
  'Open',
  'Queued',
  'Running',
  'Closed',
  'Failed',
] as const;
export type PeriodStatus = (typeof PERIOD_STATUSES)[number];

export {
  periodBounds,
  monthOf,
  previousPeriod,
  periodOf,
  type PeriodBounds,
  type PeriodKind,
} from './period-calendar.js';

export interface PeriodView {
  readonly period: string;
  /** `month`, `quarter` or `year`: what the label is, the kind the company closes by. */
  readonly periodKind: PeriodKind;
  readonly startDate: string;
  readonly endDate: string;
  readonly status: PeriodStatus;
  readonly itemsTotal: number;
  readonly itemsDone: number;
  readonly rowsTotal: number;
  readonly provisionalValue: number;
  readonly finalValue: number;
  /** Final minus provisional: what the close changed (or will change, for a month that is open). */
  readonly valueChange: number | null;
  readonly closedById: string | null;
  readonly closedAt: string | null;
  readonly errorLog: string | null;
  /**
   * A period that is not closed yet, of a company that closes by the quarter or the year: the issue rows still at a provisional price by
   * the part of the period (the months of a quarter, the quarters of a year), and the items by method (`stock/valuation/periods`).
   */
  readonly subRows?: readonly {
    readonly period: string;
    readonly rows: number;
  }[];
  readonly methods?: Readonly<Record<string, number>>;
}

export interface Blocker {
  readonly reason: StockErrorReason;
  readonly message: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** What the close worked out for one item (also what the preview shows). */
export interface ItemPlan {
  readonly itemCode: string;
  readonly method: ValuationMethod;
  readonly openingQty: number;
  readonly openingValue: number;
  readonly receiptQty: number;
  readonly receiptValue: number;
  readonly bookOpeningValue: number;
  readonly bookReceiptValue: number;
  /** `Weighted Average (Period)`: the price of the period; 0 for the others. */
  readonly periodRate: number;
  /** `Book Rate`, `Standard Cost`: actual over book; 0 for the others. */
  readonly factor: number;
  readonly closingQty: number;
  readonly closingValue: number;
  readonly issueQty: number;
  readonly issueValueProvisional: number;
  readonly issueValueFinal: number;
  /** The issues given a final price (the legs of transfers among them), by row id. */
  readonly finals: ReadonlyMap<
    string,
    { readonly rate: number; readonly value: number }
  >;
  /** The rows of issues that change the entries (not the legs of a transfer). */
  readonly issues: readonly SleRow[];
  readonly error?: {
    readonly reason: StockErrorReason;
    readonly message: string;
  };
}

const isLeg = (row: SleRow): boolean =>
  row.recalculateRate || row.dependantSleVoucherDetailNo !== null;

function nine(value: number): number {
  return Number(value.toFixed(9));
}

async function rowsOf(
  knex: Knex,
  itemCode: string,
  bounds: PeriodBounds,
): Promise<SleRow[]> {
  const rows = (await knex(LEDGER_TABLE)
    .where({ item_code: itemCode, is_cancelled: false })
    .where('posting_date', '>=', bounds.start)
    .where('posting_date', '<=', bounds.end)
    .orderBy('posting_datetime')
    .orderBy('warehouse')
    .orderBy('seq')) as Record<string, unknown>[];
  return rows.map(sleRowOf);
}

/** The quantity and value an item has in all warehouses just before a day (`'before'`) or at the end of a day. */
async function balanceAt(
  knex: Knex,
  itemCode: string,
  at: Date,
): Promise<{ qty: number; value: number }> {
  const houses = await knex(LEDGER_TABLE)
    .where({ item_code: itemCode, is_cancelled: false })
    .where('posting_datetime', '<', at)
    .distinct('warehouse');
  let qty = 0;
  let value = 0;
  for (const house of houses) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument -- a raw knex row
    const last = await previousLive(knex, itemCode, house.warehouse, {
      postingDatetime: at,
      seq: -1,
    });
    if (!last) continue;
    qty += last.qtyAfterTransaction;
    value += last.stockValue;
  }
  return { qty, value };
}

/**
 * Works out the final price of the issues of an item in a month from the ledger alone: it writes nothing, so the preview and the close
 * run the same figures.
 */
export async function planItem(
  knex: Knex,
  context: StockContext,
  reader: PricingReader,
  itemCode: string,
  method: ValuationMethod,
  bounds: PeriodBounds,
): Promise<ItemPlan> {
  const money = context.precision.money;
  const rows = await rowsOf(knex, itemCode, bounds);
  const opening = await balanceAt(
    knex,
    itemCode,
    instantOf(bounds.start, '00:00:00'),
  );
  const closing = await balanceAt(
    knex,
    itemCode,
    instantOf(bounds.nextStart, '00:00:00'),
  );
  const kind = method === 'Book Rate' ? 'book' : 'standard';
  const byBook = method === 'Book Rate' || method === 'Standard Cost';

  let receiptQty = 0;
  let receiptValue = 0;
  let bookReceiptValue = 0;
  const bookOf = async (row: SleRow): Promise<number> =>
    row.bookValueDifference ??
    flt(
      row.actualQty *
        (await reader.requireRate(itemCode, kind, row.postingDate)),
      money,
    );
  const toRate: SleRow[] = [];
  for (const row of rows) {
    // A change of value (an invoice at another price, a late cost) is value received in the period and no quantity. A company that
    // counts at the end of the period entered all of it, whether or not a row of stock could hold it.
    if (isValueRow(row)) {
      receiptValue += context.company.perpetual
        ? row.stockValueDifference
        : (row.valueAdjustment as number);
      continue;
    }
    if (isLeg(row)) {
      if (row.actualQty < 0 && row.outgoingRate <= 0) toRate.push(row);
      continue;
    }
    if (row.actualQty > 0) {
      receiptQty += row.actualQty;
      receiptValue += flt(row.actualQty * row.incomingRate, money);
      if (byBook) bookReceiptValue += await bookOf(row);
    } else if (row.outgoingRate > 0) {
      // A return of purchase: a receipt taken away, at the rate of what was bought.
      receiptQty += row.actualQty;
      receiptValue -= flt(-row.actualQty * row.outgoingRate, money);
      if (byBook) bookReceiptValue += await bookOf(row);
    } else toRate.push(row);
  }
  const issues = toRate.filter((row) => !isLeg(row));
  const issueQty = issues.reduce((total, row) => total + -row.actualQty, 0);
  const issueValueProvisional = issues.reduce(
    (total, row) => total + Math.abs(row.stockValueDifference),
    0,
  );
  const plan = (patch: Partial<Mutable<ItemPlan>>): ItemPlan => ({
    itemCode,
    method,
    openingQty: opening.qty,
    openingValue: opening.value,
    receiptQty,
    receiptValue,
    bookOpeningValue: 0,
    bookReceiptValue,
    periodRate: 0,
    factor: 0,
    closingQty: closing.qty,
    closingValue: closing.value,
    issueQty,
    issueValueProvisional,
    issueValueFinal: issueValueProvisional,
    finals: new Map(),
    issues,
    ...patch,
  });
  if (!toRate.length) return plan({});

  let unit: (row: SleRow) => Promise<number>;
  let target: number;
  let periodRate = 0;
  let factor = 0;
  let bookOpeningValue = 0;
  if (!byBook) {
    const quantity = opening.qty + receiptQty;
    if (!(quantity > 0))
      return plan({
        error: {
          reason: 'ACCOUNTING_STOCK_PERIOD_RATE',
          message: `${itemCode} has no stock to average over in ${bounds.period}: opening plus receipts is ${quantity}.`,
        },
      });
    periodRate = (opening.value + receiptValue) / quantity;
    unit = (row) => Promise.resolve(-row.actualQty * periodRate);
    target = flt(
      opening.value + receiptValue - flt(closing.qty * periodRate, money),
      money,
    );
  } else {
    if (opening.qty)
      bookOpeningValue = flt(
        opening.qty * (await reader.requireRate(itemCode, kind, bounds.start)),
        money,
      );
    const book = bookOpeningValue + bookReceiptValue;
    if (!(book > 0))
      return plan({
        bookOpeningValue,
        error: {
          reason: 'ACCOUNTING_STOCK_PERIOD_RATE',
          message: `${itemCode} has no book value to take a factor over in ${bounds.period}: opening plus receipts is ${book}.`,
        },
      });
    factor = (opening.value + receiptValue) / book;
    const books = new Map<string, number>();
    for (const row of toRate) books.set(row.id, Math.abs(await bookOf(row)));
    unit = (row) => Promise.resolve((books.get(row.id) ?? 0) * factor);
    target = flt(
      issues.reduce(
        (total, row) => total + (books.get(row.id) ?? 0) * factor,
        0,
      ),
      money,
    );
  }
  const finals = new Map<string, { rate: number; value: number }>();
  let sum = 0;
  for (const row of toRate) {
    const value = flt(await unit(row), money);
    finals.set(row.id, { rate: 0, value });
    if (!isLeg(row)) sum += value;
  }
  // The rounding difference goes to the last issue of the month, so opening + receipts − issues is the closing value to the unit.
  const last = issues.at(-1);
  if (last) finals.get(last.id)!.value += flt(target - sum, money);
  for (const row of toRate) {
    const found = finals.get(row.id)!;
    found.rate = nine(found.value / -row.actualQty);
  }
  const issueValueFinal = issues.reduce(
    (total, row) => total + (finals.get(row.id)?.value ?? 0),
    0,
  );
  return plan({
    periodRate,
    factor,
    bookOpeningValue,
    finals,
    issueValueFinal,
  });
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export interface PeriodDeps {
  readonly database: () => DatabaseConnection;
  readonly audit: () => AuditService | undefined;
  readonly repost: () => RepostService;
  readonly now?: () => Date;
  /** Called in the transaction that queued a close, so a worker can be woken once it commits. */
  readonly onQueued?: (tx: DatabaseConnection) => void;
}

export interface PreviewEntry {
  readonly counterAccount: string;
  readonly stockAccount: string;
  readonly counterNumber: string | null;
  readonly counterName: string | null;
  readonly stockNumber: string | null;
  readonly stockName: string | null;
  /** Signed: positive is Nợ the counter account, Có the stock account; negative is the reverse. */
  readonly amount: number;
  readonly rows: number;
}

/** One part of a period (a month of a quarter, a quarter of a year): what closing the whole period changes in it. */
export interface SubPeriodFigure {
  readonly period: string;
  readonly rows: number;
  readonly provisionalValue: number;
  readonly finalValue: number;
  readonly delta: number;
}

export interface KindFact {
  readonly current: {
    readonly period: string;
    readonly startDate: string;
    readonly endDate: string;
  };
  /** The periods of this kind that have ended since the first provisional issue, oldest first (at most 24). */
  readonly ended: readonly string[];
  readonly endedTotal: number;
}
export interface KindFacts {
  readonly today: string;
  /** The items a period close prices (valued by a period method). */
  readonly items: number;
  readonly provisionalRows: number;
  readonly provisionalSince: string | null;
  readonly kinds: Record<PeriodKind, KindFact>;
}

export interface PeriodPreview {
  readonly period: string;
  readonly periodKind: PeriodKind;
  /** `month` for a quarter, `quarter` for a year, `null` for a month. */
  readonly subKind: 'month' | 'quarter' | null;
  /** The entries are written on the day of each issue, so every month of a quarter changes: this is where, oldest first. */
  readonly subPeriods: readonly SubPeriodFigure[];
  readonly startDate: string;
  readonly endDate: string;
  readonly status: PeriodStatus;
  readonly blockers: readonly Blocker[];
  readonly itemCount: number;
  readonly rowCount: number;
  readonly provisionalValue: number;
  readonly finalValue: number;
  readonly delta: number;
  readonly byMethod: Readonly<
    Record<string, { readonly items: number; readonly rows: number }>
  >;
  readonly topChanges: readonly {
    readonly itemCode: string;
    readonly itemName: string | null;
    /** The code people read (`items.code`); `itemCode` is the id the ledger keeps. */
    readonly itemNumber: string | null;
    /** The stock account number the item posts to ("155"). */
    readonly stockAccountNumber: string | null;
    readonly method: ValuationMethod;
    readonly issueQty: number;
    readonly provisionalRate: number;
    readonly finalRate: number;
    readonly provisionalValue: number;
    readonly finalValue: number;
    readonly delta: number;
  }[];
  readonly factors: readonly {
    readonly itemCode: string;
    readonly itemName: string | null;
    readonly itemNumber: string | null;
    readonly stockAccountNumber: string | null;
    readonly method: ValuationMethod;
    readonly bookValue: number;
    readonly actualValue: number;
    readonly factor: number;
  }[];
  readonly entries: readonly PreviewEntry[];
  readonly itemErrors: readonly {
    readonly itemCode: string;
    readonly reason: string;
    readonly message: string;
  }[];
  /** "Luật không quy định, phần mềm làm như sau": what the screen says about each thing the law leaves open. */
  readonly lawNotes: readonly {
    readonly code: string;
    readonly message: string;
  }[];
}

export const LAW_NOTES = [
  {
    code: 'PERIOD_SCOPE',
    message:
      'The law does not say whether the average is taken over each warehouse or all of them: the price of the period is one price for the item over all warehouses (D9a), and a transfer between warehouses does not change it.',
  },
  {
    code: 'PERIOD_RECEIPTS',
    message:
      'The law names purchases and production as receipts: a count that finds more and a return of sale count as receipts too, and a return of purchase takes its receipt away.',
  },
  {
    code: 'PERIOD_ROUNDING',
    message:
      'The law does not say where the rounding difference goes: it goes to the last issue of the month, so opening plus receipts minus issues equals the closing value.',
  },
  {
    code: 'PERIOD_REOPEN',
    message:
      'The law does not say whether a closed period can be opened again: it can, only while the next period is not closed.',
  },
] as const;

/** A stored instant as text; SQLite hands a timestamp back as the digits of its milliseconds. */
const instantText = (value: unknown): string => {
  const raw =
    typeof value === 'string' && /^\d+(\.\d+)?$/u.test(value)
      ? Number(value)
      : value;
  return new Date(raw as string | number | Date).toISOString();
};

const viewOf = (row: Record<string, unknown>): PeriodView => {
  const provisional = numberOf(row.provisional_value);
  const final = numberOf(row.final_value);
  const closedAt = row.closed_at;
  return {
    period: String(row.period),
    periodKind: kindOfPeriod(String(row.period)) ?? 'month',
    startDate: dateText(row.start_date) ?? '',
    endDate: dateText(row.end_date) ?? '',
    status: String(row.status) as PeriodStatus,
    itemsTotal: numberOf(row.items_total),
    itemsDone: numberOf(row.items_done),
    rowsTotal: numberOf(row.rows_total),
    provisionalValue: provisional,
    finalValue: final,
    valueChange: row.status === 'Closed' ? final - provisional : null,
    closedById: (row.closed_by_id as string | null) ?? null,
    closedAt: closedAt ? instantText(closedAt) : null,
    errorLog: (row.error_log as string | null) ?? null,
  };
};

export class StockPeriodService {
  constructor(private readonly deps: PeriodDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private get connection(): DatabaseConnection {
    return this.deps.database();
  }

  /** The kind of the period of the company and its fiscal years (Loại công ty, đợt 3). */
  private async setupOf(knex?: Knex): Promise<PeriodSetup> {
    return readPeriodSetup(knex ?? (await this.connection.client<Knex>()));
  }

  /** The bounds of a period of the kind the company closes by; any other label is refused. */
  private async boundsOf(period: string, knex?: Knex): Promise<PeriodBounds> {
    const setup = await this.setupOf(knex);
    if (kindOfPeriod(period) !== setup.kind)
      throw stockError(
        'ACCOUNTING_STOCK_PERIOD_INVALID',
        `The company closes the price by the ${setup.kind}: a period is written ${setup.kind === 'month' ? 'YYYY-MM' : setup.kind === 'quarter' ? 'YYYY-Qn' : 'YYYY'}.`,
        'period',
        { period, kind: setup.kind },
      );
    return periodBounds(period, setup.calendar);
  }

  // ------------------------------------------------------------------------------------------ reading

  /** The items of a month that a close prices: those with a row of a period method in it, by the method the row was valued by. */
  private async itemsOf(
    knex: Knex,
    bounds: PeriodBounds,
  ): Promise<{ itemCode: string; method: ValuationMethod }[]> {
    const rows = (await knex(LEDGER_TABLE)
      .where('is_cancelled', false)
      .where('posting_datetime', '>=', instantOf(bounds.start, '00:00:00'))
      .where('posting_datetime', '<', instantOf(bounds.nextStart, '00:00:00'))
      .whereIn('valuation_method', PERIOD_METHODS as unknown as string[])
      .distinct('item_code', 'valuation_method')
      .orderBy('item_code')) as {
      item_code: string;
      valuation_method: string;
    }[];
    return rows.map((row) => ({
      itemCode: row.item_code,
      method: row.valuation_method as ValuationMethod,
    }));
  }

  private async issueRowCount(
    knex: Knex,
    bounds: PeriodBounds,
  ): Promise<{ rows: number; provisional: number }> {
    const found = (await knex(LEDGER_TABLE)
      .where('is_cancelled', false)
      .where('actual_qty', '<', 0)
      .where('outgoing_rate', '<=', 0)
      .where('posting_datetime', '>=', instantOf(bounds.start, '00:00:00'))
      .where('posting_datetime', '<', instantOf(bounds.nextStart, '00:00:00'))
      .whereIn('valuation_method', PERIOD_METHODS as unknown as string[])
      .count({ n: 'id' })
      .sum({ v: 'stock_value_difference' })
      .first()) as { n: unknown; v: unknown } | undefined;
    return {
      rows: numberOf(found?.n),
      provisional: Math.abs(numberOf(found?.v)),
    };
  }

  private async rowOf(
    knex: Knex,
    period: string,
  ): Promise<Record<string, unknown> | undefined> {
    return (await knex(PERIOD_TABLE)
      .where({ company: 'main', period })
      .first()) as Record<string, unknown> | undefined;
  }

  /** The months of the ledger, newest first: those with a row of the table as they are, the others open. At most `limit` months. */
  async list(limit = 24): Promise<PeriodView[]> {
    const knex = await this.connection.client<Knex>();
    const first = await knex(LEDGER_TABLE)
      .where('is_cancelled', false)
      .min({ day: 'posting_date' })
      .first();
    const firstDay = dateText(first?.day);
    const today = companyToday(this.now());
    const setup = await this.setupOf(knex);
    const months: string[] = [];
    if (firstDay) {
      const oldest = periodOf(setup.kind, firstDay, setup.calendar);
      for (
        let month = periodOf(setup.kind, today, setup.calendar);
        periodBounds(month, setup.calendar).start >=
          periodBounds(oldest, setup.calendar).start && months.length < limit;
        month = previousPeriod(month, setup.calendar)
      )
        months.push(month);
    }
    const out: PeriodView[] = [];
    for (const month of months) {
      const bounds = periodBounds(month, setup.calendar);
      const stored = await this.rowOf(knex, month);
      if (
        stored &&
        (stored.status === 'Closed' ||
          stored.status === 'Queued' ||
          stored.status === 'Running')
      ) {
        out.push(viewOf(stored));
        continue;
      }
      const counts = await this.issueRowCount(knex, bounds);
      const items = await this.itemsOf(knex, bounds);
      const methods: Record<string, number> = {};
      for (const item of items)
        methods[item.method] = (methods[item.method] ?? 0) + 1;
      const subRows =
        setup.kind === 'month' || out.length >= 4
          ? undefined
          : await this.subRowsOf(knex, bounds, setup);
      out.push({
        ...(subRows ? { subRows } : {}),
        methods,
        period: month,
        periodKind: setup.kind,
        startDate: bounds.start,
        endDate: bounds.end,
        status: (stored?.status as PeriodStatus | undefined) ?? 'Open',
        itemsTotal: items.length,
        itemsDone: 0,
        rowsTotal: counts.rows,
        provisionalValue: counts.provisional,
        finalValue: 0,
        valueChange: null,
        closedById: null,
        closedAt: null,
        errorLog: (stored?.error_log as string | null) ?? null,
      });
    }
    return out;
  }

  /**
   * What each of the three periods would mean for this company today (Thiết lập kho, the choice before the first close): the periods
   * that have ended since the first issue still at a provisional price, the period going, and how much stands at a provisional price.
   */
  async kindFacts(): Promise<KindFacts> {
    const knex = await this.connection.client<Knex>();
    const setup = await this.setupOf(knex);
    const today = companyToday(this.now());
    const base = () =>
      knex(LEDGER_TABLE)
        .where('is_cancelled', false)
        .whereIn('valuation_method', PERIOD_METHODS as unknown as string[]);
    const items = (await base().countDistinct({ n: 'item_code' }).first()) as
      { n: unknown } | undefined;
    const provisional = (await knex(LEDGER_TABLE)
      .where('is_cancelled', false)
      .where('actual_qty', '<', 0)
      .where('outgoing_rate', '<=', 0)
      .whereIn('valuation_method', PERIOD_METHODS as unknown as string[])
      .min({ day: 'posting_date' })
      .count({ n: 'id' })
      .first()) as { day: unknown; n: unknown } | undefined;
    const since = dateText(provisional?.day);
    const kinds = {} as Record<PeriodKind, KindFact>;
    for (const kind of ['month', 'quarter', 'year'] as const) {
      const current = periodBounds(
        periodOf(kind, today, setup.calendar),
        setup.calendar,
      );
      const ended: string[] = [];
      let total = 0;
      if (since) {
        let label = periodOf(kind, since, setup.calendar);
        for (let guard = 0; guard < 400; guard += 1) {
          const bounds = periodBounds(label, setup.calendar);
          if (bounds.end >= today) break;
          total += 1;
          if (ended.length < 24) ended.push(label);
          label = periodOf(kind, bounds.nextStart, setup.calendar);
        }
      }
      kinds[kind] = {
        current: {
          period: current.period,
          startDate: current.start,
          endDate: current.end,
        },
        ended,
        endedTotal: total,
      };
    }
    return {
      today,
      items: numberOf(items?.n),
      provisionalRows: numberOf(provisional?.n),
      provisionalSince: since,
      kinds,
    };
  }

  /** The issue rows at a provisional price, counted by the part of the period they fall in. */
  private async subRowsOf(
    knex: Knex,
    bounds: PeriodBounds,
    setup: PeriodSetup,
  ): Promise<{ period: string; rows: number }[]> {
    const sub = setup.kind === 'quarter' ? 'month' : 'quarter';
    const found: { posting_date: unknown; n: unknown }[] = await knex(
      LEDGER_TABLE,
    )
      .where('is_cancelled', false)
      .where('actual_qty', '<', 0)
      .where('outgoing_rate', '<=', 0)
      .where('posting_datetime', '>=', instantOf(bounds.start, '00:00:00'))
      .where('posting_datetime', '<', instantOf(bounds.nextStart, '00:00:00'))
      .whereIn('valuation_method', PERIOD_METHODS as unknown as string[])
      .groupBy('posting_date')
      .select('posting_date')
      .count({ n: 'id' });
    const counts = new Map<string, number>();
    for (const row of found) {
      const day = dateText(row.posting_date);
      if (!day) continue;
      const key = periodOf(sub, day, setup.calendar);
      counts.set(key, (counts.get(key) ?? 0) + numberOf(row.n));
    }
    return [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, rows]) => ({ period, rows }));
  }

  async get(period: string): Promise<PeriodView> {
    const knex = await this.connection.client<Knex>();
    const bounds = await this.boundsOf(period, knex);
    const stored = await this.rowOf(knex, period);
    if (stored) return viewOf(stored);
    const counts = await this.issueRowCount(knex, bounds);
    return {
      period,
      periodKind: kindOfPeriod(period) ?? 'month',
      startDate: bounds.start,
      endDate: bounds.end,
      status: 'Open',
      itemsTotal: (await this.itemsOf(knex, bounds)).length,
      itemsDone: 0,
      rowsTotal: counts.rows,
      provisionalValue: counts.provisional,
      finalValue: 0,
      valueChange: null,
      closedById: null,
      closedAt: null,
      errorLog: null,
    };
  }

  // ------------------------------------------------------------------------------------------ the conditions

  /** What stops a month from being closed now (an empty list means it can). */
  async blockers(period: string): Promise<Blocker[]> {
    const knex = await this.connection.client<Knex>();
    const setup = await this.setupOf(knex);
    const bounds = await this.boundsOf(period, knex);
    const out: Blocker[] = [];
    const stored = await this.rowOf(knex, period);
    if (
      stored &&
      ['Queued', 'Running', 'Closed'].includes(String(stored.status))
    )
      out.push({
        reason: 'ACCOUNTING_STOCK_PERIOD_STATE',
        message: `The price of ${period} is ${String(stored.status).toLowerCase()}.`,
        metadata: { period, status: stored.status },
      });
    const context = await readStockContext(this.connection);
    if (!context.company.perpetual)
      out.push({
        reason: 'ACCOUNTING_STOCK_PERIOD_INVENTORY_METHOD',
        message:
          'A company that counts stock at the end of the period closes by the count of the period, not here.',
      });
    if (bounds.end > companyToday(this.now()))
      out.push({
        reason: 'ACCOUNTING_STOCK_CLOSING_DATE',
        message: `${period} is not over yet.`,
        metadata: { endDate: bounds.end },
      });
    const first = await knex(LEDGER_TABLE)
      .where('is_cancelled', false)
      .min({ day: 'posting_date' })
      .first();
    const firstDay = dateText(first?.day);
    if (firstDay && firstDay < bounds.start) {
      const before = previousPeriod(period, setup.calendar);
      const prior = await this.rowOf(knex, before);
      if (!prior || prior.status !== 'Closed')
        out.push({
          reason: 'ACCOUNTING_STOCK_PERIOD_PREVIOUS_OPEN',
          message: `Close ${before} first: the periods are closed one after the other.`,
          metadata: { period: before },
        });
    }
    const waiting = await knex(REPOST_TABLE)
      .whereIn('status', ['Queued', 'In Progress'])
      .where('posting_date', '<=', bounds.end)
      .count({ n: 'id' })
      .first();
    if (numberOf(waiting?.n) > 0) {
      // The oldest order waiting: the screen names the voucher and its day ("1 phiếu sửa sau, PNK-2026-00093, ngày 14/08/2026").
      const oldest = await knex(REPOST_TABLE)
        .whereIn('status', ['Queued', 'In Progress'])
        .where('posting_date', '<=', bounds.end)
        .orderBy('created_at', 'asc')
        .first('voucher_no', 'posting_date');
      out.push({
        reason: 'ACCOUNTING_STOCK_REPOST_PENDING',
        message:
          'Stock is being valued again for days up to the end of the period; try again when it is done.',
        metadata: {
          orders: numberOf(waiting?.n),
          voucherNo: oldest?.voucher_no ? String(oldest.voucher_no) : null,
          postingDate: dateText(oldest?.posting_date) || null,
        },
      });
    }
    return out;
  }

  // ------------------------------------------------------------------------------------------ the preview

  /** What closing a month would do, worked out from the ledger; writes nothing. */
  async preview(period: string): Promise<PeriodPreview> {
    const knex = await this.connection.client<Knex>();
    const bounds = await this.boundsOf(period, knex);
    const context = await readStockContext(this.connection);
    const stored = await this.rowOf(knex, period);
    const items = await this.itemsOf(knex, bounds);
    const reader = new PricingReader(knex);
    const accounts = new InventoryAccounts(knex, context);
    const names = new Map<string, string | null>();
    const nameRows: Record<string, unknown>[] = items.length
      ? await knex('items')
          .whereIn('id', items.map((item) => item.itemCode).slice(0, 5000))
          .select('id', 'name', 'code', 'item_group', 'default_warehouse')
      : [];
    const numbers = new Map<string, string | null>();
    const itemRows = new Map<string, Record<string, unknown>>();
    for (const row of nameRows) {
      names.set(String(row.id), typeof row.name === 'string' ? row.name : null);
      numbers.set(
        String(row.id),
        typeof row.code === 'string' ? row.code : null,
      );
      itemRows.set(String(row.id), row);
    }
    const accountNumbers = new Map<string, string | null>();
    const accountOf = async (itemId: string): Promise<string | null> => {
      if (accountNumbers.has(itemId)) return accountNumbers.get(itemId) ?? null;
      const row = itemRows.get(itemId);
      const found = await stockAccountFor(
        knex,
        context,
        itemId,
        typeof row?.item_group === 'string' ? row.item_group : null,
        typeof row?.default_warehouse === 'string'
          ? row.default_warehouse
          : null,
      );
      accountNumbers.set(itemId, found?.number ?? null);
      return found?.number ?? null;
    };
    const groups = new Map<
      string,
      { counter: string; stock: string; amount: number; rows: number }
    >();
    const byMethod: Record<string, { items: number; rows: number }> = {};
    const changes: PeriodPreview['topChanges'][number][] = [];
    const factors: PeriodPreview['factors'][number][] = [];
    const itemErrors: { itemCode: string; reason: string; message: string }[] =
      [];
    let rowCount = 0;
    let provisionalValue = 0;
    let finalValue = 0;
    const setup = await this.setupOf(knex);
    const subKind =
      setup.kind === 'quarter'
        ? 'month'
        : setup.kind === 'year'
          ? 'quarter'
          : null;
    const subs = new Map<
      string,
      { rows: number; provisional: number; final: number }
    >();
    for (const item of items) {
      const plan = await planItem(
        knex,
        context,
        reader,
        item.itemCode,
        item.method,
        bounds,
      ).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        itemErrors.push({
          itemCode: item.itemCode,
          reason: (error as { reason?: string }).reason ?? 'ERROR',
          message,
        });
        return undefined;
      });
      if (!plan) continue;
      if (plan.error) {
        itemErrors.push({
          itemCode: item.itemCode,
          reason: plan.error.reason,
          message: plan.error.message,
        });
        continue;
      }
      const slot = (byMethod[item.method] ??= { items: 0, rows: 0 });
      slot.items += 1;
      slot.rows += plan.issues.length;
      rowCount += plan.issues.length;
      provisionalValue += plan.issueValueProvisional;
      finalValue += plan.issueValueFinal;
      if (plan.issues.length)
        changes.push({
          itemCode: item.itemCode,
          itemName: names.get(item.itemCode) ?? null,
          itemNumber: numbers.get(item.itemCode) ?? null,
          stockAccountNumber: await accountOf(item.itemCode),
          method: item.method,
          issueQty: plan.issueQty,
          provisionalRate: plan.issueQty
            ? plan.issueValueProvisional / plan.issueQty
            : 0,
          finalRate: plan.issueQty ? plan.issueValueFinal / plan.issueQty : 0,
          provisionalValue: plan.issueValueProvisional,
          finalValue: plan.issueValueFinal,
          delta: plan.issueValueFinal - plan.issueValueProvisional,
        });
      if (item.method !== 'Weighted Average (Period)' && plan.factor)
        factors.push({
          itemCode: item.itemCode,
          itemName: names.get(item.itemCode) ?? null,
          itemNumber: numbers.get(item.itemCode) ?? null,
          stockAccountNumber: await accountOf(item.itemCode),
          method: item.method,
          bookValue: plan.bookOpeningValue + plan.bookReceiptValue,
          actualValue: plan.openingValue + plan.receiptValue,
          factor: plan.factor,
        });
      if (subKind)
        for (const row of plan.issues) {
          const key = periodOf(subKind, row.postingDate, setup.calendar);
          const slot = subs.get(key) ?? { rows: 0, provisional: 0, final: 0 };
          slot.rows += 1;
          slot.provisional += Math.abs(row.stockValueDifference);
          slot.final +=
            plan.finals.get(row.id)?.value ??
            Math.abs(row.stockValueDifference);
          subs.set(key, slot);
        }
      for (const row of plan.issues) {
        const delta =
          (plan.finals.get(row.id)?.value ?? 0) -
          Math.abs(row.stockValueDifference);
        if (!delta) continue;
        const sides = await stockGlAccounts(
          this.connection,
          { type: row.voucherType, id: row.voucherNo },
          row,
          context,
          accounts,
        ).catch(() => undefined);
        if (!sides?.counter) continue;
        const key = `${sides.counter}\u0000${sides.stock}`;
        const group = groups.get(key) ?? {
          counter: sides.counter,
          stock: sides.stock,
          amount: 0,
          rows: 0,
        };
        group.amount += delta;
        group.rows += 1;
        groups.set(key, group);
      }
    }
    const ids = [
      ...new Set(
        [...groups.values()].flatMap((group) => [group.counter, group.stock]),
      ),
    ];
    const accountRows = ids.length
      ? await knex('accounts')
          .whereIn('id', ids)
          .select('id', 'account_number', 'name')
      : [];
    const account = new Map(accountRows.map((row) => [String(row.id), row]));
    const entries: PreviewEntry[] = [...groups.values()]
      .map((group) => ({
        counterAccount: group.counter,
        stockAccount: group.stock,
        counterNumber: account.get(group.counter)?.account_number ?? null,
        counterName: account.get(group.counter)?.name ?? null,
        stockNumber: account.get(group.stock)?.account_number ?? null,
        stockName: account.get(group.stock)?.name ?? null,
        amount: flt(group.amount, context.precision.money),
        rows: group.rows,
      }))
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
    return {
      period,
      periodKind: setup.kind,
      subKind,
      subPeriods: [...subs.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, slot]) => ({
          period: key,
          rows: slot.rows,
          provisionalValue: slot.provisional,
          finalValue: slot.final,
          delta: slot.final - slot.provisional,
        })),
      startDate: bounds.start,
      endDate: bounds.end,
      status: (stored?.status as PeriodStatus | undefined) ?? 'Open',
      blockers: await this.blockers(period),
      itemCount: items.length - itemErrors.length,
      rowCount,
      provisionalValue,
      finalValue,
      delta: finalValue - provisionalValue,
      byMethod,
      topChanges: changes
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, 10),
      factors: factors.sort((a, b) => a.itemCode.localeCompare(b.itemCode)),
      entries,
      itemErrors,
      lawNotes: LAW_NOTES,
    };
  }

  // ------------------------------------------------------------------------------------------ closing

  /** Queues the close of a month. Refused (with the first reason) when a condition is not met. */
  async request(
    period: string,
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<PeriodView> {
    await this.boundsOf(period);
    // The conditions are read on the root connection, before the transaction opens (on SQLite a read through it inside one waits forever).
    const check = async (): Promise<void> => {
      const [first] = await this.blockers(period);
      if (first)
        throw stockError(first.reason, first.message, 'period', first.metadata);
    };
    return receipted(
      this.connection,
      receipt,
      `stock.periodClose:${period}`,
      {},
      async (tx) => {
        const knex = await tx.client<Knex>();
        const setup = await this.setupOf(knex);
        const bounds = periodBounds(period, setup.calendar);
        const now = this.now();
        const stored = await this.rowOf(knex, period);
        if (stored)
          await knex(PERIOD_TABLE)
            .where({ id: stored.id as string })
            .update({
              status: 'Queued',
              items_total: 0,
              items_done: 0,
              error_log: null,
              requested_by_id: actorId,
              requested_at: now,
              updated_at: now,
            });
        else
          await knex(PERIOD_TABLE).insert({
            id: randomUUID(),
            company: 'main',
            period,
            period_kind: setup.kind,
            start_date: bounds.start,
            end_date: bounds.end,
            status: 'Queued',
            requested_by_id: actorId,
            requested_at: now,
            created_at: now,
            updated_at: now,
          });
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockPeriodClose',
          objectType: 'accounting.stockPeriod',
          objectId: period,
          objectLabel: period,
          changes: {
            fields: {
              status: { from: stored?.status ?? 'Open', to: 'Queued' },
            },
          },
        });
        this.deps.onQueued?.(tx);
        return viewOf(
          (await this.rowOf(knex, period)) as Record<string, unknown>,
        );
      },
      check,
    );
  }

  /** Opens a closed month again, only while the next month is not closed; its issues are provisional again and valued by the queue. */
  async reopen(
    period: string,
    actorId: string | null,
    receipt?: OperationReceipt,
  ): Promise<PeriodView> {
    const bounds = await this.boundsOf(period);
    return receipted(
      this.connection,
      receipt,
      `stock.periodReopen:${period}`,
      {},
      async (tx) => {
        const knex = await tx.client<Knex>();
        const stored = await this.rowOf(knex, period);
        if (!stored || !['Closed', 'Failed'].includes(String(stored.status)))
          throw stockError(
            'ACCOUNTING_STOCK_PERIOD_STATE',
            `The price of ${period} is not closed.`,
            'period',
            {
              period,
              status: stored?.status ?? 'Open',
            },
          );
        const later = await knex(PERIOD_TABLE)
          .where('start_date', '>', bounds.start)
          .whereIn('status', ['Queued', 'Running', 'Closed'])
          .orderBy('start_date')
          .first('period');
        if (later)
          throw stockError(
            'ACCOUNTING_STOCK_PERIOD_STATE',
            `${String(later.period)} is closed: open the later period first.`,
            'period',
            { period: later.period },
          );
        const now = this.now();
        const pairs = await knex(LEDGER_TABLE)
          .where({ is_cancelled: false })
          .where('posting_date', '>=', bounds.start)
          .where('posting_date', '<=', bounds.end)
          .whereNotNull('period_rate')
          .distinct('item_code', 'warehouse');
        await knex(LEDGER_TABLE)
          .where({ is_cancelled: false })
          .where('posting_date', '>=', bounds.start)
          .where('posting_date', '<=', bounds.end)
          .whereNotNull('period_rate')
          .update({ period_rate: null, is_provisional_rate: true });
        await knex(PERIOD_ITEMS_TABLE).where({ period }).delete();
        await knex(PERIOD_TABLE)
          .where({ id: stored.id as string })
          .update({
            status: 'Open',
            items_done: 0,
            provisional_value: 0,
            final_value: 0,
            closed_by_id: null,
            closed_at: null,
            error_log: null,
            reopened_by_id: actorId,
            reopened_at: now,
            updated_at: now,
          });
        for (const pair of pairs)
          await enqueueRepost(tx, {
            itemCode: pair.item_code,
            warehouse: pair.warehouse,
            from: {
              postingDatetime: instantOf(bounds.start, '00:00:00'),
              seq: 0,
            },
            reason: 'Period reopened',
            actorId,
          });
        await this.deps.audit()?.record(tx, {
          category: 'admin',
          action: 'accounting.stockPeriodReopen',
          objectType: 'accounting.stockPeriod',
          objectId: period,
          objectLabel: period,
          changes: { fields: { status: { from: stored.status, to: 'Open' } } },
        });
        return viewOf(
          (await this.rowOf(knex, period)) as Record<string, unknown>,
        );
      },
    );
  }

  /** Months that were `Running` and have not moved for too long go back to the queue and go on from the items already done. */
  async recoverStuck(): Promise<number> {
    const knex = await this.connection.client<Knex>();
    return knex(PERIOD_TABLE)
      .where('status', 'Running')
      .where('updated_at', '<', new Date(this.now().getTime() - STUCK_MS))
      .update({ status: 'Queued', updated_at: this.now() });
  }

  /** Runs the months that wait, oldest first, up to `max`. Safe to call from any number of processes. */
  async runPending(max = 3): Promise<number> {
    await this.recoverStuck();
    const knex = await this.connection.client<Knex>();
    let ran = 0;
    while (ran < max) {
      const next = await knex(PERIOD_TABLE)
        .where('status', 'Queued')
        .orderBy('period')
        .first('id', 'period');
      if (!next) break;
      const won = await knex(PERIOD_TABLE)
        .where({ id: next.id, status: 'Queued' })
        .update({ status: 'Running', updated_at: this.now() });
      if (!won) continue;
      await this.run(String(next.period));
      ran += 1;
    }
    return ran;
  }

  private async touch(
    knex: Knex,
    period: string,
    patch: Record<string, unknown> = {},
  ): Promise<void> {
    await knex(PERIOD_TABLE)
      .where({ company: 'main', period })
      .update({ ...patch, updated_at: this.now() });
  }

  /** Runs a claimed month to the end: the items in clusters, then the month is `Closed`; a failed item leaves it `Failed`. */
  async run(period: string): Promise<void> {
    const knex = await this.connection.client<Knex>();
    const bounds = await this.boundsOf(period, knex);
    try {
      const context = await readStockContext(this.connection);
      const items = await this.itemsOf(knex, bounds);
      const counts = await this.issueRowCount(knex, bounds);
      await this.touch(knex, period, {
        items_total: items.length,
        rows_total: counts.rows,
      });
      const done = new Set(
        (
          await knex(PERIOD_ITEMS_TABLE).where({ period }).select('item_code')
        ).map((row) => String(row.item_code)),
      );
      const errors: { itemCode: string; reason: string; message: string }[] =
        [];
      const todo = items.filter((item) => !done.has(item.itemCode));
      for (let at = 0; at < todo.length; at += CLUSTER) {
        for (const item of todo.slice(at, at + CLUSTER)) {
          const failure = await this.closeItem(
            knex,
            context,
            item.itemCode,
            item.method,
            bounds,
          );
          if (failure) errors.push({ itemCode: item.itemCode, ...failure });
          else {
            const finished = (await knex(PERIOD_ITEMS_TABLE)
              .where({ period })
              .count({ n: 'id' })
              .first()) as { n: unknown };
            await this.touch(knex, period, {
              items_done: numberOf(finished.n),
            });
          }
        }
      }
      if (errors.length) {
        await this.touch(knex, period, {
          status: 'Failed',
          error_log: JSON.stringify(errors).slice(0, 8000),
        });
        return;
      }
      const totals = (await knex(PERIOD_ITEMS_TABLE)
        .where({ period })
        .sum({
          provisional: 'issue_value_provisional',
          final: 'issue_value_final',
        })
        .first()) as { provisional: unknown; final: unknown };
      const closer = await knex(PERIOD_TABLE)
        .where({ company: 'main', period })
        .first('requested_by_id');
      await this.touch(knex, period, {
        status: 'Closed',
        provisional_value: numberOf(totals.provisional),
        final_value: numberOf(totals.final),
        closed_by_id: (closer?.requested_by_id as string | null) ?? null,
        closed_at: this.now(),
        error_log: null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const transient =
        /deadlock|lock timeout|could not serialize|SQLITE_BUSY/iu.test(message);
      await this.touch(
        knex,
        period,
        transient
          ? { status: 'Queued' }
          : { status: 'Failed', error_log: message.slice(0, 8000) },
      );
    }
  }

  /**
   * One item: the final price of its issues is written to its rows (`periodRate`, no longer provisional), then every pair of the item is
   * valued again from the first day (which also writes the entries of the vouchers again), then the item is marked done. Returns the
   * reason when the item cannot be closed; the others go on.
   */
  private async closeItem(
    knex: Knex,
    context: StockContext,
    itemCode: string,
    method: ValuationMethod,
    bounds: PeriodBounds,
  ): Promise<{ reason: string; message: string } | undefined> {
    const reader = new PricingReader(knex);
    let plan: ItemPlan;
    try {
      plan = await planItem(knex, context, reader, itemCode, method, bounds);
    } catch (error) {
      return {
        reason: (error as { reason?: string }).reason ?? 'ERROR',
        message: error instanceof Error ? error.message : String(error),
      };
    }
    if (plan.error) return plan.error;
    const rows = await rowsOf(knex, itemCode, bounds);
    const pairs = [...new Set(rows.map((row) => row.warehouse))];
    await this.connection.transaction(async (tx) => {
      const inner = await tx.client<Knex>();
      await lockPairs(
        tx,
        pairs.map((warehouse) => ({ item: itemCode, warehouse })),
      );
      for (const [id, final] of plan.finals)
        await inner(LEDGER_TABLE)
          .where({ id })
          .update({ period_rate: final.rate, is_provisional_rate: false });
    });
    for (const warehouse of pairs)
      await this.deps
        .repost()
        .runNow(itemCode, warehouse, bounds.start, 'Period close');
    await this.deps.repost().runItem(itemCode);
    await knex(PERIOD_ITEMS_TABLE).insert({
      id: randomUUID(),
      period: bounds.period,
      item_code: itemCode,
      method,
      opening_qty: plan.openingQty,
      opening_value: plan.openingValue,
      receipt_qty: plan.receiptQty,
      receipt_value: plan.receiptValue,
      period_rate: nine(plan.periodRate),
      issue_qty: plan.issueQty,
      issue_value_provisional: plan.issueValueProvisional,
      issue_value_final: plan.issueValueFinal,
      closing_qty: plan.closingQty,
      closing_value: plan.closingValue,
      book_opening_value: plan.bookOpeningValue,
      book_receipt_value: plan.bookReceiptValue,
      factor: nine(plan.factor),
      issue_rows: plan.issues.length,
      created_at: this.now(),
    });
    return undefined;
  }

  /** What the close worked out for each item of a closed month. */
  async items(period: string): Promise<Record<string, unknown>[]> {
    await this.boundsOf(period);
    const knex = await this.connection.client<Knex>();
    const rows = (await knex(PERIOD_ITEMS_TABLE)
      .where({ period })
      .orderBy('item_code')) as Record<string, unknown>[];
    return rows.map((row) => ({
      itemCode: String(row.item_code),
      method: String(row.method),
      openingQty: numberOf(row.opening_qty),
      openingValue: numberOf(row.opening_value),
      receiptQty: numberOf(row.receipt_qty),
      receiptValue: numberOf(row.receipt_value),
      periodRate: numberOf(row.period_rate),
      issueQty: numberOf(row.issue_qty),
      issueValueProvisional: numberOf(row.issue_value_provisional),
      issueValueFinal: numberOf(row.issue_value_final),
      closingQty: numberOf(row.closing_qty),
      closingValue: numberOf(row.closing_value),
      bookOpeningValue: numberOf(row.book_opening_value),
      bookReceiptValue: numberOf(row.book_receipt_value),
      factor: numberOf(row.factor),
      issueRows: numberOf(row.issue_rows),
    }));
  }
}
