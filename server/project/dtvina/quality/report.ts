import type { DatabaseConnection } from '@nocobase/db';
import { z } from 'zod';

import { numberOf, roundTo } from '../../../accounting/posting-math.js';
import { text } from '../../../accounting/records.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import {
  ENTRY_COLLECTION,
  MANUFACTURE_ENTRY,
} from '../../../manufacturing/finished-goods.js';
import { PRODUCT_ORDERS } from '../../../manufacturing/work-order-products.js';
import { WORK_ORDER } from '../../../manufacturing/work-order-types.js';
import { CUSTOMER } from '../customer/profile.js';
import { columnOf, DefectSchema, defectsOf } from './defects.js';
import { holds, IN_FORCE, latestInspectionsOf } from './gate.js';
import { INSPECTIONS } from './types.js';

type Row = Record<string, unknown>;

/** The newest inspections with a defect one report adds up. */
export const MOST_REPORTED = 2000;
/** The states of a work order whose finished goods are still to come in. */
const RUNNING = ['approved', 'active', 'paused'];

const Party = z.object({ id: z.string(), name: z.string() });
export const ReportSchema = z.object({
  defects: z.array(
    DefectSchema.extend({
      /** The inspection still holds an order in work back: nobody inspected again with success or let it pass. */
      waiting: z.boolean(),
      /** Who the work order is for: nobody for one that fills the warehouse, several for one that serves several orders. */
      customers: z.array(Party),
    }),
  ),
  /** The person may see customers. */
  withCustomers: z.boolean(),
  /** There are more inspections in these days than were added up. */
  more: z.boolean(),
  /** Good pieces that came into the warehouse in these days by the entries of finished goods: without what was lost in making them. */
  made: z.number().nullable(),
  /** The work orders held back now, whatever the days asked for. */
  blocked: z.array(
    z.object({
      id: z.string(),
      number: z.string(),
      inspectionId: z.string(),
      inspectionNumber: z.string(),
    }),
  ),
});
export type DefectReport = z.infer<typeof ReportSchema>;

/** The customers of these work orders, by order: of the sales orders they are made for. */
async function customersOf(
  { query }: DatabaseConnection,
  orderIds: readonly string[],
): Promise<Map<string, Set<string>>> {
  const found = new Map<string, Set<string>>();
  if (!orderIds.length) return found;
  const heads = await query
    .selectFrom('workOrders')
    .select(['id', 'salesOrderId'])
    .where('id', 'in', [...orderIds])
    .execute<Row>();
  const parts = await query
    .selectFrom(PRODUCT_ORDERS)
    .select(['documentId', 'salesOrderId'])
    .where('documentId', 'in', [...orderIds])
    .execute<Row>();
  const pairs = [...heads, ...parts].flatMap((row) => {
    const sales = text(row.salesOrderId);
    return sales ? [[String(row.documentId ?? row.id), sales] as const] : [];
  });
  if (!pairs.length) return found;
  const orders = await query
    .selectFrom('salesOrders')
    .select(['id', CUSTOMER])
    .where('id', 'in', [...new Set(pairs.map(([, sales]) => sales))])
    .execute<Row>();
  const buyer = new Map(
    orders.map((row) => [String(row.id), text(row[CUSTOMER])]),
  );
  for (const [order, sales] of pairs) {
    const customer = buyer.get(sales);
    if (!customer) continue;
    const held = found.get(order) ?? new Set<string>();
    found.set(order, held.add(customer));
  }
  return found;
}

/** The running work orders an inspection may hold back. */
async function suspects(connection: DatabaseConnection): Promise<Row[]> {
  return connection.query
    .selectFrom(`${INSPECTIONS} as i`)
    .innerJoin('workOrders as o', 'o.id', 'i.workOrderId')
    .select(['o.id', 'o.number'])
    .where('i.result', '=', 'fail')
    .where('i.waivedAt', 'is', null)
    .where('i.status', 'in', IN_FORCE)
    .where('o.status', 'in', RUNNING)
    .execute<Row>();
}

/** Báo cáo lỗi: the defects of a period as the list has them, and what they are measured against. */
export async function defectReport(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  span: { readonly from: string; readonly to: string },
): Promise<DefectReport> {
  const sees = async (type: string): Promise<boolean> =>
    (await documents.roleScope(caller, documents.type(type), 'view')) !== false;
  // Refuses who may not view inspections.
  const defects = await defectsOf(
    connection,
    documents,
    caller,
    span,
    MOST_REPORTED,
  );
  const orderIds = [...new Set(defects.map((row) => row.workOrderId))];
  const running = new Map(
    (await suspects(connection)).map((row) => [
      String(row.id),
      text(row.number) ?? '',
    ]),
  );
  const latest = await latestInspectionsOf(connection, [
    ...new Set([...orderIds, ...running.keys()]),
  ]);
  const holding = new Set(
    [...latest.values()]
      .flat()
      .filter(holds)
      .map((one) => one.id),
  );
  const open = await documents.viewable(caller, WORK_ORDER, [
    ...running.keys(),
  ]);

  const withCustomers = await sees(CUSTOMER);
  const buyers = withCustomers
    ? await customersOf(connection, orderIds)
    : new Map<string, Set<string>>();
  const buyerIds = [
    ...(await documents.viewable(caller, CUSTOMER, [
      ...new Set([...buyers.values()].flatMap((ids) => [...ids])),
    ])),
  ];
  const names = await columnOf(connection, 'customers', 'name', buyerIds);

  let made: number | null = null;
  if (await sees(MANUFACTURE_ENTRY)) {
    const [sum] = await connection.query
      .selectFrom(ENTRY_COLLECTION)
      .select((eb) => [
        eb.fn.sum('fgCompletedQty').as('made'),
        eb.fn.sum('processLossQty').as('lost'),
      ])
      .where('status', 'in', IN_FORCE)
      .where('postingDate', '>=', span.from)
      .where('postingDate', '<=', span.to)
      .execute<Row>();
    made = roundTo(numberOf(sum?.made) - numberOf(sum?.lost), 9);
  }
  return {
    defects: defects.map((row) => ({
      ...row,
      waiting: running.has(row.workOrderId) && holding.has(row.inspectionId),
      customers: [...(buyers.get(row.workOrderId) ?? [])].flatMap((id) => {
        const name = names.get(id);
        return name === undefined ? [] : [{ id, name }];
      }),
    })),
    withCustomers,
    more: new Set(defects.map((row) => row.inspectionId)).size >= MOST_REPORTED,
    made,
    blocked: [...running].flatMap(([id, number]) => {
      const held = open.has(id) ? latest.get(id)?.find(holds) : undefined;
      return held
        ? [{ id, number, inspectionId: held.id, inspectionNumber: held.number }]
        : [];
    }),
  };
}
