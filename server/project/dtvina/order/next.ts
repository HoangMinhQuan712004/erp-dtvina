import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { text } from '../../../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../../../catalogs/uom.js';
import {
  ORDER_OPEN,
  readOrder,
} from '../../../manufacturing/material-common.js';
import {
  directPredecessors,
  longestPath,
} from '../../../manufacturing/operation-graph.js';
import { slicesOf } from '../../../manufacturing/work-order-products.js';
import {
  enoughFor,
  nothingIssued,
  receivable,
  takesMaterial,
  type Lacking,
} from '../output/material.js';
import {
  balanceOf,
  orderTag,
  workTag,
  type Balance,
  type OrderLine,
  type WorkOrder,
} from './balance.js';
import type { Share, Supply } from './share.js';

/**
 * What the screens say of an order, of a work order and of everything together. All of it is read off one balance
 * (`balance.ts`), so a figure is the same wherever it stands, and a request asks for exactly what a screen said is missing.
 */
type Row = Record<string, unknown>;
const EPSILON = 1e-6;

/** What a line of the order waits for: goods out, the workshop, or a purchase. `service` is no goods at all. */
export type LineStep =
  'ship' | 'service' | 'make' | 'making' | 'buy' | 'buying';

/** Work that cannot be done by the day it is for, however fast it goes. */
export interface Late {
  readonly due: string;
  /** Days of work left at the least. */
  readonly days: number;
  /** The day is that of delivery to the customer; else the day the order itself is to end. */
  readonly delivery: boolean;
}

export interface NextPaper {
  readonly type: 'workOrder' | 'purchaseOrder' | 'materialRequest';
  readonly id: string | null;
  readonly number: string | null;
  readonly date: string | null;
  /** Of a request: how far it is. */
  readonly status: string | null;
  /** All it still brings of the item, in the stock unit. */
  readonly qty: number;
  /** Days a purchase is past the day it was promised for; 0 while it is not. */
  readonly late: number;
}

/** Of what is missing, the part the core makes no work order of the line for: those it has bring all that was ordered. */
export interface Beyond {
  readonly qty: number;
  readonly works: readonly {
    readonly type: 'workOrder';
    readonly id: string | null;
    readonly number: string | null;
  }[];
}

/** Quantities are in the stock unit `uom`, but for `take`. No money. */
export interface NextLine {
  readonly lineId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly step: LineStep;
  /** Still to be delivered. */
  readonly left: number;
  /** In the warehouse the line is delivered from. */
  readonly onHand: number;
  /** Of `onHand`, what is kept for others (`rivals`): this line is not offered it. */
  readonly held: number;
  readonly rivals: Share['rivals'];
  /** Bought to be sold: no BOM and no work order. */
  readonly bought: boolean;
  readonly missing: number;
  /** What nobody makes or buys yet: the quantity the next step is for. */
  readonly uncovered: number;
  /** Of `uncovered`, what no work order of the line can be made for. */
  readonly beyond: Beyond | null;
  /** What can leave now, in the unit of the order line, for the slip. */
  readonly take: number;
  /** The same in the stock unit. */
  readonly ready: number;
  /** What the work orders of the line still make, or how much of `missing` is on its way. */
  readonly covered: number;
  readonly paper: NextPaper | null;
  /** More papers than the one named. */
  readonly morePapers: number;
  readonly work: {
    readonly confirmed: boolean;
    readonly done: number;
    readonly operations: number;
    readonly late: Late | null;
  } | null;
  /** The other warehouse that holds the most of it, while this one is short. */
  readonly elsewhere: {
    readonly warehouse: string;
    readonly qty: number;
  } | null;
  /** The work orders that still make something of the line, drafts too. */
  readonly works: readonly {
    readonly type: 'workOrder';
    readonly id: string;
    readonly number: string | null;
    readonly end: string | null;
  }[];
  /** For a purchase: where the goods are to come, and by when. */
  readonly warehouseId: string | null;
  readonly due: string | null;
}

