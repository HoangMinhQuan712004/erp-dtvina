/**
 * Who gets what of one item. Everybody who needs it, sales orders and work orders alike, stands in one line by the day it is
 * needed; stock is handed out first, then what is made or bought. So every screen that says "thiếu" says the same figure, and two
 * orders after the same goods are not both told that they are there, nor both told to buy all of them.
 */
export interface Supply {
  readonly kind: 'stock' | 'making' | 'buying';
  readonly warehouse: string | null;
  readonly qty: number;
  readonly date: string | null;
  readonly paper: {
    readonly type: 'workOrder' | 'purchaseOrder' | 'materialRequest';
    readonly id: string;
    readonly number: string | null;
  } | null;
  /** Whom it was asked for or is made for: they take it before others do. None: whoever is first. */
  readonly tags: ReadonlySet<string>;
}
export interface Demand {
  readonly key: string;
  readonly type: 'salesOrder' | 'workOrder';
  readonly id: string;
  readonly number: string | null;
  /** The line of the sales order, for goods it sells; null for material. */
  readonly lineId: string | null;
  /** Only stock of this warehouse serves; null: of any. */
  readonly warehouse: string | null;
  readonly need: number;
  readonly due: string | null;
  readonly tags: ReadonlySet<string>;
}
export interface Taken {
  readonly supply: Supply;
  readonly qty: number;
}
export interface Share {
  readonly demand: Demand;
  readonly taken: readonly Taken[];
  readonly fromStock: number;
  /** What nobody has, makes or was asked to buy. */
  readonly missing: number;
  /** All there is of it for this demand, whoever takes it. */
  readonly onHand: number;
  readonly coming: number;
  /** Of `onHand` and `coming`, what others take before it. */
  readonly held: number;
  readonly holders: readonly {
    readonly type: Demand['type'];
    /** Null once hidden from who may not open the paper. */
    readonly id: string | null;
    readonly number: string | null;
    readonly qty: number;
  }[];
}

const EPSILON = 1e-6;
const round = (value: number): number => Math.round(value * 1e6) / 1e6;
const LATE = '9999-12-31';

const before = (a: Demand, b: Demand): number =>
  (a.due ?? LATE).localeCompare(b.due ?? LATE) ||
  (a.number ?? '').localeCompare(b.number ?? '') ||
  a.key.localeCompare(b.key);

/** Stock serves where it lies. What is on its way counts wherever it goes: it is bought, and buying it again would be the error. */
const reaches = (supply: Supply, demand: Demand): boolean =>
  !demand.warehouse ||
  supply.kind !== 'stock' ||
  supply.warehouse === demand.warehouse;

export function shareOut(
  supplies: readonly Supply[],
  demands: readonly Demand[],
): Share[] {
  const line = [...demands].sort(before);
  const left = supplies.map((supply) => supply.qty);
  // What comes soonest is handed out first, an order before a request.
  const order = supplies
    .map((supply, at) => ({ supply, at }))
    .sort(
      (a, b) =>
        Number(a.supply.paper?.type === 'materialRequest') -
          Number(b.supply.paper?.type === 'materialRequest') ||
        (a.supply.date ?? LATE).localeCompare(b.supply.date ?? LATE),
    );
  const wants = line.map((demand) => demand.need);
  const taken = line.map((): Map<number, number> => new Map());
  const take = (
    who: number,
    suits: (supply: Supply, demand: Demand) => boolean,
  ): void => {
    const demand = line[who];
    // What comes to its own warehouse before what goes to another.
    const near = ({ supply }: (typeof order)[number]): boolean =>
      !demand.warehouse ||
      !supply.warehouse ||
      supply.warehouse === demand.warehouse;
    for (const { supply, at } of [
      ...order.filter(near),
      ...order.filter((one) => !near(one)),
    ]) {
      if (wants[who] <= EPSILON) return;
      if (left[at] <= EPSILON || !reaches(supply, demand)) continue;
      if (!suits(supply, demand)) continue;
      const qty = Math.min(left[at], wants[who]);
      left[at] -= qty;
      wants[who] -= qty;
      taken[who].set(at, (taken[who].get(at) ?? 0) + qty);
    }
  };
  const own = (supply: Supply, demand: Demand): boolean =>
    [...supply.tags].some((tag) => demand.tags.has(tag));
  for (const who of line.keys()) take(who, ({ kind }) => kind === 'stock');
  for (const who of line.keys())
    take(
      who,
      (supply, demand) => supply.kind !== 'stock' && own(supply, demand),
    );
  for (const who of line.keys()) take(who, ({ tags }) => !tags.size);
  // What was asked for somebody who no longer needs it.
  for (const who of line.keys()) take(who, () => true);

  return line.map((demand, who) => {
    const mine = [...taken[who]].map(([at, qty]) => ({
      supply: supplies[at],
      qty: round(qty),
    }));
    const missing = Math.max(round(wants[who]), 0);
    const mayReach = (at: number): boolean => reaches(supplies[at], demand);
    const sum = (stock: boolean): number =>
      round(
        supplies.reduce(
          (total, supply, at) =>
            (supply.kind === 'stock') === stock && mayReach(at)
              ? total + supply.qty
              : total,
          0,
        ),
      );
    // With something missing all there is has gone, so everybody else holds it; else only those ahead are worth naming.
    const holders = line.flatMap((other, at) => {
      if (at === who || (missing <= EPSILON && at > who)) return [];
      const qty = round(
        [...taken[at]].reduce(
          (total, [supply, part]) => (mayReach(supply) ? total + part : total),
          0,
        ),
      );
      return qty > EPSILON
        ? [{ type: other.type, id: other.id, number: other.number, qty }]
        : [];
    });
    return {
      demand,
      taken: mine,
      fromStock: round(
        mine.reduce(
          (total, { supply, qty }) =>
            supply.kind === 'stock' ? total + qty : total,
          0,
        ),
      ),
      missing: missing <= EPSILON ? 0 : missing,
      onHand: sum(true),
      coming: sum(false),
      held: round(holders.reduce((total, { qty }) => total + qty, 0)),
      holders,
    };
  });
}
