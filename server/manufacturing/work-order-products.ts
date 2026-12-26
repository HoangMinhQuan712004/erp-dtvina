/**
 * A work order that makes several items (storage/ui-workflow/qt-bo-o/giao-tao-lenh.md, part B). Its head has no item and no BOM
 * of its own; each finished good is a row of `workOrderProducts`, with its operation rows and its share of every material row.
 *
 * Nothing is computed a second way for it: `slicesOf` gives one "order of one item" for each finished good, in the shape
 * `readOrder` gives, and every figure of Sản xuất (losses, what comes before, what is left, the refusal of making too much, cost
 * by quantity) runs on a slice. An order of one item from one sales order line has no such rows and is its own slice.
 */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { Order, Row } from './material-common.js';

export const PRODUCTS = 'workOrderProducts';
export const PRODUCT_ORDERS = 'workOrderProductOrders';
export const ITEM_SHARES = 'workOrderItemShares';

/** The statuses a work order counts for its sales order (ERPNext `docstatus = 1`, work_order status.py:538). */
export const SUBMITTED_ORDER = [
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
] as const;

/** Every order that was not thrown away: drafts and orders in approval too ("Đã có lệnh"). */
export const ANY_ORDER = [
  'draft',
  'review',
  'returned',
  ...SUBMITTED_ORDER,
] as const;

export const isMulti = (order: Pick<Order, 'products'>): boolean =>
  (order.products?.length ?? 0) > 0;

/** The finished goods of one unit are added up; of different units only their count means something. */
export function sameUnit(products: readonly Row[]): string | null {
  const units = new Set(products.map((row) => text(row.uomId)));
  return units.size === 1 ? [...units][0] : null;
}

/** The part of the order's extra cost one finished good carries: by quantity, else (units differ) by planned operating cost. */
function weightOf(order: Order, product: Row): number {
  const products = order.products ?? [];
  const by = (field: string): number | null => {
    const total = products.reduce((all, row) => all + numberOf(row[field]), 0);
    return total > 0 ? numberOf(product[field]) / total : null;
  };
  return (
    (sameUnit(products) ? by('qty') : by('plannedOperatingCost')) ??
    1 / Math.max(products.length, 1)
  );
}

/** What of a material is still in the workshop, split by what each finished good still has to make of it. */
function leftShares(order: Order, item: Row): Map<string, number> {
  const left = Math.max(
    numberOf(item.transferredQty) -
      numberOf(item.returnedQty) -
      numberOf(item.consumedQty),
    0,
  );
  const needs = new Map<string, number>();
  for (const share of order.shares ?? []) {
    if (share.workOrderItemId !== item.id) continue;
    const product = order.products?.find((row) => row.id === share.productId);
    const qty = numberOf(product?.qty);
    const open = Math.max(
      qty -
        numberOf(product?.producedQty) -
        numberOf(product?.processLossQty),
      0,
    );
    needs.set(
      String(share.productId),
      qty > 0 ? (numberOf(share.requiredStockQty) * open) / qty : 0,
    );
  }
  const total = [...needs.values()].reduce((all, value) => all + value, 0);
  return new Map(
    [...needs].map(([id, value]) => [
      id,
      total > 0 ? roundTo((left * value) / total, 9) : 0,
    ]),
  );
}

function slice(order: Order, product: Row): Order {
  const id = String(product.id);
  const qty = numberOf(product.qty);
  const done =
    numberOf(product.producedQty) + numberOf(product.processLossQty);
  const items = order.items.flatMap((item) => {
    const share = order.shares?.find(
      (row) => row.workOrderItemId === item.id && row.productId === id,
    );
    if (!share) return [];
    const required = numberOf(share.requiredStockQty);
    // What went into the goods already made, and this good's part of what still lies in the workshop.
    const used = qty > 0 ? roundTo((required * done) / qty, 9) : 0;
    return [
      {
        ...item,
        requiredQty: share.requiredQty,
        requiredStockQty: share.requiredStockQty,
        transferredQty: roundTo(
          used + (leftShares(order, item).get(id) ?? 0),
          9,
        ),
        consumedQty: used,
        returnedQty: 0,
      },
    ];
  });
  const extra = roundTo(
    numberOf(order.head.additionalOperatingCost) * weightOf(order, product),
    9,
  );
  return {
    head: {
      ...order.head,
      itemId: product.itemId,
      itemName: product.itemName,
      bomId: product.bomId,
      uomId: product.uomId,
      qty: product.qty,
      producedQty: product.producedQty,
      processLossQty: product.processLossQty,
      fgWarehouseId: product.fgWarehouseId ?? order.head.fgWarehouseId,
      plannedOperatingCost: product.plannedOperatingCost,
      actualOperatingCost: product.actualOperatingCost,
      additionalOperatingCost: extra,
      totalOperatingCost: roundTo(
        extra +
          (numberOf(product.actualOperatingCost) ||
            numberOf(product.plannedOperatingCost)),
        9,
      ),
    },
    items,
    operations: order.operations.filter(
      (row) => row.workOrderProductId === id,
    ),
    products: order.products,
    shares: order.shares,
    productId: id,
  };
}

