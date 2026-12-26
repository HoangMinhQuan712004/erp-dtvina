/**
 * Work orders from sales orders, as the person picks them (storage/ui-workflow/qt-bo-o/giao-tao-lenh.md): which lines, how much,
 * one order for all of them or one for each item. Nothing is picked, grouped or taken off stock for them; the software shows the
 * figures and refuses only what cannot be right.
 */
import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import { SALES_ORDER } from '../sales/documents.js';
import { figuresOf, partsFor, usableParts } from '../stock/usable.js';
import { receivingWarehouses } from './work-order-sales.js';
import { explodeBom } from './bom-explode.js';
import {
  ANY_ORDER,
  PRODUCT_ORDERS,
  refreshSalesOrderLines,
  syncProducts,
  workOfLines,
} from './work-order-products.js';
import { readManufacturingSettings } from './settings.js';
import { WORK_ORDER } from './work-order-types.js';
import { stepsKey } from './work-order.js';

type Row = Record<string, unknown>;

/** A sales order work orders may be made from. */
const OPEN_SALES = ['approved', 'active', 'completed'] as const;

export interface MakeLine {
  readonly lineId: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly customerName: string | null;
  readonly deliveryDate: string | null;
  readonly itemId: string;
  readonly itemName: string;
  readonly imageFileId: string | null;
  readonly group: { readonly id: string; readonly name: string } | null;
  readonly ordered: number;
  readonly usable: number;
  readonly uom: string | null;
  readonly uomId: string | null;
  /** "Đã có lệnh": what every order not cancelled asks, drafts and orders in approval too. */
  readonly made: number;
  readonly workOrders: readonly {
    readonly id: string;
    readonly number: string;
  }[];
  /** Lines with the same text here may share a work order: the same operations in the same order, joined alike. */
  readonly steps: string;
}

