import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { DocumentRules } from '../documents/rules.js';
import { defaultBomOf, explodeBom, type Explosion } from './bom-explode.js';
import type { ManufacturingErrorReason } from './error-reasons.js';
import { readManufacturingSettings, type ShortEntry } from './settings.js';
import { deliveryDateOf } from './work-order-needs.js';
import {
  materialKey,
  sameUnit,
  syncProducts,
  type MaterialShare,
} from './work-order-products.js';

type Row = Record<string, unknown>;

const refuse = (
  reason: ManufacturingErrorReason,
  message: string,
  field?: string,
): AccountingError => new AccountingError(reason, message, field);

/** The columns keep nine decimals; the same as the BOM's. */
const stored = (value: number): number => roundTo(value, 9);

const today = (): string =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

/** What a sales order in these statuses lets a work order serve it (`check_on_hold_or_closed_status`, work_order.py:588). */
const SALES_ORDER_OPEN = ['approved', 'active', 'completed'];

export interface BuiltWorkOrder {
  readonly header: Row;
  readonly items: Row[];
  readonly operations: Row[];
  readonly explosion: Explosion;
}

/**
 * A work order as it is stored after a write: the head's defaults and checks (`validate`, work_order.py:323-362), its materials
 * (`set_required_items`, required_items.py:92: the BOM's rows times `qty / bom.quantity`) and its operations
 * (`set_work_order_operations`, operations.py:274: the BOM's rows, the time for `qty`), and the costs (`calculate_operating_cost`,
 * operations.py:69-84).
 *
 * The rows are the BOM's, never typed: the work order is changed by changing the BOM (the mock "Muốn đổi nguyên liệu thì sửa định mức").
 * Operations are copied only when Thiết lập sản xuất has "Cho dùng công đoạn" on and the BOM has them; ERPNext's own function reads
 * only `with_operations` of the BOM, and the app adds the switch since the phiếu công đoạn of the operations is that switch's meaning.
 */