/** One "order of one item" for each finished good; an order with no finished good rows is its own. */
export const slicesOf = (order: Order): Order[] =>
  isMulti(order) && !order.productId
    ? order.products!.map((product) => slice(order, product))
    : [order];

/** The slice of one finished good; the order itself when it has none. `null` when the good is not one of the order's. */
export function sliceFor(
  order: Order,
  productId: string | null,
): Order | null {
  if (!isMulti(order) || order.productId) return order;
  const product = order.products!.find((row) => row.id === productId);
  return product ? slice(order, product) : null;
}

/** The slice an operation row belongs to. */
export function sliceOfRow(order: Order, rowId: string | null): Order {
  if (!isMulti(order)) return order;
  const row = order.operations.find((item) => item.id === rowId);
  return sliceFor(order, text(row?.workOrderProductId)) ?? order;
}

export interface OrderPart {
  readonly salesOrderId: string;
  readonly salesOrderLineId: string;
  readonly qty: number;
}

export interface LineWork {
  /** What the orders bring for the line (the sales order's `workOrderQty`, :722). */
  asked: number;
  /** What they have made (`producedQty`, :777). */
  made: number;
  readonly orders: { id: string; number: string; qty: number }[];
}

/** What an order brings: what it made, else what it asked less the loss; a closed one only what it made (status.py:631). */
const broughtBy = (status: unknown, row: Row): number => {
  const produced = numberOf(row.producedQty);
  return status === 'closed'
    ? produced
    : Math.max(
        produced,
        numberOf(row.qty) - numberOf(row.processLossQty),
      );
};

/** `total` shared out over the parts in turn; what is over goes to the last. */
function shareOut(total: number, parts: readonly number[]): number[] {
  let left = total;
  return parts.map((wanted, index) => {
    const take =
      index === parts.length - 1 ? left : Math.min(Math.max(left, 0), wanted);
    left = roundTo(left - take, 9);
    return roundTo(Math.max(take, 0), 9);
  });
}

/**
 * The work of each of these sales order lines, over the work orders in `statuses`: orders of one item name the line on their
 * head, the others in `workOrderProductOrders`, whose figures are shared to the earliest delivery first, so an order closed short
 * gives back to the latest. A fixed number of statements whatever the number of lines.
 */
