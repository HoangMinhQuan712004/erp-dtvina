import { stockError } from './errors.js';
import type { ValuationMethod } from './methods.js';

/**
 * The valuation strategies of the stock ledger (docs/design/kho-fields/k1-loi.md 3.3 to 3.4, 8.5; k1-phuong-phap.md 2). A strategy
 * takes the state a pair (item, warehouse) was left in by the previous live row and the next entry, and gives the values the row
 * stores and the state after it. K1a has `Moving Average` (the average after every receipt: ERPNext `get_moving_average_values`,
 * stock_ledger.py 2131) and `FIFO` (`FIFOValuation`, valuation.py 55, and `update_queue_values`, stock_ledger.py 2170). The other names
 * of `methods.ts` join this file in K1b and K1c; the interface is the place they plug into.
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
}

export interface ValuationStrategy {
  /** The string stored in `valuationMethod`. */
  readonly name: ValuationMethod;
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

const STRATEGIES: readonly ValuationStrategy[] = [movingAverage, fifo];

/** The strategy of a method name; a name K1a does not compute is a refusal, never a silent fallback to another method. */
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
