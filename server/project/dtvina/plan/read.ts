import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../../../accounting/company-today.js';
import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import { upWhole } from '../../../catalogs/uom.js';
import { shortItems } from '../../../manufacturing/work-order-products.js';
import { bomsByItem } from '../item-specs/boms.js';
import { workTag, type Balance } from '../order/balance.js';
import {
  beyondOf,
  lateOf,
  materialsOf,
  papersOf,
  progressOf,
  shareOfLine,
  takenOf,
  type Beyond,
  type Late,
  type MaterialNeed,
  type NextPaper,
} from '../order/next.js';
import { overlaps } from './calendar.js';
import {
  headsOf,
  namesIn,
  operationsOf,
  runOf,
  type PlanHead,
  type PlanOperation,
} from './store.js';

/**
 * What Kế hoạch sản xuất says. Every figure of what is missing, made or left to make is read off the one balance of
 * `../order/balance.ts`, so this page, an order and a work order never disagree. No money anywhere.
 */
type Row = Record<string, unknown>;
const EPSILON = 1e-6;
const LAST = '9999-12-31';

export interface OrderRef {
  readonly type: 'salesOrder';
  readonly id: string | null;
  readonly number: string | null;
  readonly customerName: string | null;
  readonly due: string | null;
}

/** One line of a confirmed order the workshop still has to make something of, in the stock unit. The figures add up:
 * `toMake` = `ordered` - `delivered` - `stock` - `working` - `buying`. */
export interface WaitingLine {
  readonly lineId: string;
  readonly order: OrderRef;
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly ordered: number;
  readonly delivered: number;
  /** In the warehouse for this line, once everybody before it has theirs. */
  readonly stock: number;
  /** What work orders still make for it, drafts too. */
  readonly working: number;
  readonly buying: number;
  readonly toMake: number;
  /** Of `toMake`, what no work order of the line can be made for: they are there for all of it already. */
  readonly beyond: Beyond | null;
  readonly due: string | null;
  /** `draft`: somebody wrote one that is not in force; `id` opens it. */
  readonly bom: {
    readonly state: 'ready' | 'draft' | 'none';
    readonly id: string | null;
  };
  readonly works: readonly NextPaper[];
}

export async function ordersNamed(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, OrderRef>> {
  if (!ids.length) return new Map();
  const rows = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'number', 'customerName', 'deliveryDate'])
    .where('id', 'in', [...new Set(ids)])
    .execute<Row>();
  return new Map(
    rows.map((row): [string, OrderRef] => [
      String(row.id),
      {
        type: 'salesOrder',
        id: String(row.id),
        number: text(row.number),
        customerName: text(row.customerName),
        due: dateText(row.deliveryDate),
      },
    ]),
  );
}

/**
 * The first tab: what of the confirmed orders no work order makes yet, the first due first. Of goods without a BOM in force only
 * those the workshop makes (`../item-specs/boms.ts`); what is bought to be sold is asked for on its order.
 */
export async function waitingLines(
  tx: DatabaseConnection,
  balance: Balance,
): Promise<WaitingLine[]> {
  const made = await bomsByItem(tx);
  const waiting = balance.lines.flatMap((line) => {
    if (!line.goods || !(line.hasBom || made.has(line.itemId))) return [];
    const share = shareOfLine(balance, line);
    return share && share.missing > EPSILON ? [{ line, share }] : [];
  });
  const orders = await ordersNamed(
    tx,
    waiting.map(({ line }) => line.orderId),
  );
  return waiting
    .map(({ line, share }): WaitingLine => {
      const draft = made.get(line.itemId)?.id ?? null;
      const toMake = upWhole(
        share.missing,
        balance.items.get(line.itemId)?.whole ?? false,
      );
      return {
        lineId: line.id,
        order: orders.get(line.orderId) ?? {
          type: 'salesOrder',
          id: line.orderId,
          number: line.orderNumber,
          customerName: null,
          due: line.due,
        },
        itemId: line.itemId,
        itemName: line.itemName,
        uom: balance.items.get(line.itemId)?.uom ?? '',
        ordered: line.ordered,
        delivered: line.delivered,
        stock: share.fromStock,
        working: takenOf(share, 'making'),
        buying: takenOf(share, 'buying'),
        toMake,
        beyond: beyondOf(balance, line, toMake),
        due: line.due,
        bom: line.hasBom
          ? { state: 'ready', id: null }
          : { state: draft ? 'draft' : 'none', id: draft },
        works: papersOf(balance, line.itemId, share).filter(
          ({ type }) => type === 'workOrder',
        ),
      };
    })
    .sort((a, b) => (a.due ?? LAST).localeCompare(b.due ?? LAST));
}

