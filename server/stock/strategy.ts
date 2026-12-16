import { stockError } from './errors.js';
import type { ValuationMethod } from './methods.js';

/**
 * The valuation strategies of the stock ledger (docs/design/kho-fields/k1-loi.md 3.3 to 3.4, 8.5; k1-phuong-phap.md 2). A strategy
 * takes the state a pair (item, warehouse) was left in by the previous live row and the next entry, and gives the values the row
 * stores and the state after it. K1a has `Moving Average` (the average after every receipt: ERPNext `get_moving_average_values`,
 * stock_ledger.py 2131) and `FIFO` (`FIFOValuation`, valuation.py 55, and `update_queue_values`, stock_ledger.py 2170). K1b adds the
 * four that price an issue from a table or close the price at the end of the period (k1-phuong-phap.md 3.3, 3.5, 3.6, 3.7):
 * `Weighted Average (Period)`, `Retail`, `Standard Cost` and `Book Rate`; they keep the state of Moving Average and only change the rate
 * an issue leaves at. `Specific Identification` (K1c) is the name that still waits; the interface is the place it plugs into.
 */

/** A layer of the FIFO queue: `[quantity, rate]`. */
export type QueueLayer = [number, number];

/** What the previous live row of the pair left (`wh_data` of ERPNext): the figures after it, and the queue of a FIFO item. */
export interface PairState {
  qty: number;
  value: number;
  rate: number;
  queue: QueueLayer[];
}

export const EMPTY_STATE = (): PairState => ({ qty: 0, value: 0, rate: 0, queue: [] });

/** What an entry asks of the ledger. `incomingRate` and `outgoingRate` are the rates the voucher forces (a receipt's cost, a transfer's leg). */
export interface EntryInput {
  readonly actualQty: number;
  readonly incomingRate: number;
  readonly outgoingRate: number;
  /** `Retail`: what the issue leaves at (selling price without tax times one minus the margin), read from the tables at the day. */
  readonly pricedRate?: number;
  /** `Retail`: the selling price the rate was worked out from, kept on the row. */
  readonly retailPrice?: number;
  /** `Book Rate`, `Standard Cost`: the rate of the table in force on the day, for a receipt and for an issue. */
  readonly bookRate?: number;
  /** The rate the close of the period gave this issue; set, the row is no longer provisional. */
  readonly finalRate?: number;
  /** `Specific Identification`: the rate of the batch the issue names (its stock value over its quantity), read by `valueRows`. */
  readonly batchRate?: number;
}

/** The precision the rounding uses: `flt_precision` of the quantity and the precision of the currency (k1-loi.md 8.4). */
export interface Precision {
  readonly qty: number;
  readonly money: number;
}

export interface StrategyContext {
  readonly precision: Precision;
  /** `get_fallback_rate`: the rate of a row that leaves stock that is not there, or enters it at no rate. May throw. */
  readonly fallbackRate: () => number;
}

/** What `apply` returns: the state after the entry and the figures its row stores. */
export interface Applied {
  readonly state: PairState;
  readonly incomingRate: number;
  readonly qtyAfter: number;
  readonly valuationRate: number;
  readonly stockValue: number;
  readonly stockValueDifference: number;
  /** The queue as the row stores it (`stockQueue`), `null` when the method keeps none. */
  readonly queue: QueueLayer[] | null;
  /** What a method that prices from a table or closes by the period adds to the row; absent for Moving Average and FIFO. */
  readonly extras?: Extras;
}

export interface Extras {
  /** The issue is at a price that the close of the period will replace. */
  readonly isProvisionalRate: boolean;
  readonly retailPrice?: number | null;
  readonly bookRate?: number | null;
  readonly bookValueDifference?: number | null;
  /** `Retail`: the rate the issue was valued at, which the row keeps so a new valuation does not read the tables again. */
  readonly outgoingRate?: number;
}

/** Which table a strategy reads a price from before it values a row. */
export type PricingKind = 'retail' | 'book' | 'standard';

export interface ValuationStrategy {
  /** The string stored in `valuationMethod`. */
  readonly name: ValuationMethod;
  /** The table the price of a row comes from (`pricing.ts`), when the method has one. */
  readonly pricing?: PricingKind;
  apply(state: PairState, entry: EntryInput, context: StrategyContext): Applied;
}

/** `flt(value, precision)`: half away from zero, with the binary noise of 15 significant digits taken out. */
export function flt(value: number, precision: number): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** precision;
  const scaled = Number((Math.abs(value) * factor).toPrecision(15));
  const result = Math.round(scaled) / factor;
  return value < 0 && result !== 0 ? -result : result;
}

/** `round_off_if_near_zero` (valuation.py 269). */
export const nearZero = (value: number, precision = 7): number =>
  Math.abs(value) < 1 / 10 ** precision ? 0 : value;

