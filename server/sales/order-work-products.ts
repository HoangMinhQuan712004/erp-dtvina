/**
 * The work orders of several items as `order-work.ts` sees them: one row for each sales order line such an order serves, shaped
 * like a work order of one item (`qty` what it makes for that line), and the lowering of that line's share alone.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import {
  ITEM_SHARES,
  PRODUCT_ORDERS,
  PRODUCTS,
  sameUnit,
  syncProducts,
} from '../manufacturing/work-order-products.js';
import type { Row } from './shared.js';

const EPSILON = 1e-9;

/** One row for each link of these lines to a work order of several items, in the statuses given. */
export async function linkedRows(
  tx: DatabaseConnection,
  lineIds: readonly string[],
  statuses: readonly string[],
): Promise<Row[]> {
  if (!lineIds.length) return [];
  const links = await tx.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['id', 'documentId', 'productId', 'salesOrderLineId', 'qty'])
    .where('salesOrderLineId', 'in', [...lineIds])
    .execute<Row>();
  if (!links.length) return [];
  const heads = await tx.query
    .selectFrom('workOrders')
    .selectAll()
    .where('id', 'in', [...new Set(links.map((row) => String(row.documentId)))])
    .where('status', 'in', [...statuses])
    .orderBy('number')
    .execute<Row>();
  const products = await tx.query
    .selectFrom(PRODUCTS)
    .selectAll()
    .where('id', 'in', [...new Set(links.map((row) => String(row.productId)))])
    .execute<Row>();
  return heads.flatMap((head) =>
    links
      .filter((link) => link.documentId === head.id)
      .flatMap((link) => {
        const product = products.find((row) => row.id === link.productId);
        if (!product) return [];
        return [
          {
            ...head,
            salesOrderLineId: link.salesOrderLineId,
            bomId: product.bomId,
            itemName: product.itemName,
            qty: numberOf(link.qty),
            producedQty: Math.min(
              numberOf(product.producedQty),
              numberOf(link.qty),
            ),
            linkId: link.id,
            productId: product.id,
            productQty: numberOf(product.qty),
          },
        ];
      }),
  );
}

/** How many finished goods the order makes and how many sales order links it holds. */
export async function sizeOf(
  tx: DatabaseConnection,
  orderId: string,
): Promise<{ readonly products: number; readonly linkIds: readonly string[] }> {
  const products = await tx.query
    .selectFrom(PRODUCTS)
    .select(['id'])
    .where('documentId', '=', orderId)
    .execute<Row>();
  const links = await tx.query
    .selectFrom(PRODUCT_ORDERS)
    .select(['id'])
    .where('documentId', '=', orderId)
    .execute<Row>();
  return {
    products: products.length,
    linkIds: links.map((row) => String(row.id)),
  };
}

