/**
 * Buying what a work order is short of (storage/ui-workflow/qt-bo-o/de-bai-noi-phan-he.md, part A). Short = what the order
 * still has to take − what is usable at the warehouse of the line − what was already asked for this order (or for no order) and not ordered yet
 * (what is ordered is in "usable" as incoming, so it is not taken off twice). The one request made is a draft to buy, and
 * each of its lines names the order.
 */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { roundTo } from '../accounting/posting-math.js';
import { AccountingError } from '../accounting/errors.js';
import { DocumentError } from '../documents/values.js';
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';
import { dateText } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { MATERIAL_REQUEST } from '../purchasing/request-types.js';
import { figuresOf, partsFor, usableParts } from '../stock/usable.js';
import { liesAt } from './lies-at.js';
import { shortOf } from './work-order-needs.js';

/** A stored value as words; the database hands back strings and numbers. */
const words = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? value.toString()
      : '';

type Row = Record<string, unknown>;

export interface ToBuy {
  readonly itemId: string;
  readonly itemName: string;
  readonly uomId: string;
  readonly warehouseId: string | null;
  /** Still to buy, in the stock unit. */
  readonly qty: number;
  /** Already asked for this order and not ordered yet. */
  readonly asked: number;
}

const number = (value: unknown): number => Number(value ?? 0) || 0;
const text = (value: unknown): string | null =>
  value === null || value === undefined || value === '' ? null : words(value);

const OVER = new Set(['completed', 'closed', 'cancelled']);

async function orderOf(tx: DatabaseConnection, id: string): Promise<Row> {
  const order = await tx.query
    .selectFrom('workOrders')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!order)
    throw new DocumentError('DOC_NOT_FOUND', 'The work order is not there.');
  return order;
}

/** What is still to buy, one row per item and warehouse, the ones with nothing to buy left out. */
export async function toBuyOf(
  tx: DatabaseConnection,
  orderId: string,
): Promise<readonly ToBuy[]> {
  const order = await orderOf(tx, orderId);
  if (OVER.has(String(order.status))) return [];
  const lines = await tx.query
    .selectFrom('workOrderItems')
    .selectAll()
    .where('documentId', '=', orderId)
    .execute<Row>();
  const need = new Map<
    string,
    Omit<ToBuy, 'qty' | 'asked'> & { need: number }
  >();
  for (const line of lines) {
    const required = number(line.requiredQty);
    const stock = number(line.requiredStockQty) || required;
    const taken = Math.max(
      number(line.transferredQty),
      number(line.consumedQty),
    );
    // What was issued to the order is no longer to be found in a warehouse for it.
    const left =
      required > 0 ? stock * Math.max(1 - taken / required, 0) : stock;
    if (!(left > 0)) continue;
    const itemId = String(line.itemId);
    const warehouseId = text(line.sourceWarehouseId);
    const key = `${itemId}|${warehouseId ?? ''}`;
    const held = need.get(key);
    need.set(key, {
      itemId,
      itemName: words(line.itemName),
      uomId: words(line.stockUomId ?? line.uomId),
      warehouseId,
      need: (held?.need ?? 0) + left,
    });
  }
  if (!need.size) return [];
  const knex = await tx.client<Knex>();
  const places = new Set(
    [...need.values()].map((row) => `${row.itemId}|${row.warehouseId ?? ''}`),
  );
  const anywhere = new Set(
    [...need.values()]
      .filter((row) => !row.warehouseId)
      .map((row) => row.itemId),
  );
  // Asked for this order, and what was asked for no order at all (a request made by hand or for the minimum stock), as
  // "Còn thiếu" counts it. A request naming another order is that order's.
  // ponytail: a request for no order is taken off every order short of the item; share it out by start date if that bites.
  const found: Row[] = await knex('material_request_items as i')
    .join('material_requests as r', 'r.id', 'i.document_id')
    .where((query) => {
      void query.where('i.work_order', orderId).orWhere((free) => {
        void free
          .whereNull('i.work_order')
          .whereIn(
            'i.item_code',
            [...need.values()].map((row) => row.itemId),
          )
          .whereNot('r.purpose', 'issue')
          // A draft has asked nobody.
          .whereNotIn('r.status', ['draft', 'returned']);
      });
    })
    .whereNotIn('r.status', ['cancelled', 'closed', 'rejected'])
    .select(
      'i.item_code as item',
      'i.work_order as order',
      'i.warehouse as warehouse',
      'i.stock_qty as qty',
      'i.ordered_qty as ordered',
      'i.received_qty as received',
    );
  const askedRows = found.filter((row) => {
    const warehouse = text(row.warehouse);
    const item = String(row.item);
    return (
      text(row.order) !== null ||
      !warehouse ||
      anywhere.has(item) ||
      places.has(`${item}|${warehouse}`)
    );
  });
  const asked = new Map<string, number>();
  for (const row of askedRows) {
    const open =
      number(row.qty) - Math.max(number(row.ordered), number(row.received));
    if (open > 0)
      asked.set(String(row.item), (asked.get(String(row.item)) ?? 0) + open);
  }
  const parts = await usableParts(tx, [
    ...new Set([...need.values()].map((row) => row.itemId)),
  ]);
  const own = new Set([orderId]);
  const whole = await wholeUnitsOf(
    tx,
    [...need.values()].map((row) => row.uomId),
  );
  const out: ToBuy[] = [];
  for (const row of need.values()) {
    const short = upWhole(
      shortOf(
        row.need,
        figuresOf(
          partsFor(parts, {
            item: row.itemId,
            warehouse: row.warehouseId,
            exclude: own,
          }),
        ).usable,
      ),
      whole.has(row.uomId),
    );
    const open = asked.get(row.itemId) ?? 0;
    const covered = Math.min(short, open);
    // One request line may cover the rows of two warehouses: what it covers here is not counted again.
    asked.set(row.itemId, open - covered);
    const qty = roundTo(short - covered, 9);
    if (qty > 0 || covered > 0)
      out.push({
        itemId: row.itemId,
        itemName: row.itemName,
        uomId: row.uomId,
        warehouseId: row.warehouseId,
        qty,
        asked: roundTo(covered, 9),
      });
  }
  return out;
}