export async function buildWorkOrder(
  tx: DatabaseConnection,
  headerIn: Row,
  /** `preview`: the new order's screen asks what the BOM would give before any warehouse is chosen; the warehouses are not asked. */
  options: {
    readonly preview?: boolean;
    /** `fullEntry` off: the operations of the BOM are copied whatever the setting says. */
    readonly shortEntry?: boolean;
  } = {},
): Promise<BuiltWorkOrder> {
  const out: Row = {};
  const qty = numberOf(headerIn.qty);
  // validate_qty (work_order.py:1080).
  if (!(qty > 0))
    throw refuse(
      'ACCOUNTING_MFG_WO_QTY',
      'Quantity to Manufacture must be greater than 0.',
      'qty',
    );
  const itemId = text(headerIn.itemId);
  const bomId =
    text(headerIn.bomId) ?? (itemId ? await defaultBomOf(tx, itemId) : null);
  if (!bomId)
    throw refuse(
      'ACCOUNTING_MFG_WO_BOM',
      'Choose the BOM: the item has no default BOM.',
      'bomId',
    );
  const explosion = await explodeBom(tx, bomId, qty);
  // validate_production_bom: approved and in use, and for this item.
  if (!explosion.usable)
    throw refuse(
      'ACCOUNTING_MFG_WO_BOM_NOT_USABLE',
      'The BOM must be approved and in use.',
      'bomId',
    );
  if (itemId && itemId !== explosion.itemId)
    throw refuse(
      'ACCOUNTING_MFG_WO_BOM_ITEM',
      'The BOM is not for this item.',
      'bomId',
    );
  const item = await tx.query
    .selectFrom('items')
    .select(['id', 'name', 'uom'])
    .where('id', '=', explosion.itemId)
    .executeTakeFirst<Row>();
  out.itemId = explosion.itemId;
  out.itemName = text(item?.name) ?? explosion.itemId;
  out.uomId = text(item?.uom) ?? explosion.uomId;
  out.bomId = bomId;
  out.qty = qty;
  const unit = await tx.query
    .selectFrom('uoms')
    .select(['wholeNumber'])
    .where('id', '=', String(out.uomId))
    .executeTakeFirst<Row>();
  if (flag(unit?.wholeNumber) && !Number.isInteger(qty))
    throw refuse(
      'ACCOUNTING_MFG_WO_QTY_FRACTION',
      'The unit counts whole things only: the quantity cannot have a fraction.',
      'qty',
    );

  // set_default_warehouse (work_order.py:657): the workshop and the finished goods warehouse of Thiết lập sản xuất.
  const settings = await readManufacturingSettings(tx);
  const skipTransfer = flag(headerIn.skipTransfer);
  out.skipTransfer = skipTransfer;
  out.wipWarehouseId = skipTransfer
    ? null
    : (text(headerIn.wipWarehouseId) ?? settings.defaultWipWarehouseId);
  out.fgWarehouseId =
    text(headerIn.fgWarehouseId) ?? settings.defaultFgWarehouseId;
  out.sourceWarehouseId = text(headerIn.sourceWarehouseId);
  for (const [name, required] of [
    ['wipWarehouseId', !skipTransfer],
    ['fgWarehouseId', true],
  ] as const)
    if (!options.preview && required && !text(out[name]))
      throw refuse(
        'ACCOUNTING_MFG_WO_WAREHOUSE',
        'Choose the warehouse.',
        name,
      );
  const warehouseIds = [
    ...new Set(
      [out.wipWarehouseId, out.fgWarehouseId, out.sourceWarehouseId]
        .map(text)
        .filter((id): id is string => !!id),
    ),
  ];
  if (warehouseIds.length)
    for (const row of await tx.query
      .selectFrom('warehouses')
      .select(['id', 'isGroup'])
      .where('id', 'in', warehouseIds)
      .execute<Row>())
      if (flag(row.isGroup)) {
        const field = (
          ['wipWarehouseId', 'fgWarehouseId', 'sourceWarehouseId'] as const
        ).find((name) => text(out[name]) === String(row.id));
        throw refuse(
          'ACCOUNTING_MFG_WO_WAREHOUSE_GROUP',
          'A group warehouse holds no goods.',
          field,
        );
      }

  // The operations: copied from the BOM (operations.py:274), the time for `qty`.
  const copyOperations =
    (settings.enableOperationsAndJobCards || options.shortEntry === true) &&
    explosion.withOperations &&
    explosion.operations.length > 0;
  const operations: Row[] = copyOperations
    ? explosion.operations.map((row, index) => ({
        sequence: index + 1,
        previousSteps: row.previousSteps,
        operationId: row.operationId,
        workstationId: row.workstationId,
        timeInMins: stored(row.timeInMins),
        hourRate: stored(row.hourRate),
        // operations.py:90: the hour rate times the minutes over sixty.
        plannedOperatingCost: stored((row.hourRate * row.timeInMins) / 60),
        actualOperatingCost: 0,
        completedQty: 0,
        processLossQty: 0,
        status: 'pending',
      }))
    : [];
  out.withOperations = operations.length > 0;
  out.operationCount = operations.length;
  // transfer_material_against is only a choice for an order with operations (work_order.py:1105).
  out.transferMaterialAgainst =
    operations.length &&
    !skipTransfer &&
    headerIn.transferMaterialAgainst === 'jobCard'
      ? 'jobCard'
      : 'workOrder';

  // set_required_items (required_items.py:92): one operation only, a row without its own takes it (`:102`).
  const only =
    operations.length === 1 ? String(operations[0].operationId) : null;
  const items: Row[] = explosion.materials.map((row) => ({
    itemId: row.itemId,
    itemName: row.itemName,
    requiredQty: stored(row.qty),
    uomId: row.uomId,
    conversionFactor: row.conversionFactor,
    stockUomId: row.stockUomId,
    requiredStockQty: stored(row.stockQty),
    transferredQty: 0,
    consumedQty: 0,
    returnedQty: 0,
    sourceWarehouseId: row.sourceWarehouseId ?? text(out.sourceWarehouseId),
    operationId: row.operationId ?? only,
    includeItemInManufacturing: row.includeItemInManufacturing,
    rate: stored(row.rate),
  }));

  // calculate_operating_cost (operations.py:69-84): `total = additional + (actual or planned)`.
  const planned = operations.reduce(
    (sum, row) => sum + numberOf(row.plannedOperatingCost),
    0,
  );
  out.plannedOperatingCost = stored(planned);
  out.actualOperatingCost = 0;
  const additional = numberOf(headerIn.additionalOperatingCost);
  out.additionalOperatingCost = additional;
  out.totalOperatingCost = stored(additional + planned);
  return { header: out, items, operations, explosion };
}

