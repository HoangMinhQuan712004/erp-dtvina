import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { dateText, text } from '../../../accounting/records.js';
import {
  ORDER_OPEN,
  readOrder,
  type Order,
  type Row,
} from '../../../manufacturing/material-common.js';
import {
  PRODUCT_ORDERS,
  sliceOfRow,
  slicesOf,
} from '../../../manufacturing/work-order-products.js';
import { CONTRACTS } from '../contract/types.js';
import { GOODS_ISSUE_ITEMS, GOODS_ISSUES } from '../goods/types.js';
import { balanceOf, workTag, type Balance } from '../order/balance.js';
import { materialsOf, shareOfLine, stockOfLine } from '../order/next.js';
import {
  nothingIssued,
  receivable,
  takesMaterial,
} from '../output/material.js';
import { holds, latestInspections } from '../quality/gate.js';
import { INSPECTIONS } from '../quality/types.js';
import { materialState, plannedEnd } from './read.js';
import { headsOf, namesIn, operationsOf } from './store.js';

/**
 * The road of a work order in six steps, from its release to the goods at the customer's: where each stands, one figure, its papers
 * and, for one that is held up, why. It decides nothing of its own: what may be written is asked of `../output/`, `../quality/`
 * and the core, and the material of `../order/balance.ts`.
 */
const EPSILON = 1e-6;
const UNCONFIRMED: readonly string[] = ['draft', 'returned', 'review'];
const MOST_PAPERS = 20;

export const STEP_KEYS = [
  'release',
  'materials',
  'make',
  'check',
  'receive',
  'ship',
] as const;
export type StepKey = (typeof STEP_KEYS)[number];
/** Not yet, under way, done, held up. */
export type StepState = 'waiting' | 'doing' | 'done' | 'blocked';

export interface StepPaper {
  readonly type: string;
  readonly id: string | null;
  readonly number: string | null;
  readonly status: string;
}
/** Why a step is held up, or stands where it does; the words are the client's (`dtvPlan.why.<code>`). */
export type WhyCode =
  | 'draft'
  | 'review'
  | 'paused'
  | 'notNeeded'
  | 'missing'
  | 'waits'
  | 'noOperations'
  | 'noMaterial'
  | 'unchecked'
  | 'failed'
  | 'lacking'
  | 'held'
  | 'heldMany'
  | 'forStock';
export interface Why {
  readonly code: WhyCode;
  readonly count: number;
  readonly date: string | null;
  readonly paper: StepPaper | null;
}
export interface WorkStep {
  readonly key: StepKey;
  readonly state: StepState;
  /** "Phay 40/100", "3/5 loại": null where there is nothing to count. */
  readonly done: number | null;
  readonly total: number | null;
  /** `done` and `total` of `ship` count lines of the order, not goods: they are in several units. */
  readonly byLine: boolean;
  /** The operation the figure of `make` is of. */
  readonly operation: string | null;
  /** Of `check`: the figures of one inspection, the one that holds the goods back or else the newest. Never several added up. */
  readonly inspected: {
    /** Null: the order as a whole. */
    readonly operation: string | null;
    readonly passed: number;
    readonly checked: number;
  } | null;
  readonly why: Why | null;
  readonly papers: readonly StepPaper[];
}
export interface RoadOrder {
  readonly type: 'salesOrder';
  readonly id: string | null;
  readonly number: string | null;
  readonly customerId: string | null;
  readonly customerName: string | null;
  readonly due: string | null;
  readonly contract: {
    readonly type: 'dtvContract';
    readonly id: string | null;
    readonly number: string | null;
  } | null;
}
export interface Road {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly uom: string;
  readonly priority: string;
  readonly assignee: string | null;
  readonly plannedEnd: string | null;
  /** Of one that is done: the day the last of its goods came in. */
  readonly finishedOn: string | null;
  readonly orders: readonly RoadOrder[];
  readonly steps: readonly WorkStep[];
  /** What of its goods the warehouse can send to a customer now, in the unit of the order line. */
  readonly ready: readonly {
    readonly orderId: string;
    readonly lineId: string;
    readonly take: number;
  }[];
}