export interface BuyResult {
  /** Nothing was made: nothing is left to buy. */
  readonly made: { readonly id: string; readonly number: string } | null;
  readonly rows: number;
}

/**
 * One draft request to buy what is short (all of it, or the items named). The order is locked first, so two people pressing
 * at once do not buy twice: the second reads the request of the first.
 */
export async function makeWorkOrderRequest(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  orderId: string,
  itemIds?: readonly string[],
): Promise<BuyResult> {
  const knex = await tx.client<Knex>();
  await knex('work_orders').where('id', orderId).forUpdate().first('id');
  const order = await orderOf(tx, orderId);
  if (OVER.has(String(order.status)))
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_PICK_NOTHING',
      'This work order is over: nothing is bought for it.',
    );
  const wanted = itemIds?.length ? new Set(itemIds) : undefined;
  const rows = (await toBuyOf(tx, orderId)).filter(
    (row) => row.qty > 0 && (!wanted || wanted.has(row.itemId)),
  );
  if (!rows.length) return { made: null, rows: 0 };
  const lies = await liesAt(
    tx,
    rows.filter((row) => !row.warehouseId).map((row) => row.itemId),
    text(order.wipWarehouseId),
  );
  const day = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
  const start =
    dateText(order.plannedStartDate) ?? dateText(order.expectedEndDate);
  const needed = start && start > day ? start : day;
  const created = await documents.join(tx, () =>
    documents.create(caller, MATERIAL_REQUEST, {
      values: {
        purpose: 'purchase',
        scheduleDate: needed,
        remarks: `Cho lệnh sản xuất ${text(order.number) ?? orderId}`,
      },
      lines: {
        items: rows.map((row) => ({
          values: {
            itemCode: row.itemId,
            itemName: row.itemName,
            qty: row.qty,
            uom: row.uomId,
            conversionFactor: 1,
            stockUom: row.uomId,
            stockQty: row.qty,
            scheduleDate: needed,
            workOrder: orderId,
            ...(row.warehouseId || lies.has(row.itemId)
              ? { warehouse: row.warehouseId ?? lies.get(row.itemId) }
              : {}),
          },
        })),
      },
    }),
  );
  return {
    made: { id: words(created.id), number: words(created.number) },
    rows: rows.length,
  };
}