function finish(
  state: PairState,
  entry: EntryInput,
  prevValue: number,
  context: StrategyContext,
  queue: QueueLayer[] | null,
): Applied {
  // `process_sle`, the part both methods share: the stock value to the precision of the currency, none left when the quantity is none.
  let stockValue = flt(state.value, context.precision.money);
  if (!flt(state.qty, context.precision.qty)) stockValue = 0;
  const incomingRate = entry.actualQty < 0 ? 0 : entry.incomingRate;
  const next: PairState = { ...state, value: stockValue };
  return {
    state: next,
    incomingRate,
    qtyAfter: flt(state.qty, context.precision.qty),
    valuationRate: state.rate,
    stockValue,
    stockValueDifference: stockValue - prevValue,
    queue,
  };
}

/** The average after every receipt (`Moving Average`; the circulars' "sau từng lô hàng nhập về"). */
export const movingAverage: ValuationStrategy = {
  name: 'Moving Average',
  apply(prev, entry, context) {
    const actual = entry.actualQty;
    const newQty = prev.qty + actual;
    let rate = prev.rate;
    if (newQty >= 0) {
      if (actual > 0) {
        rate =
          prev.qty <= 0
            ? entry.incomingRate
            : (prev.qty * prev.rate + actual * entry.incomingRate) / newQty;
      } else if (entry.outgoingRate) {
        rate = newQty
          ? (prev.qty * prev.rate + actual * entry.outgoingRate) / newQty
          : entry.outgoingRate;
      }
    } else {
      if (prev.qty >= 0 && entry.outgoingRate) rate = entry.outgoingRate;
      if (!rate && actual > 0) rate = entry.incomingRate;
      if (!rate) rate = context.fallbackRate();
    }
    const qty = prev.qty + actual;
    let value = qty * rate;
    if (flt(qty, context.precision.qty) !== 0)
      rate = flt(value, context.precision.money) / flt(qty, context.precision.qty);
    value = flt(value, context.precision.money);
    return finish({ qty, value, rate, queue: [] }, entry, prev.value, context, null);
  },
};

/** Takes `qty` out of the queue the way `FIFOValuation.remove_stock` does. */
function removeStock(
  queue: QueueLayer[],
  qty: number,
  outgoingRate: number,
  fallbackRate: () => number,
): void {
  const matching = flt(outgoingRate, 9);
  let left = qty;
  while (left) {
    if (!queue.length) queue.push([0, fallbackRate()]);
    let index = 0;
    if (outgoingRate > 0) {
      const found = queue.findIndex((layer) => flt(layer[1], 9) === matching);
      if (found >= 0) index = found;
    }
    const layer = queue[index];
    if (left >= layer[0]) {
      left = nearZero(left - layer[0]);
      queue.splice(index, 1);
      if (!queue.length && left) {
        // Stock finished and some is still to leave: keep a negative layer.
        queue.push([-left, outgoingRate || layer[1]]);
        break;
      }
    } else {
      layer[0] = nearZero(layer[0] - left);
      left = 0;
    }
  }
}

/** `FIFOValuation.add_stock`: a receipt joins the last layer at the same rate, else starts one; a negative layer is paid off first. */
function addStock(queue: QueueLayer[], qty: number, rate: number): void {
  if (!queue.length) queue.push([0, 0]);
  const last = queue[queue.length - 1];
  if (last[1] === rate) {
    last[0] += qty;
  } else if (last[0] > 0) {
    queue.push([qty, rate]);
  } else {
    const balance = last[0] + qty;
    if (balance > 0) queue[queue.length - 1] = [balance, rate];
    else last[0] = balance;
  }
}

const totals = (queue: readonly QueueLayer[]): { qty: number; value: number } => {
  let qty = 0;
  let value = 0;
  for (const [layerQty, rate] of queue) {
    qty += layerQty;
    value += layerQty * rate;
  }
  return { qty: nearZero(qty), value: nearZero(value) };
};

/** First in, first out (`FIFO`; the circulars' "nhập trước, xuất trước"). */
export const fifo: ValuationStrategy = {
  name: 'FIFO',
  apply(prev, entry, context) {
    const queue: QueueLayer[] = prev.queue.map(([qty, rate]) => [qty, rate]);
    // An item that took FIFO from the first day of a fiscal year (4.9) starts from stock a queue never saw: one layer at its average.
    if (!queue.length && prev.qty > 0) queue.push([prev.qty, prev.rate]);
    const qty = nearZero(prev.qty + entry.actualQty);
    const before = totals(queue).value;
    if (entry.actualQty > 0) addStock(queue, entry.actualQty, entry.incomingRate);
    else
      removeStock(queue, Math.abs(entry.actualQty), entry.outgoingRate, context.fallbackRate);
    const after = totals(queue).value;
    const value = nearZero(prev.value + (after - before));
    if (!queue.length)
      queue.push([0, entry.incomingRate || entry.outgoingRate || prev.rate]);
    let rate = prev.rate;
    if (flt(qty, context.precision.qty)) rate = value / qty;
    return finish({ qty, value, rate, queue }, entry, prev.value, context, queue);
  },
};

const isIssue = (entry: EntryInput): boolean => entry.actualQty < 0;
/** An issue the voucher gave a rate (a return of purchase, the leg of a transfer after its source): no method changes it. */
const isForced = (entry: EntryInput): boolean => isIssue(entry) && entry.outgoingRate > 0;

