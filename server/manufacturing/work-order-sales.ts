import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { upWhole, wholeUnitsOf } from '../catalogs/uom.js';
import { figuresOf, partsFor, usableParts } from '../stock/usable.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { MATERIAL_REQUEST } from '../purchasing/request-types.js';
import { defaultBomOf, explodeBom } from './bom-explode.js';
import { deliveryDateOf, shortOf } from './work-order-needs.js';
import { PRODUCT_ORDERS } from './work-order-products.js';
import { WORK_ORDER } from './work-order-types.js';

type Row = Record<string, unknown>;

/**
 * The work a sales order asks of Sản xuất (docs/design/san-xuat-fields/dot-2-lenh-san-xuat.md, "Nối từ đơn bán hàng"): the lines that
 * can be made into work orders, the draft work orders made from the chosen ones, and the request for the raw materials they need.
 * ERPNext: `get_work_order_items` (sales_order.py:962), `make_work_orders` (mapper.py:925), `make_raw_material_request` (mapper.py:992).
 */

export interface WorkItem {
  readonly lineId: string;
  readonly itemId: string;
  readonly itemName: string;
  readonly bomId: string;
  readonly bomNumber: string | null;
  readonly warehouseId: string | null;
  readonly uomId: string | null;
  /** The line's quantity in the stock unit (`stock_qty`). */
  readonly orderedQty: number;
  /** What the work orders of the line already ask (`work_order_qty`). */
  readonly workOrderQty: number;
  /** For work orders: what is left to ask; for the raw material request: the whole line (sales_order.py:997-1001). */
  readonly pendingQty: number;
}

/** A sales order Sản xuất may work from: confirmed (approved, active or completed). */
export async function assertOrderOpen(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Row> {
  const order = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'number', 'status', 'skipDeliveryNote'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  if (
    !order ||
    !['approved', 'active', 'completed'].includes(String(order.status))
  )
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_SO_STATE',
      'The sales order must be confirmed, not on hold or closed.',
      'salesOrderId',
    );
  return order;
}

/**
 * `get_work_order_items`: the lines of the order that have a default BOM and something left to make. A line with nothing left is not
 * listed (ERPNext would list the overproduction allowance of the order, which Thiết lập sản xuất here does not have).
 */
export async function workItemsOf(
  tx: DatabaseConnection,
  orderId: string,
  forRawMaterial: boolean,
): Promise<WorkItem[]> {
  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select([
      'id',
      'itemCode',
      'itemName',
      'warehouse',
      'stockQty',
      'stockUom',
      'workOrderQty',
      'sort',
    ])
    .where('documentId', '=', orderId)
    .orderBy('sort')
    .execute<Row>();
  const out: WorkItem[] = [];
  for (const line of lines) {
    const itemId = text(line.itemCode);
    if (!itemId) continue;
    const bomId = await defaultBomOf(tx, itemId);
    if (!bomId) continue;
    const ordered = numberOf(line.stockQty);
    const asked = numberOf(line.workOrderQty);
    const pending = forRawMaterial ? ordered : roundTo(ordered - asked, 9);
    if (!(pending > 0)) continue;
    const bom = await tx.query
      .selectFrom('boms')
      .select(['number'])
      .where('id', '=', bomId)
      .executeTakeFirst<Row>();
    out.push({
      lineId: String(line.id),
      itemId,
      itemName: text(line.itemName) ?? itemId,
      bomId,
      bomNumber: text(bom?.number),
      warehouseId: text(line.warehouse),
      uomId: text(line.stockUom),
      orderedQty: ordered,
      workOrderQty: asked,
      pendingQty: pending,
    });
  }
  return out;
}

export interface MadeDocument {
  readonly id: string;
  readonly number: string | null;
}

export interface SalesWorkDeps {
  readonly documents: () => DocumentService;
}