export async function workOfLines(
  tx: DatabaseConnection,
  lineIds: readonly string[],
  statuses: readonly string[],
): Promise<Map<string, LineWork>> {
  const found = new Map<string, LineWork>(
    lineIds.map((id) => [id, { asked: 0, made: 0, orders: [] }]),
  );
  if (!lineIds.length) return found;
  const add = (
    lineId: string,
    order: Row,
    asked: number,
    made: number,
  ): void => {
    const line = found.get(lineId);
    if (!line) return;
    line.asked = roundTo(line.asked + asked, 9);
    line.made = roundTo(line.made + made, 9);
    line.orders.push({
      id: String(order.id),
      number: text(order.number) ?? '',
      qty: asked,
    });
  };
  const own = await tx.query
    .selectFrom('workOrders')
    .select([
      'id',
      'number',
      'status',
      'qty',
      'producedQty',
      'processLossQty',
      'salesOrderLineId',
    ])
    .where('salesOrderLineId', 'in', [...lineIds])
    .where('status', 'in', [...statuses])
    .orderBy('number')
    .execute<Row>();
  for (const row of own)
    add(
      String(row.salesOrderLineId),
      row,
      broughtBy(row.status, row),
      numberOf(row.producedQty),
    );
  const mine = await tx.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['productId'])
    .where('salesOrderLineId', 'in', [...lineIds])
    .execute<Row>();
  const productIds = [
    ...new Set(mine.flatMap((row) => text(row.productId) ?? [])),
  ];
  if (!productIds.length) return found;
  const products = await tx.query
    .selectFrom(PRODUCTS)
    .select(['id', 'documentId', 'qty', 'producedQty', 'processLossQty'])
    .where('id', 'in', productIds)
    .execute<Row>();
  const orders = await tx.query
    .selectFrom('workOrders')
    .select(['id', 'number', 'status'])
    .where('id', 'in', [
      ...new Set(products.map((row) => String(row.documentId))),
    ])
    .where('status', 'in', [...statuses])
    .orderBy('number')
    .execute<Row>();
  const parts = await tx.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['productId', 'salesOrderLineId', 'salesOrderId', 'qty', 'sort'])
    .where('productId', 'in', productIds)
    .execute<Row>();
  const days = await deliveryDays(tx, parts);
  for (const order of orders)
    for (const product of products.filter(
      (row) => row.documentId === order.id,
    )) {
      const own = parts
        .filter((part) => part.productId === product.id)
        .sort(
          (a, b) =>
            (days.get(String(a.salesOrderLineId)) ?? '9999').localeCompare(
              days.get(String(b.salesOrderLineId)) ?? '9999',
            ) || numberOf(a.sort) - numberOf(b.sort),
        );
      const wanted = own.map((part) => numberOf(part.qty));
      const asked = shareOut(broughtBy(order.status, product), wanted);
      const made = shareOut(numberOf(product.producedQty), wanted);
      own.forEach((part, index) =>
        add(String(part.salesOrderLineId), order, asked[index], made[index]),
      );
    }
  return found;
}

/** The delivery day of each line named (the line's, else its order's). */
async function deliveryDays(
  tx: DatabaseConnection,
  parts: readonly Row[],
): Promise<Map<string, string>> {
  const lineIds = [...new Set(parts.map((row) => String(row.salesOrderLineId)))];
  const orderIds = [...new Set(parts.map((row) => String(row.salesOrderId)))];
  if (!lineIds.length) return new Map();
  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select(['id', 'documentId', 'deliveryDate'])
    .where('id', 'in', lineIds)
    .execute<Row>();
  const heads = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'deliveryDate'])
    .where('id', 'in', orderIds)
    .execute<Row>();
  const byOrder = new Map(
    heads.map((row) => [String(row.id), dateText(row.deliveryDate)]),
  );
  return new Map(
    lines.flatMap((line) => {
      const day =
        dateText(line.deliveryDate) ?? byOrder.get(String(line.documentId));
      return day ? [[String(line.id), day] as const] : [];
    }),
  );
}

/** Writes `workOrderQty` and `producedQty` of these sales order lines from all their work orders. */
export async function refreshSalesOrderLines(
  tx: DatabaseConnection,
  lineIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(lineIds.filter(Boolean))];
  const work = await workOfLines(tx, ids, SUBMITTED_ORDER);
  if (!work.size) return;
  const sold = new Map(
    (
      await tx.query
        .selectFrom('salesOrderItems')
        .select(['id', 'stockQty'])
        .where('id', 'in', ids)
        .execute<Row>()
    ).map((row) => [String(row.id), numberOf(row.stockQty)]),
  );
  for (const [id, line] of work)
    await tx.query
      .updateTable('salesOrderItems')
      // What the order counts as made never passes what it asks; the rest is for stock (#273). `workOrderQty` stays
      // what the work orders bring, which planning reads.
      .set({
        workOrderQty: line.asked,
        producedQty: Math.min(line.made, sold.get(id) ?? line.made),
      })
      .where('id', '=', id)
      .execute();
}