/** The lines of these sales orders that have a BOM in use; a fixed number of reads, and one BOM taken apart for each item. */
async function linesOf(
  tx: DatabaseConnection,
  orders: readonly Row[],
  shortEntry: boolean,
  only?: readonly string[],
): Promise<MakeLine[]> {
  if (!orders.length || (only && !only.length)) return [];
  let query = tx.query
    .selectFrom('salesOrderItems')
    .select([
      'id',
      'documentId',
      'itemCode',
      'itemName',
      'stockQty',
      'stockUom',
      'deliveryDate',
      'sort',
    ])
    .where(
      'documentId',
      'in',
      orders.map((row) => String(row.id)),
    );
  if (only) query = query.where('id', 'in', [...only]);
  const lines = await query.orderBy('sort').execute<Row>();
  const itemIds = [
    ...new Set(lines.flatMap((line) => text(line.itemCode) ?? [])),
  ];
  if (!itemIds.length) return [];
  const boms = new Map(
    (
      await tx.query
        .selectFrom('boms')
        .select(['id', 'itemId'])
        .where('itemId', 'in', itemIds)
        .where('status', '=', 'approved')
        .where('isActive', '=', true)
        .where('isDefault', '=', true)
        .execute<Row>()
    ).map((row) => [String(row.itemId), String(row.id)]),
  );
  const own = lines.filter((line) => boms.has(String(line.itemCode)));
  if (!own.length) return [];
  const made = await workOfLines(
    tx,
    own.map((line) => String(line.id)),
    ANY_ORDER,
  );
  const items = new Map(
    (
      await tx.query
        .selectFrom('items')
        .select(['id', 'name', 'itemGroup', 'imageFileId'])
        .where('id', 'in', [...boms.keys()])
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  const groups = new Map(
    (
      await tx.query
        .selectFrom('itemGroups')
        .select(['id', 'name', 'parentItemGroup'])
        .execute<Row>()
    ).map((row) => [String(row.id), row]),
  );
  // The group the reader knows the item by: the highest one under the root of the tree.
  const topGroup = (id: string | null): MakeLine['group'] => {
    let group = id ? groups.get(id) : undefined;
    for (let depth = 0; group && depth < 20; depth += 1) {
      const parent = groups.get(text(group.parentItemGroup) ?? '');
      if (!parent || !text(parent.parentItemGroup)) break;
      group = parent;
    }
    return group
      ? { id: String(group.id), name: text(group.name) ?? '' }
      : null;
  };
  const units = new Map(
    (
      await tx.query
        .selectFrom('uoms')
        .select(['id', 'name'])
        .where('id', 'in', [
          ...new Set(own.map((line) => String(line.stockUom))),
        ])
        .execute<Row>()
    ).map((row) => [String(row.id), text(row.name)]),
  );
  const operations =
    shortEntry ||
    (await readManufacturingSettings(tx)).enableOperationsAndJobCards;
  const steps = new Map<string, string>();
  for (const bomId of new Set(boms.values())) {
    const explosion = operations ? await explodeBom(tx, bomId, 1) : null;
    steps.set(
      bomId,
      explosion?.withOperations
        ? stepsKey(
            explosion.operations.map((row, index) => ({
              operationId: row.operationId,
              sequence: index + 1,
              previousSteps: row.previousSteps,
            })),
          )
        : '',
    );
  }
  const parts = await usableParts(tx, [...boms.keys()]);
  const byId = new Map(orders.map((row) => [String(row.id), row]));
  return own.map((line) => {
    const order = byId.get(String(line.documentId))!;
    const itemId = String(line.itemCode);
    const item = items.get(itemId);
    const work = made.get(String(line.id))!;
    return {
      lineId: String(line.id),
      orderId: String(order.id),
      orderNumber: text(order.number) ?? '',
      customerName: text(order.customerName),
      deliveryDate: dateText(line.deliveryDate) ?? dateText(order.deliveryDate),
      itemId,
      itemName: text(item?.name) ?? text(line.itemName) ?? itemId,
      imageFileId: text(item?.imageFileId),
      group: topGroup(text(item?.itemGroup)),
      ordered: numberOf(line.stockQty),
      // The order's own promise is not taken off what it can use.
      usable: Math.max(
        0,
        figuresOf(
          partsFor(parts, {
            item: itemId,
            warehouse: null,
            exclude: new Set([String(order.id)]),
          }),
        ).usable,
      ),
      uom: units.get(String(line.stockUom)) ?? null,
      uomId: text(line.stockUom),
      made: work.asked,
      workOrders: work.orders.map(({ id, number }) => ({ id, number })),
      steps: steps.get(boms.get(itemId)!) ?? '',
    };
  });
}

const salesOrders = (tx: DatabaseConnection) =>
  tx.query
    .selectFrom('salesOrders')
    .select(['id', 'number', 'status', 'customerName', 'deliveryDate']);

/** The lines of one confirmed sales order, for the box "Tạo lệnh sản xuất". */
export async function makeLinesOf(
  tx: DatabaseConnection,
  orderId: string,
  shortEntry: boolean,
): Promise<{ order: Row; lines: MakeLine[] }> {
  const order = await salesOrders(tx)
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  if (
    !order ||
    !(OPEN_SALES as readonly string[]).includes(String(order.status))
  )
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_SO_STATE',
      'The sales order must be confirmed, not on hold or closed.',
      'salesOrderId',
    );
  return {
    order: {
      id: String(order.id),
      number: text(order.number),
      customerName: text(order.customerName),
      deliveryDate: dateText(order.deliveryDate),
    },
    lines: await linesOf(tx, [order], shortEntry),
  };
}

/** Confirmed orders whose goods may still want a work order: one that is done, or closed, is not asked about. */
const STILL_OPEN = ['approved', 'active'] as const;

/**
 * The lines of other such orders, of an item with a BOM in use, that the confirmed work orders do not cover, with the orders
 * among them the person may open. One query and one access check.
 */
async function otherCandidates(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  exclude: string,
): Promise<{ lineIds: string[]; orderIds: string[] }> {
  const rows = await tx.query
    .selectFrom('salesOrderItems')
    .innerJoin('boms', 'boms.itemId', 'salesOrderItems.itemCode')
    .innerJoin('salesOrders', 'salesOrders.id', 'salesOrderItems.documentId')
    .select([
      'salesOrderItems.id as lineId',
      'salesOrders.id as id',
      'salesOrderItems.stockQty as stockQty',
      'salesOrderItems.workOrderQty as workOrderQty',
    ])
    .where('boms.status', '=', 'approved')
    .where('boms.isActive', '=', true)
    .where('boms.isDefault', '=', true)
    .where('salesOrders.status', 'in', [...STILL_OPEN])
    .where('salesOrders.id', '!=', exclude)
    .where((eb) =>
      eb.or([
        eb('salesOrderItems.workOrderQty', 'is', null),
        eb(
          'salesOrderItems.workOrderQty',
          '<',
          eb.ref('salesOrderItems.stockQty'),
        ),
      ]),
    )
    .execute<Row>();
  const seen = await documents.viewable(caller, SALES_ORDER, [
    ...new Set(rows.map((row) => String(row.id))),
  ]);
  return {
    lineIds: rows
      .filter((row) => seen.has(String(row.id)))
      .map((row) => String(row.lineId)),
    orderIds: [...seen],
  };
}

/** Whether the box offers "Thêm mã từ đơn khác": the list itself is read when it is asked for. */
export async function hasOtherLines(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  exclude: string,
): Promise<boolean> {
  return (
    (await otherCandidates(tx, documents, caller, exclude)).lineIds.length > 0
  );
}

/** The lines of other confirmed orders the person may open that still have something to make. */
export async function otherMakeLines(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  query: { readonly exclude: string; readonly search?: string },
  shortEntry: boolean,
): Promise<MakeLine[]> {
  const found = await otherCandidates(tx, documents, caller, query.exclude);
  if (!found.lineIds.length) return [];
  const orders = await salesOrders(tx)
    .where('id', 'in', found.orderIds)
    .orderBy('deliveryDate')
    .execute<Row>();
  // Drafts and orders in approval count here too, so some of these are covered already.
  const open = (await linesOf(tx, orders, shortEntry, found.lineIds)).filter(
    (line) => roundTo(line.ordered - line.made, 6) > 0,
  );
  const wanted = query.search?.trim().toLocaleLowerCase('vi');
  return (
    wanted
      ? open.filter((line) =>
          [line.orderNumber, line.customerName ?? '', line.itemName].some(
            (value) => value.toLocaleLowerCase('vi').includes(wanted),
          ),
        )
      : open
  )
    .sort(
      (a, b) =>
        (a.deliveryDate ?? '9999').localeCompare(b.deliveryDate ?? '9999') ||
        a.orderNumber.localeCompare(b.orderNumber),
    )
    .slice(0, 100);
}

export interface MakePick {
  readonly lineId: string;
  readonly qty: number;
  /** "Đã có lệnh" as the person saw it: more since then means somebody else made an order for the line. */
  readonly seen: number;
}

export interface MadeOrder {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly lineIds: readonly string[];
}

/**
 * One work order for all the picked lines (`together`) or one for each item (`each`), saved or sent for approval, all or
 * nothing. One sales order line of one item is the ordinary work order; anything more has a row for each finished good.
 * Run inside the caller's transaction.
 */
export async function makeFromLines(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  input: {
    readonly lines: readonly MakePick[];
    readonly mode: 'together' | 'each';
    readonly send: boolean;
  },
): Promise<MadeOrder[]> {
  const lineIds = input.lines.map((pick) => pick.lineId);
  const found = await tx.query
    .selectFrom('salesOrderItems')
    .select([
      'id',
      'documentId',
      'itemCode',
      'itemName',
      'warehouse',
      'stockQty',
      'deliveryDate',
    ])
    .where('id', 'in', lineIds)
    .execute<Row>();
  const byId = new Map(found.map((row) => [String(row.id), row]));
  const orderIds = [...new Set(found.map((row) => String(row.documentId)))];
  // Two people making orders of the same line wait for each other here.
  await lockEntries(
    tx,
    orderIds.map((id) => docKey(SALES_ORDER, id)),
  );
  const orders = new Map(
    (await salesOrders(tx).where('id', 'in', orderIds).execute<Row>()).map(
      (row) => [String(row.id), row],
    ),
  );
  const seenOrders = await documents.join(tx, () =>
    documents.viewable(caller, SALES_ORDER, orderIds),
  );
  const work = await workOfLines(tx, lineIds, ANY_ORDER);
  const warehouseIds = [
    ...new Set(found.flatMap((row) => text(row.warehouse) ?? [])),
  ];
  const warehouses = new Set(
    warehouseIds.length
      ? (
          await tx.query
            .selectFrom('warehouses')
            .select(['id', 'isGroup'])
            .where('id', 'in', warehouseIds)
            .execute<Row>()
        )
          .filter((row) => !flag(row.isGroup))
          .map((row) => String(row.id))
      : [],
  );

  const receiving = await receivingWarehouses(
    tx,
    found.flatMap((row) => text(row.itemCode) ?? []),
  );

  const picked = new Set<string>();
  const picks = input.lines.map((pick, index) => {
    const line = byId.get(pick.lineId);
    const order = line && orders.get(String(line.documentId));
    const field = (name: string) => `lines.${index}.${name}`;
    if (
      !line ||
      !order ||
      !seenOrders.has(String(order.id)) ||
      !(OPEN_SALES as readonly string[]).includes(String(order.status)) ||
      picked.has(pick.lineId)
    )
      throw new AccountingError(
        'ACCOUNTING_MFG_WO_PICK_NOTHING',
        `Row ${index + 1}: nothing left to make on this line.`,
        field('lineId'),
      );
    picked.add(pick.lineId);
    if (!(pick.qty > 0))
      throw new AccountingError(
        'ACCOUNTING_MFG_WO_QTY',
        `Row ${index + 1}: the quantity must be above zero.`,
        field('qty'),
      );
    const made = work.get(pick.lineId)!;
    if (
      roundTo(made.asked - pick.seen, 6) > 0 ||
      roundTo(made.asked - numberOf(line.stockQty), 6) >= 0
    ) {
      const numbers = made.orders.map((row) => row.number).join(', ');
      throw new AccountingError(
        'ACCOUNTING_MFG_WO_PICK_TAKEN',
        `Row ${index + 1}: ${numbers} was made for this line meanwhile.`,
        field('lineId'),
        { numbers },
      );
    }
    return { ...pick, index, line, order, itemId: String(line.itemCode) };
  });

  const groups = new Map<string, typeof picks>();
  for (const pick of picks) {
    const key = input.mode === 'together' ? 'all' : pick.itemId;
    groups.set(key, [...(groups.get(key) ?? []), pick]);
  }
  const results: MadeOrder[] = [];
  for (const group of groups.values()) {
    const salesIds = [...new Set(group.map((pick) => String(pick.order.id)))];
    const salesOrderId = salesIds.length === 1 ? salesIds[0] : null;
    const single = group.length === 1 ? group[0] : null;
    // What is made goes to the item's own warehouse, else the order line's (#293).
    const warehouseOf = (line: Row) =>
      receiving.get(String(line.itemCode)) ??
      (warehouses.has(String(line.warehouse))
        ? String(line.warehouse)
        : undefined);
    const day = group
      .flatMap(
        (pick) =>
          dateText(pick.line.deliveryDate) ??
          dateText(pick.order.deliveryDate) ??
          [],
      )
      .sort()[0];
    // One row an item: the same item of two sales orders is made once.
    const goods = new Map<string, { qty: number; pick: (typeof picks)[0] }>();
    for (const pick of group) {
      const held = goods.get(pick.itemId);
      goods.set(pick.itemId, {
        pick: held?.pick ?? pick,
        qty: roundTo((held?.qty ?? 0) + pick.qty, 9),
      });
    }
    const boms = new Map(
      (
        await tx.query
          .selectFrom('boms')
          .select(['id', 'itemId'])
          .where('itemId', 'in', [...goods.keys()])
          .where('status', '=', 'approved')
          .where('isActive', '=', true)
          .where('isDefault', '=', true)
          .execute<Row>()
      ).map((row) => [String(row.itemId), String(row.id)]),
    );
    let id: string;
    let number: string | null;
    try {
      const created = await documents.join(tx, () =>
        documents.create(
          caller,
          WORK_ORDER,
          single
            ? {
                values: {
                  itemId: single.itemId,
                  bomId: boms.get(single.itemId),
                  qty: single.qty,
                  salesOrderId,
                  salesOrderLineId: single.lineId,
                  ...(warehouseOf(single.line)
                    ? { fgWarehouseId: warehouseOf(single.line) }
                    : {}),
                },
              }
            : {
                values: {
                  salesOrderId,
                  // The rules write it again from the rows; a work order needs a quantity to be written at all.
                  qty: roundTo(
                    [...goods.values()].reduce((all, g) => all + g.qty, 0),
                    9,
                  ),
                  ...(day ? { expectedEndDate: day } : {}),
                },
                lines: {
                  products: [...goods].map(([itemId, good]) => ({
                    values: {
                      itemId,
                      bomId: boms.get(itemId),
                      qty: good.qty,
                      ...(warehouseOf(good.pick.line)
                        ? { fgWarehouseId: warehouseOf(good.pick.line) }
                        : {}),
                    },
                  })),
                },
              },
        ),
      );
      id = String(created.id);
      number = text(created.number);
    } catch (error) {
      // Said at the row of the box the refusal is about.
      if (!(error instanceof AccountingError)) throw error;
      const at = /^lines\.products\.(\d+)/.exec(error.field ?? '');
      const good = at ? [...goods.values()][Number(at[1])] : undefined;
      const row = (good?.pick ?? group[0]).index;
      throw new AccountingError(
        error.reason as never,
        error.message,
        `lines.${row}.qty`,
        error.metadata,
      );
    }
    if (!single) {
      await tx.query
        .insertInto(PRODUCT_ORDERS)
        .values(
          group.map((pick, sort) => ({
            id: randomUUID(),
            documentId: id,
            itemId: pick.itemId,
            salesOrderId: String(pick.order.id),
            salesOrderLineId: pick.lineId,
            qty: pick.qty,
            sort,
          })),
        )
        .execute();
      await syncProducts(tx, id, null);
      await refreshSalesOrderLines(
        tx,
        group.map((pick) => pick.lineId),
      );
    }
    let status = 'draft';
    if (input.send) {
      const step = await documents.join(tx, () =>
        documents.transition(caller, WORK_ORDER, id, 'submit'),
      );
      status = step.status;
    }
    results.push({
      id,
      number,
      status,
      lineIds: group.map((pick) => pick.lineId),
    });
  }
  return results;
}
