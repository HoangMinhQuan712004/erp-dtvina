/**
 * Where an operation of a work order stands for the people at the machines, from the order's operation rows (which hold what the
 * confirmed cards made and lost): an operation may work as soon as the one before it has handed something over, and only as much.
 */
import { textOf } from '../../catalogs/form-model.js';
import { numberOf } from '../../purchasing/model.js';

type Row = Readonly<Record<string, unknown>>;

export interface Progress {
  /** Good and lost, confirmed. */
  readonly done: number;
  readonly lost: number;
  /** An operation before it is not finished: more may still come from there. */
  readonly waits: boolean;
  /** What can be worked on now. */
  readonly available: number;
  /** What it still has to handle: what is available, and what may still come. */
  readonly remaining: number;
  /** "Trên bao nhiêu": the order's quantity, or less once the operations before are finished with less. */
  readonly total: number;
}

const round = (value: number): number =>
  Math.max(0, Math.round(value * 1e6) / 1e6);

/** `previous` are the operation rows just before `own`; `qty` the order's quantity. */
export function progressOf(
  previous: readonly (Row | undefined)[],
  own: Row | undefined,
  qty: number,
): Progress {
  const done = numberOf(own?.completedQty);
  const lost = numberOf(own?.processLossQty);
  const finished = textOf(own?.status) === 'completed';
  const waits = previous.some((row) => textOf(row?.status) !== 'completed');
  const handed = previous.length
    ? Math.min(...previous.map((row) => numberOf(row?.completedQty)))
    : qty;
  const available = finished ? 0 : round(handed - done - lost);
  const remaining = finished ? 0 : waits ? round(qty - done - lost) : available;
  return {
    done,
    lost,
    waits,
    available,
    remaining,
    total: finished ? done : done + lost + remaining,
  };
}