/** Every sales order line a work order serves. */
export async function salesLinesOf(
  tx: DatabaseConnection,
  orderId: string,
): Promise<string[]> {
  const head = await tx.query
    .selectFrom('workOrders')
    .select(['salesOrderLineId'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const parts = await tx.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['salesOrderLineId'])
    .where('documentId', '=', orderId)
    .execute<Row>();
  return [
    ...new Set(
      [head?.salesOrderLineId, ...parts.map((row) => row.salesOrderLineId)]
        .map(text)
        .filter((id): id is string => !!id),
    ),
  ];
}

/** What the materials of each finished good come to, kept from the rules of a write until its rows have ids. */
export interface MaterialShare {
  readonly itemKey: string;
  readonly productItemId: string;
  readonly requiredQty: number;
  readonly requiredStockQty: number;
}

/** One material row for the whole order: by item, operation, the warehouse it is taken from and whether it is used up. */
export const materialKey = (row: Row): string =>
  [
    row.itemId,
    row.operationId ?? '',
    row.sourceWarehouseId ?? '',
    row.includeItemInManufacturing === false ||
    row.includeItemInManufacturing === 0
      ? '0'
      : '1',
  ].join('|');

/**
 * After a write of an order with finished good rows: its operation rows and order links are tied to the rows' new ids, the
 * shares of the materials are written again, and each row says which sales order lines it serves.
 */
export async function syncProducts(
  tx: DatabaseConnection,
  orderId: string,
  shares: readonly MaterialShare[] | null,
): Promise<void> {
  const products = await tx.query
    .selectFrom(PRODUCTS)
    .select(['id', 'itemId'])
    .where('documentId', '=', orderId)
    .orderBy('sort')
    .execute<Row>();
  const byItem = new Map(
    products.map((row) => [String(row.itemId), String(row.id)]),
  );
  for (const [itemId, productId] of byItem) {
    await tx.query
      .updateTable('workOrderOperations')
      .set({ workOrderProductId: productId })
      .where('documentId', '=', orderId)
      .where('productItemId', '=', itemId)
      .execute();
    await tx.query
      .updateTable(PRODUCT_ORDERS)
      .set({ productId })
      .where('documentId', '=', orderId)
      .where('itemId', '=', itemId)
      .execute();
  }
  // A finished good taken off the order lets go of its sales order lines.
  const links = await tx.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['id', 'itemId', 'salesOrderId', 'salesOrderLineId', 'qty', 'sort'])
    .where('documentId', '=', orderId)
    .orderBy('sort')
    .execute<Row>();
  const gone = links.filter((row) => !byItem.has(String(row.itemId)));
  if (gone.length)
    await tx.query
      .deleteFrom(PRODUCT_ORDERS)
      .where('id', 'in', gone.map((row) => String(row.id)))
      .execute();
  const orderIds = [...new Set(links.map((row) => String(row.salesOrderId)))];
  const numbers = new Map(
    orderIds.length
      ? (
          await tx.query
            .selectFrom('salesOrders')
            .select(['id', 'number'])
            .where('id', 'in', orderIds)
            .execute<Row>()
        ).map((row) => [String(row.id), text(row.number) ?? ''])
      : [],
  );
  for (const [itemId, productId] of byItem) {
    const parts = links
      .filter((row) => row.itemId === itemId)
      .map((row) => ({
        orderId: String(row.salesOrderId),
        number: numbers.get(String(row.salesOrderId)) ?? '',
        lineId: String(row.salesOrderLineId),
        qty: numberOf(row.qty),
      }));
    await tx.query
      .updateTable(PRODUCTS)
      .set({ orderParts: parts.length ? JSON.stringify(parts) : null })
      .where('id', '=', productId)
      .execute();
  }
  // `null`: the caller only tied links to the rows; the shares written with the order stay.
  if (!shares) return;
  await tx.query
    .deleteFrom(ITEM_SHARES)
    .where('documentId', '=', orderId)
    .execute();
  const items = await tx.query
    .selectFrom('workOrderItems')
    .select([
      'id',
      'itemId',
      'operationId',
      'sourceWarehouseId',
      'includeItemInManufacturing',
    ])
    .where('documentId', '=', orderId)
    .execute<Row>();
  const itemByKey = new Map(
    items.map((row) => [materialKey(row), String(row.id)]),
  );
  const rows = shares.flatMap((share) => {
    const workOrderItemId = itemByKey.get(share.itemKey);
    const productId = byItem.get(share.productItemId);
    return workOrderItemId && productId
      ? [
          {
            id: randomUUID(),
            documentId: orderId,
            workOrderItemId,
            productId,
            requiredQty: share.requiredQty,
            requiredStockQty: share.requiredStockQty,
          },
        ]
      : [];
  });
  if (rows.length)
    await tx.query.insertInto(ITEM_SHARES).values(rows).execute();
}

/** The head's names (one a line) as a task or a notice says them: the first and how many more. */
export function shortItems(value: unknown): string | null {
  const names = (text(value) ?? '').split('\n').filter(Boolean);
  return names.length > 1
    ? `${names[0]} và ${names.length - 1} mã nữa`
    : (names[0] ?? null);
}