/**
 * `validate_sales_order` (work_order.py:568): the sales order is confirmed and not on hold or closed, delivers by a delivery note, and
 * has the item (and the line, when the line is named). A line named without its order brings the order.
 */
export async function assertSalesOrderServes(
  tx: DatabaseConnection,
  header: Row,
  itemId: string,
): Promise<void> {
  const lineId = text(header.salesOrderLineId);
  let orderId = text(header.salesOrderId);
  if (!orderId && !lineId) return;
  const line = lineId
    ? await tx.query
        .selectFrom('salesOrderItems')
        .select(['id', 'documentId', 'itemCode'])
        .where('id', '=', lineId)
        .executeTakeFirst<Row>()
    : undefined;
  if (lineId && !line)
    throw refuse(
      'ACCOUNTING_MFG_WO_SO_ITEM',
      'The sales order line does not exist.',
      'salesOrderLineId',
    );
  if (line) {
    if (orderId && orderId !== String(line.documentId))
      throw refuse(
        'ACCOUNTING_MFG_WO_SO_ITEM',
        'The line is not on this sales order.',
        'salesOrderLineId',
      );
    orderId = String(line.documentId);
    header.salesOrderId = orderId;
  }
  const order = await tx.query
    .selectFrom('salesOrders')
    .select(['id', 'status', 'skipDeliveryNote'])
    .where('id', '=', orderId as string)
    .executeTakeFirst<Row>();
  if (
    !order ||
    !SALES_ORDER_OPEN.includes(String(order.status)) ||
    flag(order.skipDeliveryNote)
  )
    throw refuse(
      'ACCOUNTING_MFG_WO_SO_STATE',
      'The sales order must be confirmed, not on hold or closed, and delivered by a delivery note.',
      'salesOrderId',
    );
  const has = line
    ? String(line.itemCode) === itemId
    : Boolean(
        await tx.query
          .selectFrom('salesOrderItems')
          .select(['id'])
          .where('documentId', '=', orderId as string)
          .where('itemCode', '=', itemId)
          .executeTakeFirst<Row>(),
      );
  if (!has)
    throw refuse(
      'ACCOUNTING_MFG_WO_SO_ITEM',
      'The item is not on the sales order.',
      line ? 'salesOrderLineId' : 'salesOrderId',
    );
}

/** Header fields whose change moves the rows and the figures. */
const RECOMPUTE = [
  'itemId',
  'bomId',
  'qty',
  'skipTransfer',
  'wipWarehouseId',
  'fgWarehouseId',
  'sourceWarehouseId',
  'transferMaterialAgainst',
  'additionalOperatingCost',
  'salesOrderId',
  'salesOrderLineId',
];