/** What the warehouse holds of the material a work order still takes. */
export interface MaterialState {
  /**
   * `none`: nothing is left to issue. `shared`: all is there and others need it too. `waits`: the rest is on its way, all of it by
   * `date`. `missing`: nobody was asked to buy `count` of them.
   */
  readonly state: 'none' | 'enough' | 'shared' | 'waits' | 'missing';
  readonly count: number;
  readonly date: string | null;
}

export function materialState(needs: readonly MaterialNeed[]): MaterialState {
  if (!needs.length) return { state: 'none', count: 0, date: null };
  const short = needs.filter((need) => need.short > EPSILON);
  const missing = short.filter((need) => need.missing > EPSILON);
  if (missing.length)
    return { state: 'missing', count: missing.length, date: null };
  if (short.length) {
    const days = short.flatMap(({ papers }) =>
      papers.flatMap(({ date }) => date ?? []),
    );
    return {
      state: 'waits',
      count: short.length,
      date: days.sort().at(-1) ?? null,
    };
  }
  return {
    state: needs.some((need) => need.unserved > EPSILON) ? 'shared' : 'enough',
    count: 0,
    date: null,
  };
}

export interface PlanOrder extends PlanHead {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  /** Somebody confirmed it: the workshop may begin. */
  readonly released: boolean;
  readonly itemName: string;
  readonly qty: number;
  readonly uom: string;
  readonly orders: readonly OrderRef[];
  readonly start: string | null;
  readonly end: string | null;
  /** All its operations, in minutes. */
  readonly minutes: number;
  readonly machines: { readonly named: number; readonly total: number };
  /** When the last operation is planned to end; null while one has no hours. */
  readonly plannedEnd: string | null;
  /** Null for an order on hold, which takes nothing. */
  readonly material: MaterialState | null;
  /** Its day has passed, it is planned to end after it, or the work left cannot be done by then. */
  readonly late: 'over' | 'planned' | 'cannot' | null;
  readonly lateBy: Late | null;
}

/** The end of the plan of an order, once every operation has its hours. */
export const plannedEnd = (steps: readonly PlanOperation[]): string | null =>
  steps.length && steps.every(({ endsAt }) => endsAt)
    ? (steps
        .flatMap(({ endsAt }) => endsAt ?? [])
        .sort()
        .at(-1) ?? null)
    : null;

const dayOf = (moment: string): string => companyToday(new Date(moment));

const RANK = { urgent: 0, high: 1, normal: 2 } as const;

/** Every unfinished work order: those to be released, and those at work for what is late or short of material. */
export async function planOrders(
  tx: DatabaseConnection,
  balance: Balance,
  only?: ReadonlySet<string>,
): Promise<PlanOrder[]> {
  const ids = [...balance.work.keys()].filter((id) => !only || only.has(id));
  if (!ids.length) return [];
  const rows = await tx.query
    .selectFrom('workOrders')
    .select([
      'id',
      'itemName',
      'qty',
      'uomId',
      'plannedStartDate',
      'expectedEndDate',
    ])
    .where('id', 'in', ids)
    .execute<Row>();
  const plans = await headsOf(tx, ids);
  const steps = await operationsOf(tx, ids);
  const progress = await progressOf(tx, ids);
  const uoms = await namesIn(
    tx,
    'uoms',
    rows.map((row) => text(row.uomId)),
  );
  const orders = await ordersNamed(
    tx,
    ids.flatMap((id) => [...(balance.work.get(id)?.orderIds ?? [])]),
  );
  const today = companyToday();
  return rows
    .flatMap((row): PlanOrder[] => {
      const id = String(row.id);
      const work = balance.work.get(id);
      if (!work) return [];
      const own = steps.get(id) ?? [];
      const end = dateText(row.expectedEndDate);
      const until = plannedEnd(own);
      const lateBy = lateOf(balance, work, progress.get(id)?.days ?? 0);
      return [
        {
          id,
          number: work.number,
          status: work.status,
          released: work.confirmed,
          ...plans(id),
          itemName: shortItems(text(row.itemName)) ?? '',
          qty: numberOf(row.qty),
          uom: uoms.get(text(row.uomId) ?? '') ?? '',
          orders: [...work.orderIds].flatMap((one) => orders.get(one) ?? []),
          start: dateText(row.plannedStartDate),
          end,
          minutes: own.reduce((sum, { minutes }) => sum + minutes, 0),
          machines: {
            named: own.filter(({ stationId }) => stationId).length,
            total: own.length,
          },
          plannedEnd: until,
          material:
            work.status === 'paused'
              ? null
              : materialState(materialsOf(balance, workTag(id))),
          late:
            end && end < today
              ? 'over'
              : end && until && dayOf(until) > end
                ? 'planned'
                : lateBy
                  ? 'cannot'
                  : null,
          lateBy,
        },
      ];
    })
    .sort(
      (a, b) =>
        RANK[a.priority] - RANK[b.priority] ||
        (a.end ?? LAST).localeCompare(b.end ?? LAST) ||
        (a.number ?? '').localeCompare(b.number ?? ''),
    );
}

