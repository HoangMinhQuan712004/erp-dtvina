import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../../../accounting/records.js';
import { PRODUCT_ORDERS } from '../../../manufacturing/work-order-products.js';
import { MATERIAL_REQUEST } from '../../../purchasing/request-types.js';
import {
  DTV_GOODS_ISSUE,
  GOODS_ISSUE_ITEMS,
  GOODS_ISSUES,
} from '../goods/types.js';
import {
  balanceOf,
  ORDER_NOTE,
  WORK_NOTE,
  type Balance,
} from '../order/balance.js';
import { DTV_INSPECTION, INSPECTIONS } from '../quality/types.js';
import { ordersNamed, type OrderRef } from './read.js';
import { currentStep, roadOf, type Road, type WorkStep } from './steps.js';

type Row = Record<string, unknown>;

/** The papers that say which work order and which order they belong to. */
export const CHAINED = [
  'manufactureTransfer',
  'manufactureEntry',
  DTV_INSPECTION,
  MATERIAL_REQUEST,
  DTV_GOODS_ISSUE,
] as const;
export type Chained = (typeof CHAINED)[number];

/** As many work orders as a paper names; a request may serve many. */
const MOST = 6;

const TABLES: Readonly<Partial<Record<Chained, string>>> = {
  manufactureTransfer: 'manufactureTransfers',
  manufactureEntry: 'manufactureEntries',
  [DTV_INSPECTION]: INSPECTIONS,
};

export interface WorkNow {
  readonly type: 'workOrder';
  readonly id: string | null;
  readonly number: string | null;
  /** Where it stands; null once it is over. */
  readonly step: Pick<
    WorkStep,
    'key' | 'state' | 'operation' | 'done' | 'total'
  > | null;
  readonly why: string | null;
  readonly plannedEnd: string | null;
  readonly orders: readonly OrderRef[];
}
export interface Chain {
  readonly works: readonly WorkNow[];
  /** The orders the paper is for; those of its work orders when it names none itself. */
  readonly orders: readonly OrderRef[];
}

const unique = (values: readonly unknown[]): string[] => [
  ...new Set(values.flatMap((value) => text(value) ?? [])),
];

const nowOf = (road: Road): WorkNow => {
  const step = currentStep(road);
  return {
    type: 'workOrder',
    id: road.id,
    number: road.number,
    step: step && {
      key: step.key,
      state: step.state,
      operation: step.operation,
      done: step.done,
      total: step.total,
    },
    why: step?.why?.code ?? null,
    plannedEnd: road.plannedEnd,
    orders: road.orders.map(({ type, id, number, customerName, due }) => ({
      type,
      id,
      number,
      customerName,
      due,
    })),
  };
};

/** Where each of these work orders stands now, by its id. */
export async function worksNow(
  tx: DatabaseConnection,
  orderIds: readonly string[],
  shared?: Balance,
): Promise<Map<string, WorkNow>> {
  const out = new Map<string, WorkNow>();
  if (!orderIds.length) return out;
  const balance = shared ?? (await balanceOf(tx));
  for (const id of new Set(orderIds))
    out.set(id, nowOf(await roadOf(tx, id, balance)));
  return out;
}

/** The ids of the work orders and of the sales orders a paper names. */
async function namedBy(
  tx: DatabaseConnection,
  type: Chained,
  id: string,
): Promise<{ readonly works: string[]; readonly orders: string[] }> {
  const table = TABLES[type];
  if (table) {
    const row = await tx.query
      .selectFrom(table)
      .select(['workOrderId'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    return { works: unique([row?.workOrderId]), orders: [] };
  }
  if (type === MATERIAL_REQUEST) {
    const head = await tx.query
      .selectFrom('materialRequests')
      .select(['remarks'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    const lines = await tx.query
      .selectFrom('materialRequestItems')
      .select(['workOrder'])
      .where('documentId', '=', id)
      .execute<Row>();
    const note = text(head?.remarks) ?? '';
    // Known again by the core's own notes, as in `../order/balance.ts`.
    const noted = async (
      from: string,
      collection: string,
    ): Promise<string[]> => {
      if (!note.startsWith(from)) return [];
      const row = await tx.query
        .selectFrom(collection)
        .select(['id'])
        .where('number', '=', note.slice(from.length))
        .executeTakeFirst<Row>();
      return unique([row?.id]);
    };
    return {
      works: unique([
        ...lines.map((line) => line.workOrder),
        ...(await noted(WORK_NOTE, 'workOrders')),
      ]),
      orders: await noted(ORDER_NOTE, 'salesOrders'),
    };
  }
  const slip = await tx.query
    .selectFrom(GOODS_ISSUES)
    .select(['salesOrderId'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  const lines = await tx.query
    .selectFrom(GOODS_ISSUE_ITEMS)
    .select(['salesOrderId', 'salesOrderItemId'])
    .where('documentId', '=', id)
    .execute<Row>();
  const lineIds = unique(lines.map((line) => line.salesOrderItemId));
  const own = lineIds.length
    ? await tx.query
        .selectFrom('workOrders')
        .select(['id'])
        .where('salesOrderLineId', 'in', lineIds)
        .where('status', '!=', 'cancelled')
        .execute<Row>()
    : [];
  const parts = lineIds.length
    ? await tx.query
        .selectFrom(`${PRODUCT_ORDERS} as p`)
        .innerJoin('workOrders as w', 'w.id', 'p.documentId')
        .select(['w.id'])
        .where('p.salesOrderLineId', 'in', lineIds)
        .where('w.status', '!=', 'cancelled')
        .execute<Row>()
    : [];
  return {
    works: unique([...own, ...parts].map((row) => row.id)),
    orders: unique([
      slip?.salesOrderId,
      ...lines.map((line) => line.salesOrderId),
    ]),
  };
}

/** What a paper belongs to: its work orders, where each stands now, and the orders they are for. */
export async function chainOf(
  tx: DatabaseConnection,
  type: Chained,
  id: string,
): Promise<Chain> {
  const named = await namedBy(tx, type, id);
  const works = [...(await worksNow(tx, named.works.slice(0, MOST))).values()];
  const own = await ordersNamed(tx, named.orders);
  return {
    works,
    orders: named.orders.length
      ? named.orders.flatMap((one) => own.get(one) ?? [])
      : [
          ...new Map(
            works.flatMap(({ orders }) =>
              orders.map((order) => [order.id, order] as const),
            ),
          ).values(),
        ],
  };
}