/** The rules of a work order: what a save fills in and checks. An order past draft is not rewritten (the framework refuses the edit). */
export function workOrderRules(
  shortEntry: ShortEntry = () => Promise.resolve(false),
): DocumentRules {
  // The material shares of an order of several items, from the rules of a write to the moment its rows have ids.
  const planned = new WeakMap<DatabaseConnection, readonly MaterialShare[] | null>();
  const tie = async (tx: DatabaseConnection, id: string): Promise<void> => {
    if (!planned.has(tx)) return;
    const shares = planned.get(tx)!;
    planned.delete(tx);
    await syncProducts(tx, id, shares);
  };
  return {
    afterCreate: ({ tx }, { id }) => tie(tx, id),
    afterUpdate: ({ tx }, { id }) => tie(tx, id),
    beforeCreate: (_context, values) => {
      values.postingDate ??= today();
      return Promise.resolve();
    },
    lines: async ({ tx }, { id, before, values, lines, replaceLines }) => {
      if (before && !lines && !RECOMPUTE.some((name) => name in values)) return;
      const header: Row = { ...before, ...values };
      const stored = id
        ? await tx.query
            .selectFrom('workOrderProducts')
            .select([
              'itemId',
              'itemName',
              'bomId',
              'qty',
              'fgWarehouseId',
            ])
            .where('documentId', '=', id)
            .orderBy('sort')
            .execute<Row>()
        : [];
      // Finished good rows sent, else the ones the order already has: an order of several items.
      const products = lines?.products?.length ? lines.products : stored;
      if (products.length) {
        const built = await buildProducts(tx, header, products, {
          shortEntry: await shortEntry(tx),
        });
        Object.assign(values, built.header);
        replaceLines('products', built.products);
        replaceLines('items', built.items);
        replaceLines('operations', built.operations);
        planned.set(tx, built.shares);
        return;
      }
      const built = await buildWorkOrder(tx, header, {
        shortEntry: await shortEntry(tx),
      });
      await assertSalesOrderServes(tx, header, String(built.header.itemId));
      // "Hạn đi theo": a new order for a sales order, with no end day of its own, ends on the order's delivery date.
      const orderId = text(header.salesOrderId);
      if (
        orderId &&
        !dateText(header.expectedEndDate) &&
        (!before || 'salesOrderId' in values)
      ) {
        const day = await deliveryDateOf(
          tx,
          orderId,
          text(header.salesOrderLineId) ?? undefined,
        );
        if (day) values.expectedEndDate = day;
      }
      Object.assign(values, built.header, {
        salesOrderId: text(header.salesOrderId),
        salesOrderLineId: text(header.salesOrderLineId),
      });
      replaceLines('items', built.items);
      replaceLines('operations', built.operations);
    },
  };
}

export interface BuiltProducts {
  readonly header: Row;
  readonly products: Row[];
  readonly items: Row[];
  readonly operations: Row[];
  readonly shares: MaterialShare[];
}

/** The operations of one order as they must be the same to share an order: the same steps, in order, joined the same way. */
export const stepsKey = (operations: readonly Row[]): string =>
  operations
    .map(
      (row) =>
        `${String(row.operationId)}:${numberOf(row.sequence)}:${text(row.previousSteps) ?? ''}`,
    )
    .join(',');

/**
 * An order of several items (or of one for several sales order lines): each finished good is built as an order of its own
 * (`buildWorkOrder`), then the materials are added up into one row each, and the operation rows are kept per finished good.
 */