const why = (code: WhyCode, more: Partial<Omit<Why, 'code'>> = {}): Why => ({
  code,
  count: 0,
  date: null,
  paper: null,
  ...more,
});

const paperOf = (type: string, row: Row): StepPaper => ({
  type,
  id: String(row.id),
  number: text(row.number),
  status: text(row.status) ?? '',
});

async function papersFor(
  tx: DatabaseConnection,
  type: string,
  table: string,
  orderId: string,
): Promise<StepPaper[]> {
  const rows = await tx.query
    .selectFrom(table)
    .select(['id', 'number', 'status'])
    .where('workOrderId', '=', orderId)
    .where('status', '!=', 'cancelled')
    .orderBy('createdAt')
    .limit(MOST_PAPERS)
    .execute<Row>();
  return rows.map((row) => paperOf(type, row));
}

interface Sold {
  readonly lines: readonly Row[];
  readonly orderIds: readonly string[];
}

/** The lines of the sales orders it is made for. */
async function soldOf(tx: DatabaseConnection, order: Order): Promise<Sold> {
  const parts = await tx.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['salesOrderId', 'salesOrderLineId'])
    .where('documentId', '=', String(order.head.id))
    .execute<Row>();
  const unique = (values: readonly unknown[]): string[] => [
    ...new Set(values.flatMap((value) => text(value) ?? [])),
  ];
  const lineIds = unique([
    order.head.salesOrderLineId,
    ...parts.map((row) => row.salesOrderLineId),
  ]);
  const lines = lineIds.length
    ? await tx.query
        .selectFrom('salesOrderItems')
        .select([
          'id',
          'documentId',
          'qty',
          'deliveredQty',
          'conversionFactor',
          'stockUom',
          'quotationItem',
        ])
        .where('id', 'in', lineIds)
        .execute<Row>()
    : [];
  return {
    lines,
    orderIds: unique([
      order.head.salesOrderId,
      ...parts.map((row) => row.salesOrderId),
      ...lines.map((row) => row.documentId),
    ]),
  };
}

/** The orders with their customers and the contract signed on the quotation they were made from. */
async function roadOrders(
  tx: DatabaseConnection,
  { lines, orderIds }: Sold,
): Promise<RoadOrder[]> {
  if (!orderIds.length) return [];
  const heads = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'number', 'customer', 'customerName', 'deliveryDate'])
    .where('id', 'in', [...orderIds])
    .execute<Row>();
  const quoted = [
    ...new Set(lines.flatMap((line) => text(line.quotationItem) ?? [])),
  ];
  const quotations = new Map(
    (quoted.length
      ? await tx.query
          .selectFrom('quotationItems')
          .select(['id', 'documentId'])
          .where('id', 'in', quoted)
          .execute<Row>()
      : []
    ).map((row) => [String(row.id), String(row.documentId)]),
  );
  const contracts = quotations.size
    ? await tx.query
        .selectFrom(CONTRACTS)
        .select(['id', 'number', 'quotation'])
        .where('quotation', 'in', [...new Set(quotations.values())])
        .where('status', '!=', 'cancelled')
        .orderBy('createdAt', 'desc')
        .execute<Row>()
    : [];
  return heads.map((head): RoadOrder => {
    const from = new Set(
      lines.flatMap((line) =>
        line.documentId === head.id
          ? (quotations.get(text(line.quotationItem) ?? '') ?? [])
          : [],
      ),
    );
    const contract = contracts.find((row) => from.has(String(row.quotation)));
    return {
      type: 'salesOrder',
      id: String(head.id),
      number: text(head.number),
      customerId: text(head.customer),
      customerName: text(head.customerName),
      due: dateText(head.deliveryDate),
      contract: contract
        ? {
            type: 'dtvContract',
            id: String(contract.id),
            number: text(contract.number),
          }
        : null,
    };
  });
}