/**
 * `make_work_orders`: one draft work order a chosen line, made from the default BOM, for the quantity chosen (the line's pending quantity
 * when none is given). The finished goods warehouse is the line's own (`fg_warehouse=i["warehouse"]`) unless it is a group.
 * Run inside the caller's transaction (`documents.join`).
 */
export async function makeWorkOrders(
  tx: DatabaseConnection,
  deps: SalesWorkDeps,
  caller: DocumentCaller,
  orderId: string,
  picks: readonly { readonly lineId: string; readonly qty?: number }[],
): Promise<MadeDocument[]> {
  await assertOrderOpen(tx, orderId);
  const items = new Map(
    (await workItemsOf(tx, orderId, false)).map((item) => [item.lineId, item]),
  );
  const documents = deps.documents();
  const made: MadeDocument[] = [];
  const seen = new Set<string>();
  for (const [index, pick] of picks.entries()) {
    const item = items.get(pick.lineId);
    if (!item || seen.has(pick.lineId))
      throw new AccountingError(
        'ACCOUNTING_MFG_WO_PICK_NOTHING',
        `Row ${index + 1}: nothing left to make on this line.`,
        `lines.${index}.lineId`,
      );
    seen.add(pick.lineId);
    const qty = pick.qty ?? item.pendingQty;
    if (!(qty > 0))
      throw new AccountingError(
        'ACCOUNTING_MFG_WO_QTY',
        `Row ${index + 1}: the quantity must be above zero.`,
        `lines.${index}.qty`,
      );
    const warehouse = item.warehouseId
      ? await tx.query
          .selectFrom('warehouses')
          .select(['id', 'isGroup'])
          .where('id', '=', item.warehouseId)
          .executeTakeFirst<Row>()
      : undefined;
    const created = await documents.join(tx, () =>
      documents.create(caller, WORK_ORDER, {
        values: {
          itemId: item.itemId,
          bomId: item.bomId,
          qty,
          salesOrderId: orderId,
          salesOrderLineId: item.lineId,
          ...(warehouse && !flag(warehouse.isGroup)
            ? { fgWarehouseId: item.warehouseId }
            : {}),
        },
      }),
    );
    made.push({ id: String(created.id), number: text(created.number) });
  }
  return made;
}

export interface MaterialRequestResult {
  /** Nothing was made: every raw material is already in stock (mapper.py:1011). */
  readonly made: MadeDocument | null;
  readonly rows: number;
}

const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

/**
 * The day the materials of each line are wanted: the start (else the end) of the work orders made for it, else its delivery date,
 * never before today. Also the ids of those work orders.
 */
async function wantedDays(
  tx: DatabaseConnection,
  orderId: string,
  lineIds: readonly string[],
  day: string,
): Promise<{ days: Map<string, string>; workOrders: Set<string> }> {
  const columns = [
    'w.id',
    'w.plannedStartDate',
    'w.expectedEndDate',
  ] as const;
  // An order of one item names its line on its head; one of several, in its links.
  const rows = lineIds.length
    ? [
        ...(await tx.query
          .selectFrom('workOrders as w')
          .select([...columns, 'w.salesOrderLineId'])
          .where('w.salesOrderLineId', 'in', [...lineIds])
          .where('w.status', 'not in', ['cancelled', 'closed'])
          .execute<Row>()),
        ...(await tx.query
          .selectFrom(`${PRODUCT_ORDERS} as l`)
          .innerJoin('workOrders as w', 'w.id', 'l.documentId')
          .select([...columns, 'l.salesOrderLineId'])
          .where('l.salesOrderLineId', 'in', [...lineIds])
          .where('w.status', 'not in', ['cancelled', 'closed'])
          .execute<Row>()),
      ]
    : [];
  const days = new Map<string, string>();
  for (const lineId of lineIds) {
    const starts = rows
      .filter((row) => String(row.salesOrderLineId) === lineId)
      .flatMap(
        (row) =>
          dateText(row.plannedStartDate) ??
          dateText(row.expectedEndDate) ??
          [],
      )
      .sort();
    const wanted =
      starts[0] ?? (await deliveryDateOf(tx, orderId, lineId)) ?? day;
    days.set(lineId, wanted > day ? wanted : day);
  }
  return { days, workOrders: new Set(rows.map((row) => String(row.id))) };
}