/** Moving Average with the issue at `outgoingRate` (what every method of K1b does; they differ in where the rate comes from). */
function movingAt(
  prev: PairState,
  entry: EntryInput,
  outgoingRate: number,
  context: StrategyContext,
): Applied {
  return movingAverage.apply(prev, { ...entry, outgoingRate }, context);
}

/**
 * The average of the period (`Weighted Average (Period)`; the circulars' "tính theo từng kỳ"). In the period an issue leaves at the
 * moving average of its pair and is marked provisional; the close of the period (`period.ts`) works out one price for the item over all
 * warehouses and gives each issue `finalRate`, after which the row is final.
 */
export const weightedAveragePeriod: ValuationStrategy = {
  name: 'Weighted Average (Period)',
  apply(prev, entry, context) {
    const forced = isForced(entry);
    const final = isIssue(entry) && !forced && entry.finalRate !== undefined;
    const applied = final ? movingAt(prev, entry, entry.finalRate, context) : movingAverage.apply(prev, entry, context);
    return { ...applied, extras: { isProvisionalRate: isIssue(entry) && !forced && !final } };
  },
};

/**
 * Selling price without tax minus the margin (`Retail`; TT99 9d, TT133 Điều 28 1.c; R1 of k1-phuong-phap.md 3.5): the issue leaves at
 * `pricedRate`, which `valueRows` read from the tables of the day; the row keeps the price and the rate, so valuing again reads nothing.
 */
export const retail: ValuationStrategy = {
  name: 'Retail',
  pricing: 'retail',
  apply(prev, entry, context) {
    const issue = isIssue(entry);
    // An issue with a price on it is one `valueRows` priced (or priced before and kept the price on the row); an issue with a rate and no
    // price is one the voucher forced (a return of purchase).
    const priced = issue && entry.retailPrice !== undefined;
    const rate = priced ? (entry.pricedRate ?? entry.outgoingRate) : entry.outgoingRate;
    const applied = issue ? movingAt(prev, entry, rate, context) : movingAverage.apply(prev, entry, context);
    return {
      ...applied,
      extras: {
        isProvisionalRate: false,
        retailPrice: priced ? (entry.retailPrice) : null,
        outgoingRate: priced ? rate : undefined,
      },
    };
  },
};

/**
 * `Standard Cost` (S1) and `Book Rate`: the table's rate in force on the day is the provisional price of an issue, and the row keeps the
 * rate and the quantity times it (`bookValueDifference`), receipts too, for the factor of the close (3.6, 3.7).
 */
function tabled(name: 'Standard Cost' | 'Book Rate', pricing: 'standard' | 'book'): ValuationStrategy {
  return {
    name,
    pricing,
    apply(prev, entry, context) {
      const book = entry.bookRate ?? 0;
      const forced = isForced(entry);
      const final = isIssue(entry) && !forced && entry.finalRate !== undefined;
      const rate = forced ? entry.outgoingRate : final ? (entry.finalRate) : isIssue(entry) ? book : 0;
      const applied = isIssue(entry) ? movingAt(prev, entry, rate, context) : movingAverage.apply(prev, entry, context);
      return {
        ...applied,
        extras: {
          isProvisionalRate: isIssue(entry) && !forced && !final,
          bookRate: book,
          bookValueDifference: flt(entry.actualQty * book, context.precision.money),
        },
      };
    },
  };
}
export const standardCost = tabled('Standard Cost', 'standard');
export const bookRate = tabled('Book Rate', 'book');

/**
 * `Specific Identification` (K1c; TT99 khoản 9a, TT133 Điều 22 khoản 8a): the issue leaves at the cost of the batch it names, the rate
 * `valueRows` read from the batch of the pair (`batchRate`). The pair keeps the state of Moving Average, so its stock value is the sum of
 * its batches. The row keeps the rate in `outgoingRate`; a valuation again never reads it, it reads the batch.
 */
export const specificIdentification: ValuationStrategy = {
  name: 'Specific Identification',
  apply(prev, entry, context) {
    if (!isIssue(entry)) return movingAverage.apply(prev, entry, context);
    const rate = entry.batchRate ?? entry.outgoingRate;
    return {
      ...movingAt(prev, entry, rate, context),
      extras: { isProvisionalRate: false, outgoingRate: rate },
    };
  },
};

const STRATEGIES: readonly ValuationStrategy[] = [
  specificIdentification,
  movingAverage,
  fifo,
  weightedAveragePeriod,
  retail,
  standardCost,
  bookRate,
];

/** The strategy of a method name; a name that is not computed yet (`Specific Identification`, K1c) is a refusal, never a silent fallback. */
export function strategyOf(method: string): ValuationStrategy {
  const found = STRATEGIES.find((strategy) => strategy.name === method);
  if (!found)
    throw stockError(
      'ACCOUNTING_STOCK_METHOD_UNSUPPORTED',
      `${method} is not supported yet.`,
      'valuationMethod',
      { method },
    );
  return found;
}