/** How many kinds of material have gone to the workshop in full, of how many. */
function kindsOut(order: Order): {
  readonly out: number;
  readonly all: number;
} {
  const kinds = new Map<string, boolean>();
  for (const row of order.items) {
    const required = numberOf(row.requiredStockQty);
    if (row.includeItemInManufacturing === false || required <= 0) continue;
    const item = String(row.itemId);
    kinds.set(
      item,
      (kinds.get(item) ?? true) &&
        numberOf(row.transferredQty) >= required - EPSILON,
    );
  }
  return {
    out: [...kinds.values()].filter(Boolean).length,
    all: kinds.size,
  };
}

/** The road of one work order; `balance` is read here when the caller has none. */
export async function roadOf(
  tx: DatabaseConnection,
  orderId: string,
  shared?: Balance,
): Promise<Road> {
  const balance = shared ?? (await balanceOf(tx));
  const order = await readOrder(tx, orderId);
  const { head } = order;
  const status = text(head.status) ?? '';
  const confirmed = !UNCONFIRMED.includes(status);
  const open = ORDER_OPEN.includes(status);
  const sold = await soldOf(tx, order);
  const own = (await operationsOf(tx, [orderId])).get(orderId) ?? [];
  const nothing = {
    done: null,
    total: null,
    byLine: false,
    operation: null,
    inspected: null,
    why: null,
  };

  const release: WorkStep = {
    ...nothing,
    key: 'release',
    state: confirmed ? 'done' : 'doing',
    why: confirmed ? null : why(status === 'review' ? 'review' : 'draft'),
    papers: [],
  };

  // ------------------------------------------------------------------------------------------------------------- materials
  const takes = takesMaterial(order);
  const { out, all } = kindsOut(order);
  const stock = materialState(materialsOf(balance, workTag(orderId)));
  const short = stock.state === 'missing' || stock.state === 'waits';
  const materials: WorkStep = {
    ...nothing,
    key: 'materials',
    state: !confirmed
      ? 'waiting'
      : !takes || out >= all
        ? 'done'
        : short
          ? 'blocked'
          : 'doing',
    ...(takes ? { done: out, total: all } : {}),
    why: !takes
      ? why('notNeeded')
      : short && out < all
        ? why(stock.state === 'missing' ? 'missing' : 'waits', {
            count: stock.count,
            date: stock.date,
          })
        : null,
    papers: await papersFor(
      tx,
      'manufactureTransfer',
      'manufactureTransfers',
      orderId,
    ),
  };

  // ------------------------------------------------------------------------------------------------------------ operations
  const { operations } = order;
  const at =
    operations.find((row) => row.status !== 'completed') ?? operations.at(-1);
  const worked = operations.some((row) => numberOf(row.completedQty) > 0);
  const allDone =
    operations.length > 0 &&
    operations.every((row) => row.status === 'completed');
  const bare = nothingIssued(order);
  const firstDone = operations[0]?.status === 'completed';
  const make: WorkStep = {
    ...nothing,
    key: 'make',
    state: !confirmed
      ? 'waiting'
      : !operations.length || allDone
        ? 'done'
        : bare
          ? firstDone
            ? 'blocked'
            : worked
              ? 'doing'
              : 'waiting'
          : 'doing',
    ...(at
      ? {
          operation:
            (await namesIn(tx, 'operations', [text(at.operationId)])).get(
              text(at.operationId) ?? '',
            ) ?? '',
          done: numberOf(at.completedQty),
          total: numberOf(sliceOfRow(order, String(at.id)).head.qty),
        }
      : {}),
    why: !operations.length
      ? why('noOperations')
      : confirmed && !allDone && bare && firstDone
        ? why('noMaterial')
        : null,
    papers: [],
  };

  // ------------------------------------------------------------------------------------------------- inspection and receipt
  const loss = numberOf(head.processLossQty);
  const produced = numberOf(head.producedQty);
  const whole = Math.max(roundTo(numberOf(head.qty) - loss, 6), 0);
  const received = produced > 0 && produced >= whole - EPSILON;
  const inspections = await latestInspections(tx, orderId);
  const failed = inspections.find(holds);
  const said = failed ?? inspections[0];
  const figures = said
    ? await tx.query
        .selectFrom(INSPECTIONS)
        .select(['checkedQty', 'passedQty'])
        .where('id', '=', said.id)
        .executeTakeFirst<Row>()
    : undefined;
  const looked = new Set(inspections.map(({ operationId }) => operationId));
  const nameOf = new Map(
    own.map(({ operationId, operationName }) => [operationId, operationName]),
  );
  const kindsLooked = [...nameOf.keys()].filter((one) => looked.has(one));
  // Nothing comes after them: the last of each good of the order. An inspection of the whole order looks at what they made.
  const last = own.filter(
    ({ place }) => !own.some(({ before }) => before.includes(place)),
  );
  const lastLooked =
    looked.has(null) ||
    (last.length > 0 &&
      last.every(({ operationId }) => looked.has(operationId)));
  const failure = failed
    ? why('failed', {
        paper: {
          type: 'dtvInspection',
          id: failed.id,
          number: failed.number,
          status: 'approved',
        },
      })
    : null;
  const made = operations.length ? worked : !bare;
  const check: WorkStep = {
    ...nothing,
    key: 'check',
    state: !confirmed
      ? 'waiting'
      : failed
        ? 'blocked'
        : // Nothing asks for an inspection: finished goods all taken in without one wait for none.
          received || (lastLooked && (allDone || !operations.length))
          ? 'done'
          : inspections.length || made
            ? 'doing'
            : 'waiting',
    ...(kindsLooked.length
      ? { done: kindsLooked.length, total: nameOf.size }
      : {}),
    inspected:
      said && figures
        ? {
            operation: said.operationId
              ? (nameOf.get(said.operationId) ?? null)
              : null,
            passed: numberOf(figures.passedQty),
            checked: numberOf(figures.checkedQty),
          }
        : null,
    why:
      failure ??
      (confirmed && !inspections.length && (made || received)
        ? why('unchecked')
        : null),
    papers: await papersFor(tx, 'dtvInspection', INSPECTIONS, orderId),
  };
  const waiting = open ? slicesOf(order).map(receivable) : [];
  // Of an order without operations every piece counts as made; with nothing issued it is not.
  const ready = waiting.some(({ qty }) => qty > 0) && (made || !takes);
  const lacking = new Set(
    waiting.flatMap((one) => one.lacking.map(({ itemId }) => itemId)),
  ).size;
  const receive: WorkStep = {
    ...nothing,
    key: 'receive',
    state: !confirmed
      ? 'waiting'
      : received
        ? 'done'
        : ready && (failed || lacking)
          ? 'blocked'
          : ready || produced > 0
            ? 'doing'
            : 'waiting',
    done: produced,
    total: whole,
    why:
      !received && ready
        ? (failure ?? (lacking ? why('lacking', { count: lacking }) : null))
        : null,
    papers: await papersFor(
      tx,
      'manufactureEntry',
      'manufactureEntries',
      orderId,
    ),
  };

  // -------------------------------------------------------------------------------------------------------------- delivery
  const inStock = (row: Row): number =>
    numberOf(row.qty) * (numberOf(row.conversionFactor) || 1);
  const ordered = roundTo(
    sold.lines.reduce((total, row) => total + inStock(row), 0),
    6,
  );
  const delivered = roundTo(
    sold.lines.reduce(
      (total, row) =>
        total +
        numberOf(row.deliveredQty) * (numberOf(row.conversionFactor) || 1),
      0,
    ),
    6,
  );
  const gone = sold.lines.filter(
    (row) => numberOf(row.deliveredQty) >= numberOf(row.qty) - EPSILON,
  ).length;
  // Pieces and sets are not added up.
  const byLine = new Set(sold.lines.map((row) => text(row.stockUom))).size > 1;
  const lineIds = new Set(sold.lines.map((row) => String(row.id)));
  const lots = balance.lines.flatMap((line) => {
    const share = lineIds.has(line.id) ? shareOfLine(balance, line) : undefined;
    return share ? [{ line, ...stockOfLine(line, share) }] : [];
  });
  const canLeave = lots.flatMap(({ line, ready: own }) => {
    const take = roundTo(own / line.factor, 6);
    return take > EPSILON
      ? [{ orderId: line.orderId, lineId: line.id, take }]
      : [];
  });
  const keepers = new Map(
    lots
      .flatMap(({ rivals }) => rivals)
      .map((one) => [`${one.type}:${one.id}`, one]),
  );
  const [keeper] = keepers.values();
  const kept =
    confirmed && !canLeave.length && keeper
      ? why(keepers.size > 1 ? 'heldMany' : 'held', {
          count: roundTo(
            lots.reduce((total, { held }) => total + held, 0),
            6,
          ),
          paper:
            keepers.size > 1
              ? null
              : {
                  type: keeper.type,
                  id: keeper.id,
                  number: keeper.number,
                  status: '',
                },
        })
      : null;
  const slips = lineIds.size
    ? await tx.query
        .selectFrom(`${GOODS_ISSUE_ITEMS} as l`)
        .innerJoin(`${GOODS_ISSUES} as s`, 's.id', 'l.documentId')
        .select(['s.id', 's.number', 's.status', 's.createdAt'])
        .where('l.salesOrderItemId', 'in', [...lineIds])
        .where('s.status', '!=', 'cancelled')
        .orderBy('s.createdAt')
        .execute<Row>()
    : [];
  const ship: WorkStep = {
    ...nothing,
    key: 'ship',
    state: !lineIds.size
      ? received
        ? 'done'
        : 'waiting'
      : gone === sold.lines.length
        ? 'done'
        : confirmed && (canLeave.length > 0 || delivered > 0)
          ? 'doing'
          : 'waiting',
    ...(!lineIds.size
      ? {}
      : byLine
        ? {
            byLine,
            done: gone,
            total: sold.lines.length,
          }
        : { done: delivered, total: ordered }),
    why: lineIds.size ? kept : why('forStock'),
    papers: [
      ...new Map(
        slips.map((row) => [String(row.id), paperOf('dtvGoodsIssue', row)]),
      ).values(),
    ].slice(0, MOST_PAPERS),
  };

  const steps = [release, materials, make, check, receive, ship];
  const plan = (await headsOf(tx, [orderId]))(orderId);
  const entered =
    status === 'completed'
      ? await tx.query
          .selectFrom('manufactureEntries')
          .select(['postingDate'])
          .where('workOrderId', '=', orderId)
          .where('status', 'in', ['approved', 'active', 'completed'])
          .orderBy('postingDate', 'desc')
          .executeTakeFirst<Row>()
      : undefined;
  const uomId = text(head.uomId);
  return {
    id: orderId,
    number: text(head.number),
    status,
    uom: (await namesIn(tx, 'uoms', [uomId])).get(uomId ?? '') ?? '',
    priority: plan.priority,
    assignee: plan.assignee,
    plannedEnd: plannedEnd(own),
    finishedOn: dateText(entered?.postingDate),
    orders: await roadOrders(tx, sold),
    // On hold nothing goes on, though what was held up stays said; over, nothing is waited for any more.
    steps:
      open || !confirmed ? steps : steps.map((one) => stopped(one, status)),
    ready: confirmed ? canLeave : [],
  };
}

/** A step of an order on hold, done, closed or cancelled: goods already made can still leave. */
function stopped(step: WorkStep, status: string): WorkStep {
  if (step.state === 'done' || step.key === 'ship') return step;
  return status === 'paused' && step.state !== 'waiting'
    ? { ...step, state: 'blocked', why: why('paused') }
    : { ...step, state: 'waiting', why: null };
}

/** Where the order stands now: the first step held up, else the first under way, else the first not begun. */
export const currentStep = ({ steps }: Pick<Road, 'steps'>): WorkStep | null =>
  steps.find(({ state }) => state === 'blocked') ??
  steps.find(({ state }) => state === 'doing') ??
  steps.find(({ state }) => state === 'waiting') ??
  null;