export async function buildProducts(
  tx: DatabaseConnection,
  headerIn: Row,
  rows: readonly Row[],
  options: { readonly shortEntry?: boolean } = {},
): Promise<BuiltProducts> {
  // One row for one item, whatever was sent.
  const asked = new Map<string, Row>();
  for (const [index, row] of rows.entries()) {
    const itemId = text(row.itemId);
    if (!itemId)
      throw refuse(
        'ACCOUNTING_MFG_WO_PRODUCT',
        'Every row names an item.',
        `lines.products.${index}.itemId`,
      );
    const held = asked.get(itemId);
    asked.set(itemId, {
      ...row,
      itemId,
      qty: stored(numberOf(held?.qty) + numberOf(row.qty)),
    });
  }
  const products: Row[] = [];
  const materials = new Map<string, Row & { usedBy: string[] }>();
  const operations: Row[] = [];
  const shares: MaterialShare[] = [];
  let first: BuiltWorkOrder | undefined;
  let firstName = '';
  for (const [index, row] of [...asked.values()].entries()) {
    let built: BuiltWorkOrder;
    try {
      built = await buildWorkOrder(
        tx,
        {
          ...headerIn,
          itemId: row.itemId,
          bomId: row.bomId,
          qty: row.qty,
          fgWarehouseId: row.fgWarehouseId ?? headerIn.fgWarehouseId,
          additionalOperatingCost: 0,
        },
        options,
      );
    } catch (error) {
      // Said at the row of the finished good it is about.
      if (error instanceof AccountingError)
        throw new AccountingError(
          error.reason as never,
          error.message,
          `lines.products.${index}.${error.field === 'bomId' ? 'itemId' : (error.field ?? 'qty')}`,
          error.metadata,
        );
      throw error;
    }
    const name = String(built.header.itemName);
    if (!first) {
      first = built;
      firstName = name;
    } else if (stepsKey(built.operations) !== stepsKey(first.operations))
      throw new AccountingError(
        'ACCOUNTING_MFG_WO_OPERATIONS_DIFFER',
        `${firstName} and ${name} go through different operations: they cannot share a work order.`,
        `lines.products.${index}.itemId`,
        { first: firstName, other: name },
      );
    products.push({
      itemId: built.header.itemId,
      itemName: name,
      bomId: built.header.bomId,
      qty: built.header.qty,
      uomId: built.header.uomId,
      producedQty: 0,
      processLossQty: 0,
      fgWarehouseId: built.header.fgWarehouseId,
      plannedOperatingCost: built.header.plannedOperatingCost,
      actualOperatingCost: 0,
    });
    const itemId = String(built.header.itemId);
    for (const item of built.items) {
      const key = materialKey(item);
      const held = materials.get(key);
      const stock = numberOf(item.requiredStockQty);
      // The same material in another unit is added in the unit of the first row.
      const qty = held
        ? stored(stock / (numberOf(held.conversionFactor) || 1))
        : numberOf(item.requiredQty);
      if (held) {
        held.requiredQty = stored(numberOf(held.requiredQty) + qty);
        held.requiredStockQty = stored(numberOf(held.requiredStockQty) + stock);
        held.usedBy.push(itemId);
      } else materials.set(key, { ...item, usedBy: [itemId] });
      shares.push({
        itemKey: key,
        productItemId: itemId,
        requiredQty: qty,
        requiredStockQty: stock,
      });
    }
    operations.push(
      ...built.operations.map((operation) => ({
        ...operation,
        productItemId: itemId,
      })),
    );
  }
  if (!first)
    throw refuse(
      'ACCOUNTING_MFG_WO_PRODUCT',
      'A work order makes at least one item.',
      'lines.products',
    );
  const total = (field: string) =>
    stored(products.reduce((all, row) => all + numberOf(row[field]), 0));
  const one = products.length === 1 ? products[0] : null;
  const planned = total('plannedOperatingCost');
  const additional = numberOf(headerIn.additionalOperatingCost);
  return {
    header: {
      ...first.header,
      itemId: one ? one.itemId : null,
      bomId: one ? one.bomId : null,
      itemName: products.map((row) => String(row.itemName)).join('\n'),
      uomId: sameUnit(products),
      qty: total('qty'),
      fgWarehouseId: first.header.fgWarehouseId,
      plannedOperatingCost: planned,
      additionalOperatingCost: additional,
      totalOperatingCost: stored(additional + planned),
      salesOrderId: text(headerIn.salesOrderId),
      salesOrderLineId: null,
    },
    products,
    items: [...materials.values()].map(({ usedBy, ...row }) => ({
      ...row,
      usedByItemIds: usedBy.join(','),
    })),
    operations,
    shares,
  };
}