/** The head's own sums after its finished goods changed (`buildProducts` writes them the same way). */
async function writeHead(
  tx: DatabaseConnection,
  orderId: string,
  userId: string,
): Promise<void> {
  const products = await tx.query
    .selectFrom(PRODUCTS)
    .selectAll()
    .where('documentId', '=', orderId)
    .orderBy('sort')
    .execute<Row>();
  const head = await tx.query
    .selectFrom('workOrders')
    .select(['additionalOperatingCost', 'actualOperatingCost'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const unit = sameUnit(products);
  const sum = (field: string): number =>
    roundTo(
      products.reduce((all, row) => all + numberOf(row[field]), 0),
      9,
    );
  const planned = sum('plannedOperatingCost');
  await tx.query
    .updateTable('workOrders')
    .set({
      qty: unit ? sum('qty') : products.length,
      itemName: products.map((row) => String(row.itemName)).join('\n'),
      plannedOperatingCost: planned,
      totalOperatingCost: roundTo(
        numberOf(head?.additionalOperatingCost) +
          (numberOf(head?.actualOperatingCost) || planned),
        9,
      ),
      updatedById: userId,
      updatedAt: new Date(),
    })
    .where('id', '=', orderId)
    .execute();
}

/**
 * The line of `row` now wants `target` of the good: its link says so, and the good, its operations and its share of the materials
 * shrink by the pieces given up, never below `floor` (what is already made stays, for stock). The caller settles the draft job
 * cards, which needs the person, then calls `settleProducts`.
 */
export async function lowerLink(
  tx: DatabaseConnection,
  row: Row,
  target: number,
  floor: number,
): Promise<{ readonly productId: string; readonly qty: number }> {
  const productId = String(row.productId);
  const old = numberOf(row.productQty);
  const qty = Math.max(
    roundTo(old - (numberOf(row.qty) - Math.max(target, floor)), 9),
    0,
  );
  if (target > EPSILON)
    await tx.query
      .updateTable(PRODUCT_ORDERS)
      .set({ qty: target })
      .where('id', '=', String(row.linkId))
      .execute();
  else
    await tx.query
      .deleteFrom(PRODUCT_ORDERS)
      .where('id', '=', String(row.linkId))
      .execute();
  const ratio = old > 0 ? qty / old : 0;
  const scaled = (value: unknown): number =>
    roundTo(numberOf(value) * ratio, 9);
  const shares = await tx.query
    .selectFrom(ITEM_SHARES)
    .select(['id', 'workOrderItemId', 'requiredQty', 'requiredStockQty'])
    .where('productId', '=', productId)
    .execute<Row>();
  for (const share of shares) {
    const item = await tx.query
      .selectFrom('workOrderItems')
      .select(['requiredQty', 'requiredStockQty', 'transferredQty'])
      .where('id', '=', String(share.workOrderItemId))
      .executeTakeFirst<Row>();
    if (!item) continue;
    const requiredQty = roundTo(
      numberOf(item.requiredQty) -
        numberOf(share.requiredQty) +
        scaled(share.requiredQty),
      9,
    );
    const requiredStockQty = roundTo(
      numberOf(item.requiredStockQty) -
        numberOf(share.requiredStockQty) +
        scaled(share.requiredStockQty),
      9,
    );
    // A material only this good used, and none of it moved, leaves with the good.
    if (
      requiredStockQty <= EPSILON &&
      !(numberOf(item.transferredQty) > EPSILON)
    )
      await tx.query
        .deleteFrom('workOrderItems')
        .where('id', '=', String(share.workOrderItemId))
        .execute();
    else
      await tx.query
        .updateTable('workOrderItems')
        .set({ requiredQty, requiredStockQty })
        .where('id', '=', String(share.workOrderItemId))
        .execute();
    await tx.query
      .updateTable(ITEM_SHARES)
      .set({
        requiredQty: scaled(share.requiredQty),
        requiredStockQty: scaled(share.requiredStockQty),
      })
      .where('id', '=', String(share.id))
      .execute();
  }
  let planned = 0;
  for (const operation of await tx.query
    .selectFrom('workOrderOperations')
    .select(['id', 'timeInMins', 'plannedOperatingCost'])
    .where('workOrderProductId', '=', productId)
    .execute<Row>()) {
    const cost = scaled(operation.plannedOperatingCost);
    planned += cost;
    await tx.query
      .updateTable('workOrderOperations')
      .set({
        timeInMins: scaled(operation.timeInMins),
        plannedOperatingCost: cost,
      })
      .where('id', '=', String(operation.id))
      .execute();
  }
  await tx.query
    .updateTable(PRODUCTS)
    .set({ qty, plannedOperatingCost: roundTo(planned, 9) })
    .where('id', '=', productId)
    .execute();
  return { productId, qty };
}

/** After the cards: an empty good goes with its rows, then the links are written on the goods and the head summed again. */
export async function settleProducts(
  tx: DatabaseConnection,
  orderId: string,
  productId: string,
  qty: number,
  userId: string,
): Promise<void> {
  if (!(qty > EPSILON)) {
    await tx.query
      .deleteFrom('workOrderOperations')
      .where('workOrderProductId', '=', productId)
      .execute();
    await tx.query
      .deleteFrom(ITEM_SHARES)
      .where('productId', '=', productId)
      .execute();
    await tx.query.deleteFrom(PRODUCTS).where('id', '=', productId).execute();
  }
  await syncProducts(tx, orderId, null);
  await writeHead(tx, orderId, userId);
}

/** "Chạy tiếp để tồn kho": the order lets go of these lines and keeps what it makes. */
export async function unlink(
  tx: DatabaseConnection,
  orderId: string,
  linkIds: readonly string[],
): Promise<void> {
  if (!linkIds.length) return;
  await tx.query
    .deleteFrom(PRODUCT_ORDERS)
    .where('id', 'in', [...linkIds])
    .execute();
  await syncProducts(tx, orderId, null);
}

/** The ids of the operation rows of a good: what its job cards are of. */
export async function operationIds(
  tx: DatabaseConnection,
  productId: string,
): Promise<string[]> {
  return (
    await tx.query
      .selectFrom('workOrderOperations')
      .select(['id'])
      .where('workOrderProductId', '=', productId)
      .execute<Row>()
  ).flatMap((row) => text(row.id) ?? []);
}