/** One material somebody needs, in its stock unit. Missing = needed - (on hand + coming - held), never below nothing. */
export interface MaterialNeed {
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  readonly need: number;
  readonly onHand: number;
  readonly coming: number;
  /** What others are to have before, and who. */
  readonly held: number;
  readonly holders: Share['holders'];
  /** More than the warehouse holds: an issue of all of it would not pass. */
  readonly short: number;
  /** What of the need the stock does not cover once everybody has theirs; more than `short` where others need the same stock. */
  readonly unserved: number;
  /** Nobody was asked to buy it, counted for everybody together. */
  readonly missing: number;
  /** Who needs the same stock, where there is not enough for all. */
  readonly rivals: Share['rivals'];
  /** What brings the part on its way. */
  readonly papers: readonly NextPaper[];
}

const DAY = 86_400_000;
const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
/** Whole days since the day named; 0 for today and later. */
export const daysPast = (day: string): number =>
  Math.max(
    Math.round(
      (Date.parse(`${today()}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) /
        DAY,
    ),
    0,
  );

/** What brings the part of a share that is not in the warehouse; one paper once, with its earliest day. */
export function papersOf(
  balance: Balance,
  itemId: string,
  share: Share,
): NextPaper[] {
  const papers = new Map<string, NextPaper>();
  for (const { supply } of share.taken) {
    const { paper } = supply;
    if (!paper || supply.kind === 'stock') continue;
    const key = `${paper.type}:${paper.id}`;
    if (papers.has(key)) continue;
    const all = (balance.supplies.get(itemId) ?? []).filter(
      (one) => one.paper?.type === paper.type && one.paper.id === paper.id,
    );
    const [date = null] = all.flatMap((one) => one.date ?? []).sort();
    papers.set(key, {
      ...paper,
      date,
      status:
        paper.type === 'materialRequest'
          ? (balance.requests.find((one) => one.id === paper.id)?.status ??
            null)
          : null,
      qty: roundTo(
        all.reduce((sum, one) => sum + one.qty, 0),
        6,
      ),
      late: paper.type === 'purchaseOrder' && date ? daysPast(date) : 0,
    });
  }
  return [...papers.values()];
}

export const takenOf = (share: Share, kind: Supply['kind']): number =>
  roundTo(
    share.taken.reduce(
      (sum, { supply, qty }) => (supply.kind === kind ? sum + qty : sum),
      0,
    ),
    6,
  );

export function needOf(
  balance: Balance,
  itemId: string,
  share: Share,
): MaterialNeed {
  const item = balance.items.get(itemId);
  const { need } = share.demand;
  return {
    itemId,
    itemName: item?.name ?? '',
    uom: item?.uom ?? '',
    need,
    onHand: share.onHand,
    coming: share.coming,
    held: share.held,
    holders: share.holders,
    short: Math.max(roundTo(need - share.onHand, 6), 0),
    unserved: roundTo(need - share.fromStock, 6),
    rivals: share.rivals,
    missing: upWhole(share.missing, item?.whole ?? false),
    papers: papersOf(balance, itemId, share),
  };
}

/** The materials of a work order (`workTag`) or of what an order still needs made (`orderTag`), the short ones first. */
export function materialsOf(balance: Balance, key: string): MaterialNeed[] {
  const rank = (need: MaterialNeed): number =>
    need.short > EPSILON
      ? need.missing > EPSILON
        ? 0
        : 1
      : need.unserved > EPSILON
        ? 2
        : 3;
  return [...balance.shares]
    .flatMap(([itemId, shares]) =>
      shares
        .filter(({ demand }) => demand.key === key)
        .map((share) => needOf(balance, itemId, share)),
    )
    .sort(
      (a, b) => rank(a) - rank(b) || a.itemName.localeCompare(b.itemName, 'vi'),
    );
}

export const shareOfLine = (
  balance: Balance,
  line: OrderLine,
): Share | undefined =>
  balance.shares
    .get(line.itemId)
    ?.find(({ demand }) => demand.lineId === line.id);

/**
 * What of the stock a line of an order may be sent: what the balance keeps for it, as Tồn kho says. Goods there that others are to
 * have are not offered; who may write a slip can still take them.
 */
export function stockOfLine(
  line: OrderLine,
  share: Share,
): {
  readonly here: number;
  readonly ready: number;
  readonly held: number;
  readonly rivals: Share['rivals'];
} {
  const ready = Math.min(line.left, share.fromStock);
  // Another line of the same order is no stranger.
  const others = share.rivals.filter(({ id }) => id !== line.orderId);
  const waits = line.left - ready > EPSILON && others.length > 0;
  return {
    here: share.onHand,
    ready,
    held: waits ? Math.max(roundTo(share.onHand - ready, 6), 0) : 0,
    rivals: waits ? others : [],
  };
}

/**
 * The goods made for a line went to another order, or are not in the warehouse it is delivered from: what is missing then has all
 * its work orders already, and the core takes no more of them than the line ordered (`work-order-make.ts`).
 */
export function beyondOf(
  balance: Balance,
  line: OrderLine,
  missing: number,
): Beyond | null {
  const work = balance.worked.get(line.id);
  if (!work?.orders.length) return null;
  const room = Math.max(roundTo(line.ordered - work.asked, 6), 0);
  const qty = roundTo(missing - room, 6);
  if (qty <= EPSILON) return null;
  return {
    qty,
    works: work.orders.map(({ id, number }) => ({
      type: 'workOrder' as const,
      id,
      number: number || null,
    })),
  };
}

function lineNext(
  balance: Balance,
  line: OrderLine,
  progress: ReadonlyMap<string, Progress>,
  places: ReadonlyMap<string, string>,
): NextLine {
  const item = balance.items.get(line.itemId);
  const share = shareOfLine(balance, line);
  const works = [...balance.work.values()].filter(
    ({ makes }) => (makes.get(line.id) ?? 0) > EPSILON,
  );
  const base = {
    lineId: line.id,
    itemId: line.itemId,
    itemName: line.itemName,
    uom: item?.uom ?? '',
    left: line.left,
    warehouseId: line.warehouse,
    due: line.due,
    works: works.map(({ id, number, end }) => ({
      type: 'workOrder' as const,
      id,
      number,
      end,
    })),
  };
  if (!line.goods || !share)
    return {
      ...base,
      step: 'service',
      onHand: 0,
      held: 0,
      rivals: [],
      bought: false,
      missing: 0,
      uncovered: 0,
      beyond: null,
      take: roundTo(line.left / line.factor, 6),
      ready: line.left,
      covered: 0,
      paper: null,
      morePapers: 0,
      work: null,
      elsewhere: null,
    };
  const { here, ready, held, rivals } = stockOfLine(line, share);
  const stock = (balance.supplies.get(line.itemId) ?? []).filter(
    ({ kind, qty }) => kind === 'stock' && qty > EPSILON,
  );
  const missing = roundTo(line.left - ready, 6);
  const uncovered = upWhole(share.missing, item?.whole ?? false);
  const step: LineStep =
    missing <= EPSILON
      ? 'ship'
      : share.missing > EPSILON
        ? line.hasBom || works.length
          ? 'make'
          : 'buy'
        : takenOf(share, 'making') > EPSILON
          ? 'making'
          : 'buying';
  const workshop = step === 'make' || step === 'making';
  const papers =
    step === 'ship'
      ? []
      : papersOf(balance, line.itemId, share).filter(
          ({ type }) => (type === 'workOrder') === workshop,
        );
  const paper = papers[0] ?? null;
  const work = paper?.id ? balance.work.get(paper.id) : undefined;
  const elsewhere = line.warehouse
    ? stock
        .filter(({ warehouse }) => warehouse && warehouse !== line.warehouse)
        .sort((a, b) => b.qty - a.qty)[0]
    : undefined;
  return {
    ...base,
    step,
    onHand: here,
    held,
    rivals,
    bought: !line.hasBom && !works.length,
    missing,
    uncovered,
    beyond: beyondOf(balance, line, uncovered),
    take: roundTo(ready / line.factor, 6),
    ready,
    covered:
      step === 'ship'
        ? 0
        : workshop
          ? Math.max(
              roundTo(
                works.reduce(
                  (sum, { makes }) => sum + (makes.get(line.id) ?? 0),
                  0,
                ),
                6,
              ),
              takenOf(share, 'making'),
            )
          : takenOf(share, 'buying'),
    paper,
    morePapers: Math.max(papers.length - 1, 0),
    work:
      workshop && paper
        ? {
            confirmed: work?.confirmed ?? true,
            done: progress.get(paper.id ?? '')?.done ?? 0,
            operations: progress.get(paper.id ?? '')?.operations ?? 0,
            // The slowest of them: the line is whole only when all are done.
            late:
              works
                .flatMap(
                  (one) =>
                    lateOf(balance, one, progress.get(one.id)?.days ?? 0) ?? [],
                )
                .sort((a, b) => b.days - a.days)[0] ?? null,
          }
        : null,
    elsewhere:
      missing > EPSILON && elsewhere?.warehouse
        ? {
            warehouse: places.get(elsewhere.warehouse) ?? '',
            qty: elsewhere.qty,
          }
        : null,
  };
}

interface Progress {
  readonly done: number;
  readonly operations: number;
  /** Days of work left at the least: operations side by side count once, eight hours a day, as the page of the order says it. */
  readonly days: number;
}
const HOURS_A_DAY = 8;

export async function progressOf(
  tx: DatabaseConnection,
  workOrderIds: readonly string[],
): Promise<Map<string, Progress>> {
  if (!workOrderIds.length) return new Map();
  const rows = await tx.query
    .selectFrom('workOrderOperations')
    .select([
      'documentId',
      'workOrderProductId',
      'status',
      'sequence',
      'previousSteps',
      'timeInMins',
      'actualOperationTime',
      'sort',
    ])
    .where('documentId', 'in', [...workOrderIds])
    .orderBy('sort')
    .execute<Row>();
  // The operations of each good of an order of several are a road of their own.
  const roads = new Map<string, Row[]>();
  for (const row of rows) {
    const key = `${String(row.documentId)}|${text(row.workOrderProductId) ?? ''}`;
    roads.set(key, [...(roads.get(key) ?? []), row]);
  }
  const out = new Map<string, Progress>();
  for (const [key, road] of roads) {
    const id = key.slice(0, key.indexOf('|'));
    const held = out.get(id) ?? { done: 0, operations: 0, days: 0 };
    const { minutes } = longestPath(
      directPredecessors(
        road.map((row, index) => ({
          sequence: numberOf(row.sequence) || index + 1,
          previous: text(row.previousSteps),
        })),
      ),
      road.map((row) =>
        row.status === 'completed'
          ? 0
          : Math.max(
              numberOf(row.timeInMins) - numberOf(row.actualOperationTime),
              0,
            ),
      ),
    );
    out.set(id, {
      done: held.done + road.filter((row) => row.status === 'completed').length,
      operations: held.operations + road.length,
      days: Math.max(held.days, Math.ceil(minutes / 60 / HOURS_A_DAY)),
    });
  }
  return out;
}

/** The days of work from today to `due`, both included: any day but Sunday, as "Ghi sản lượng" counts them. */
export function workDays(today: string, due: string): number {
  const last = Date.parse(`${due}T00:00:00Z`);
  let days = 0;
  for (let at = Date.parse(`${today}T00:00:00Z`); at <= last; at += DAY)
    if (new Date(at).getUTCDay() !== 0) days += 1;
  return days;
}

/** Whether the work left passes the day of delivery, or else the day the work order says of itself. */
export function lateOf(
  balance: Balance,
  work: WorkOrder,
  days: number,
): Late | null {
  if (!days) return null;
  const now = today();
  const tooFar = (due: string | null): due is string =>
    due !== null && days > workDays(now, due);
  const [delivery = null] = balance.lines
    .filter((line) => (work.makes.get(line.id) ?? 0) > EPSILON)
    .flatMap((line) => line.due ?? [])
    .sort();
  if (tooFar(delivery)) return { due: delivery, days, delivery: true };
  return tooFar(work.end) ? { due: work.end, days, delivery: false } : null;
}

export interface OrderNext {
  /** Some line waiting has a BOM: the workshop can work for this order. */
  readonly makes: boolean;
  readonly lines: readonly NextLine[];
  /** What the workshop needs for the part no work order makes yet, the short ones first; empty when all of it is made. */
  readonly materials: readonly MaterialNeed[];
}

/** What each undelivered line of a sales order waits for. */
export async function orderNext(
  tx: DatabaseConnection,
  orderId: string,
): Promise<OrderNext> {
  const balance = await balanceOf(tx);
  const lines = balance.lines.filter((line) => line.orderId === orderId);
  const progress = await progressOf(
    tx,
    [...balance.work.values()]
      .filter(({ makes }) => lines.some((line) => makes.has(line.id)))
      .map(({ id }) => id),
  );
  const warehouses = await tx.query
    .selectFrom('warehouses')
    .select(['id', 'name'])
    .execute<Row>();
  const places = new Map(
    warehouses.map((row) => [String(row.id), text(row.name) ?? '']),
  );
  return {
    makes: lines.some((line) => line.hasBom),
    lines: lines.map((line) => lineNext(balance, line, progress, places)),
    materials: materialsOf(balance, orderTag(orderId)),
  };
}

async function namesOf(
  tx: DatabaseConnection,
  itemIds: readonly string[],
  uomId: string | null,
): Promise<{
  readonly items: ReadonlyMap<
    string,
    { name: string; uom: string; whole: boolean }
  >;
  readonly uom: string;
}> {
  if (!itemIds.length) return { items: new Map(), uom: '' };
  const items = await tx.query
    .selectFrom('items')
    .select(['id', 'name', 'uom'])
    .where('id', 'in', [...itemIds])
    .execute<Row>();
  const whole = await wholeUnitsOf(
    tx,
    items.flatMap((row) => text(row.uom) ?? []),
  );
  const uoms = new Map(
    (
      await tx.query.selectFrom('uoms').select(['id', 'name']).execute<Row>()
    ).map((row) => [String(row.id), text(row.name) ?? '']),
  );
  return {
    items: new Map(
      items.map((row) => [
        String(row.id),
        {
          name: text(row.name) ?? '',
          uom: uoms.get(text(row.uom) ?? '') ?? '',
          whole: whole.has(text(row.uom) ?? ''),
        },
      ]),
    ),
    uom: uoms.get(uomId ?? '') ?? '',
  };
}

export interface WorkNext {
  /** The material it still has to take, the short ones first; none for one on hold or over. */
  readonly materials: readonly MaterialNeed[];
  readonly late: Late | null;
  /** What was issued to it, by finished good; null when it takes no material from a warehouse. */
  readonly issued: {
    readonly none: boolean;
    readonly goods: readonly {
      readonly productId: string | null;
      /** The pieces the material in the workshop is enough for, of `total`. */
      readonly enough: number;
      readonly total: number;
    }[];
  } | null;
  /** Pieces made and not taken in for which the workshop lacks material; null when nothing holds them. */
  readonly held: {
    readonly qty: number;
    readonly uom: string;
    readonly lacking: readonly {
      readonly itemId: string;
      readonly itemName: string;
      readonly uom: string;
      readonly need: number;
      readonly inShop: number;
      readonly missing: number;
    }[];
  } | null;
}

/** What an unfinished work order waits for. */
export async function workNext(
  tx: DatabaseConnection,
  workOrderId: string,
): Promise<WorkNext> {
  const balance = await balanceOf(tx);
  const work = balance.work.get(workOrderId);
  const days =
    (await progressOf(tx, [workOrderId])).get(workOrderId)?.days ?? 0;
  const order = await readOrder(tx, workOrderId);
  const goods = slicesOf(order);
  const takes = goods.filter(takesMaterial);
  const waiting = ORDER_OPEN.includes(text(order.head.status) ?? '')
    ? goods.map(receivable).filter(({ lacking }) => lacking.length)
    : [];
  const lacking = new Map<string, Lacking>();
  for (const one of waiting.flatMap((each) => each.lacking)) {
    const had = lacking.get(one.itemId);
    lacking.set(one.itemId, {
      itemId: one.itemId,
      need: roundTo(one.need + (had?.need ?? 0), 6),
      inShop: roundTo(one.inShop + (had?.inShop ?? 0), 6),
      missing: roundTo(one.missing + (had?.missing ?? 0), 6),
    });
  }
  const names = await namesOf(tx, [...lacking.keys()], text(order.head.uomId));
  return {
    materials: materialsOf(balance, workTag(workOrderId)),
    late: work ? lateOf(balance, work, days) : null,
    issued: takes.length
      ? {
          none: takes.every(nothingIssued),
          goods: await Promise.all(
            takes.map(async (good) => ({
              productId: good.productId ?? null,
              enough: await enoughFor(tx, good),
              total: numberOf(good.head.qty),
            })),
          ),
        }
      : null,
    held: lacking.size
      ? {
          qty: roundTo(
            waiting.reduce((sum, { qty }) => sum + qty, 0),
            6,
          ),
          uom: names.uom,
          lacking: [...lacking.values()].map((row) => {
            const item = names.items.get(row.itemId);
            // Nobody issues a third of a cutter: 133,32 is 134.
            const need = upWhole(row.need, item?.whole ?? false);
            return {
              itemId: row.itemId,
              itemName: item?.name ?? '',
              uom: item?.uom ?? '',
              need,
              inShop: row.inShop,
              missing: roundTo(need - row.inShop, 6),
            };
          }),
        }
      : null,
  };
}

export interface Shortage {
  readonly itemId: string;
  readonly itemName: string;
  readonly uom: string;
  /** Needed and not in the warehouse. */
  readonly short: number;
  /** Of it, asked for or being bought or made. */
  readonly coming: number;
  /** Of it, what nobody was asked to buy. */
  readonly missing: number;
  /** What brings the part on its way. */
  readonly papers: readonly NextPaper[];
  readonly wanted: readonly {
    readonly type: 'salesOrder' | 'workOrder';
    readonly id: string | null;
    readonly number: string | null;
    readonly qty: number;
  }[];
}

/** By item, what all the open orders and work orders miss. Goods the workshop makes are not bought, so they are not here. */
export async function allShortages(
  tx: DatabaseConnection,
): Promise<Shortage[]> {
  const balance = await balanceOf(tx);
  const made = new Set(
    balance.lines.filter((line) => line.hasBom).map((line) => line.id),
  );
  return [...balance.shares]
    .flatMap(([itemId, shares]): Shortage[] => {
      const needs = shares
        .filter(({ demand }) => !(demand.lineId && made.has(demand.lineId)))
        .map((share) => ({ share, need: needOf(balance, itemId, share) }))
        .filter(({ need }) => need.unserved > EPSILON);
      if (!needs.length) return [];
      const sum = (of: (need: MaterialNeed) => number): number =>
        roundTo(
          needs.reduce((total, { need }) => total + of(need), 0),
          6,
        );
      const [{ need: first }] = needs;
      return [
        {
          itemId,
          itemName: first.itemName,
          uom: first.uom,
          short: sum(({ unserved }) => unserved),
          coming: sum(({ unserved, missing }) =>
            Math.max(unserved - missing, 0),
          ),
          missing: sum(({ missing }) => missing),
          papers: [
            ...new Map(
              needs.flatMap(({ need }) =>
                need.papers.map(
                  (paper) => [`${paper.type}:${paper.id}`, paper] as const,
                ),
              ),
            ).values(),
          ],
          wanted: needs.map(({ share: { demand }, need }) => ({
            type: demand.type,
            id: demand.id,
            number: demand.number,
            qty: need.unserved,
          })),
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(b.missing > EPSILON) - Number(a.missing > EPSILON) ||
        a.itemName.localeCompare(b.itemName, 'vi'),
    );
}