/** One material of several work orders together. `missing` = `need` - (`onHand` - `held`) - `coming`, never below nothing. */
export interface PlanMaterial {
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly need: number;
  readonly onHand: number;
  /** Of `onHand`, what goes to orders not chosen here, and to which. */
  readonly held: number;
  readonly holders: readonly {
    readonly type: 'workOrder' | 'salesOrder';
    readonly id: string | null;
    readonly number: string | null;
    readonly qty: number;
  }[];
  /** On its way for the chosen ones, and on which papers. */
  readonly coming: number;
  readonly papers: readonly NextPaper[];
  readonly missing: number;
}

export function materialPlan(
  balance: Balance,
  orderIds: readonly string[],
): PlanMaterial[] {
  const chosen = new Set(orderIds.map(workTag));
  return [...balance.shares]
    .flatMap(([itemId, shares]): PlanMaterial[] => {
      const ours = shares.filter(({ demand }) => chosen.has(demand.key));
      if (!ours.length) return [];
      const item = balance.items.get(itemId);
      const sum = (values: readonly number[]): number =>
        roundTo(
          values.reduce((all, value) => all + value, 0),
          6,
        );
      const holders = shares.flatMap(({ demand, fromStock }) =>
        !chosen.has(demand.key) && fromStock > EPSILON
          ? [
              {
                type: demand.type,
                id: demand.id,
                number: demand.number,
                qty: fromStock,
              },
            ]
          : [],
      );
      return [
        {
          itemId,
          itemName: item?.name ?? '',
          uom: item?.uom ?? '',
          need: sum(ours.map(({ demand }) => demand.need)),
          onHand: Math.max(...ours.map(({ onHand }) => onHand)),
          held: sum(holders.map(({ qty }) => qty)),
          holders,
          coming: sum(
            ours.map(
              (share) => takenOf(share, 'buying') + takenOf(share, 'making'),
            ),
          ),
          papers: [
            ...new Map(
              ours
                .flatMap((share) => papersOf(balance, itemId, share))
                .map((paper) => [`${paper.type}:${paper.id}`, paper] as const),
            ).values(),
          ],
          // Asked for order by order, so rounded order by order, as the request is (`../order/requests.ts`).
          missing: sum(
            ours.map(({ missing }) => upWhole(missing, item?.whole ?? false)),
          ),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.missing > EPSILON) - Number(a.missing > EPSILON) ||
        a.itemName.localeCompare(b.itemName, 'vi'),
    );
}

/** Two works on one machine at one hour. */
export interface Clash {
  readonly type: 'workOrder';
  readonly id: string | null;
  readonly number: string | null;
  readonly operationName: string;
}

/** By order and place: the works of these orders that meet another on their machine. */
export function clashesOf(
  steps: ReadonlyMap<string, readonly PlanOperation[]>,
  numberIn: (orderId: string) => string | null,
): (orderId: string, place: number) => Clash[] {
  const works = [...steps].flatMap(([orderId, own]) =>
    own.flatMap((step) => {
      const run = runOf(step);
      return step.stationId && run && step.status !== 'completed'
        ? [{ orderId, step, run }]
        : [];
    }),
  );
  const at = new Map<string, typeof works>();
  for (const work of works) {
    const station = work.step.stationId ?? '';
    at.set(station, [...(at.get(station) ?? []), work]);
  }
  return (orderId, place) => {
    const mine = works.find(
      (work) => work.orderId === orderId && work.step.place === place,
    );
    if (!mine) return [];
    return (at.get(mine.step.stationId ?? '') ?? [])
      .filter((other) => other !== mine && overlaps(other.run, mine.run))
      .map((other) => ({
        type: 'workOrder' as const,
        id: other.orderId,
        number: numberIn(other.orderId),
        operationName: other.step.operationName,
      }));
  };
}