/**
 * `make_raw_material_request`: the BOMs of the chosen lines taken apart for the whole of each line, what is usable in all warehouses
 * (`stock/usable.ts`; the claims of the work orders of these lines are this same need, so not taken off) taken off, and what is still
 * missing asked for in a draft request to buy. Nothing missing makes no request. ERPNext submits the
 * request; here it is left a draft for the person to confirm, the way the approval of the application decides.
 */
export async function makeRawMaterialRequest(
  tx: DatabaseConnection,
  deps: SalesWorkDeps,
  caller: DocumentCaller,
  orderId: string,
  lineIds: readonly string[],
): Promise<MaterialRequestResult> {
  const order = await assertOrderOpen(tx, orderId);
  const items = new Map(
    (await workItemsOf(tx, orderId, true)).map((item) => [item.lineId, item]),
  );
  const need = new Map<
    string,
    {
      itemId: string;
      itemName: string;
      uomId: string;
      qty: number;
      warehouse: string | null;
      day: string;
    }
  >();
  const day = today();
  const { days, workOrders } = await wantedDays(tx, orderId, lineIds, day);
  for (const [index, lineId] of lineIds.entries()) {
    const item = items.get(lineId);
    if (!item)
      throw new AccountingError(
        'ACCOUNTING_MFG_WO_PICK_NOTHING',
        `Row ${index + 1}: this line has no BOM to take apart.`,
        `lines.${index}.lineId`,
      );
    const explosion = await explodeBom(tx, item.bomId, item.pendingQty);
    for (const row of explosion.materials) {
      if (!row.includeItemInManufacturing) continue;
      const held = need.get(row.itemId);
      const wanted = days.get(lineId) ?? day;
      need.set(row.itemId, {
        itemId: row.itemId,
        itemName: row.itemName,
        uomId: row.stockUomId,
        qty: roundTo((held?.qty ?? 0) + row.stockQty, 9),
        warehouse: held?.warehouse ?? row.sourceWarehouseId ?? item.warehouseId,
        day: held && held.day < wanted ? held.day : wanted,
      });
    }
  }
  const parts = await usableParts(tx, [...need.keys()]);
  const whole = await wholeUnitsOf(
    tx,
    [...need.values()].map((row) => row.uomId),
  );
  const rows = [...need.values()]
    .map((row) => ({
      ...row,
      // No day cut-off: what is already ordered is not asked for again, however late it comes.
      missing: upWhole(
        shortOf(
          row.qty,
          figuresOf(
            partsFor(parts, {
              item: row.itemId,
              warehouse: null,
              exclude: workOrders,
            }),
          ).usable,
        ),
        whole.has(row.uomId),
      ),
    }))
    .filter((row) => row.missing > 0);
  if (!rows.length) return { made: null, rows: 0 };
  const documents = deps.documents();
  const created = await documents.join(tx, () =>
    documents.create(caller, MATERIAL_REQUEST, {
      values: {
        purpose: 'purchase',
        scheduleDate: rows.map((row) => row.day).sort()[0],
        remarks: `Từ đơn bán hàng ${text(order.number) ?? orderId}`,
      },
      lines: {
        items: rows.map((row) => ({
          values: {
            itemCode: row.itemId,
            itemName: row.itemName,
            qty: row.missing,
            uom: row.uomId,
            conversionFactor: 1,
            stockUom: row.uomId,
            stockQty: row.missing,
            scheduleDate: row.day,
            ...(row.warehouse ? { warehouse: row.warehouse } : {}),
          },
        })),
      },
    }),
  );
  return {
    made: { id: String(created.id), number: text(created.number) },
    rows: rows.length,
  };
}
