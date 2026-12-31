/**
 * Who gets what of one item. Everybody who needs it, sales orders and work orders alike, stands in one line by the day it is
 * needed; stock is handed out first, then what is made or bought. What was bought or made for one of them is its own, on the way and
 * once it lies in the warehouse, before the day counts (`Reserved`). So every screen that says "thiếu" says the same figure, and two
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
/** Goods that came in on a purchase asked for by an order or a work order, or out of a work order made for an order. */
export interface Reserved {
  readonly tags: ReadonlySet<string>;
  readonly qty: number;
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
  /** Who has the stock this demand would need as well; empty when it is served, or none is there. */
  readonly rivals: readonly {
    readonly type: Demand['type'];
    readonly id: string | null;
    readonly number: string | null;
    readonly need: number;
    /** Due before this one; else what is there was bought or made for it. */
    readonly earlier: boolean;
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
  reserved: readonly Reserved[] = [],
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
    /** No more than this. */
    most = Number.POSITIVE_INFINITY,
  ): number => {
    const demand = line[who];
    const want = Math.min(wants[who], most);
    let room = want;
    // What comes to its own warehouse before what goes to another.
    const near = ({ supply }: (typeof order)[number]): boolean =>
      !demand.warehouse ||
      !supply.warehouse ||
      supply.warehouse === demand.warehouse;
    for (const { supply, at } of [
      ...order.filter(near),
      ...order.filter((one) => !near(one)),
    ]) {
      if (room <= EPSILON) break;
      if (left[at] <= EPSILON || !reaches(supply, demand)) continue;
      if (!suits(supply, demand)) continue;
      const qty = Math.min(left[at], room);
      room -= qty;
      left[at] -= qty;
      wants[who] -= qty;
      taken[who].set(at, (taken[who].get(at) ?? 0) + qty);
    }
    return want - room;
  };
  const own = (supply: Supply, demand: Demand): boolean =>
    [...supply.tags].some((tag) => demand.tags.has(tag));
  const stock = ({ kind }: Supply): boolean => kind === 'stock';
  const meets = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
    [...a].some((tag) => b.has(tag));
  // What was bought or made for somebody stays theirs: as much as they still need and is not still to come for them. The first
  // of `reserved` takes first.
  const kept = line.map(() => 0);
  for (const { tags, qty } of reserved) {
    const need = line.reduce(
      (sum, demand) => (meets(tags, demand.tags) ? sum + demand.need : sum),
      0,
    );
    const coming = supplies.reduce(
      (sum, supply) =>
        supply.kind !== 'stock' && meets(tags, supply.tags)
          ? sum + supply.qty
          : sum,
      0,
    );
    const had = line.reduce(
      (sum, demand, who) => (meets(tags, demand.tags) ? sum + kept[who] : sum),
      0,
    );
    let mine = Math.min(qty, Math.max(need - coming - had, 0));
    for (const [who, demand] of line.entries())
      if (meets(tags, demand.tags)) {
        const got = take(who, stock, mine);
        kept[who] += got;
        mine -= got;
      }
  }
  for (const who of line.keys()) take(who, stock);
  for (const who of line.keys())
    take(
      who,
      (supply, demand) => supply.kind !== 'stock' && own(supply, demand),
    );
  for (const who of line.keys()) take(who, ({ tags }) => !tags.size);
  // What was asked for somebody who no longer needs it.
  for (const who of line.keys()) take(who, () => true);

  /** What of the stock somebody was given. */
  const stockOf = (who: number, reached = (_at: number): boolean => true) =>
    round(
      [...taken[who]].reduce(
        (total, [at, qty]) =>
          stock(supplies[at]) && reached(at) ? total + qty : total,
        0,
      ),
    );
  return line.map((demand, who) => {
    const mine = [...taken[who]].map(([at, qty]) => ({
      supply: supplies[at],
      qty: round(qty),
    }));
    const missing = Math.max(round(wants[who]), 0);
    const mayReach = (at: number): boolean => reaches(supplies[at], demand);
    const sum = (there: boolean): number =>
      round(
        supplies.reduce(
          (total, supply, at) =>
            stock(supply) === there && mayReach(at)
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
    const fromStock = stockOf(who);
    const onHand = sum(true);
    return {
      demand,
      taken: mine,
      fromStock,
      missing: missing <= EPSILON ? 0 : missing,
      onHand,
      coming: sum(false),
      held: round(holders.reduce((total, { qty }) => total + qty, 0)),
      holders,
      rivals:
        fromStock < Math.min(demand.need, onHand) - EPSILON
          ? line.flatMap((other, at) =>
              at !== who && stockOf(at, mayReach) > EPSILON
                ? [
                    {
                      type: other.type,
                      id: other.id,
                      number: other.number,
                      need: other.need,
                      earlier: at < who,
                    },
                  ]
                : [],
            )
          : [],
    };
  });
}
