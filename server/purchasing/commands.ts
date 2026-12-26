import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { diffFields, type AuditService } from '../audit/service.js';
import { docKey, type DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { ProcessEngine } from '../process/engine.js';
import { lockEntries } from '../process/progress.js';
import { PURCHASE_ORDER, PURCHASE_RECEIPT } from './documents.js';
import { buildOrder, storedOrderLines, withoutKeys } from './order.js';
import {
  pendingReturn,
  receiptRights,
  storedReceiptItems,
  writeReturnPending,
} from './receipt.js';
import {
  lastBaseRate,
  lineField,
  refuse,
  today,
  type PurchasingDeps,
  type Row,
} from './shared.js';
import { voucherLedger, withoutCost } from '../stock/voucher-figures.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { orderQuotationCorrected } from './quote-links.js';
import { orderRequestCorrected } from './request-links.js';
import { assertStillPriced } from '../documents/source-reach.js';

/** "Sửa đơn" and "Đã trả người bán" (docs/design/mua-hang-fields/dot-1-don-va-nhan.md, mục 2.4 and decision 1). */

export interface CommandDeps {
  readonly purchasing: PurchasingDeps;
  readonly registry: DocumentRegistry;
  readonly documents: () => DocumentService;
  readonly engine: () => ProcessEngine;
  readonly audit: () => AuditService | undefined;
}

export interface OrderLineInput {
  readonly id?: string;
  readonly [field: string]: unknown;
}

const PRICE_INPUT = [
  'priceListRate',
  'discountPercentage',
  'discountAmount',
  'rate',
] as const;
const EDITABLE = [
  'itemCode',
  'description',
  'qty',
  'uom',
  'scheduleDate',
  'warehouse',
  'itemTaxTemplate',
  ...PRICE_INPUT,
] as const;

const EPSILON = 1e-9;

/** The states an order is corrected in: approved and not finished with. */
const EDIT_STATES = ['approved', 'active', 'paused', 'completed'];

const forbidden = (): DocumentError =>
  new DocumentError('ACTION_DENIED', 'You may not do this.');

async function readDocument(
  tx: DatabaseConnection,
  table: string,
  id: string,
): Promise<Row> {
  const record = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!record)
    throw new DocumentError('DOC_NOT_FOUND', 'The document does not exist.');
  return record;
}

/** The person must see the record and hold its approving right (decision 2). */
export async function assertMayCorrect(
  deps: CommandDeps,
  caller: DocumentCaller,
  typeKey: string,
  id: string,
): Promise<void> {
  const type = deps.registry.get(typeKey);
  if (!type) throw new DocumentError('DOC_NOT_FOUND', 'Unknown type.');
  const documents = deps.documents();
  if (!(await documents.canView(caller, typeKey, id))) throw forbidden();
  if (!(await documents.canAct(caller, type, id, 'submit'))) throw forbidden();
}

const referenced = async (
  tx: DatabaseConnection,
  table: string,
  parent: string,
  lineId: string,
): Promise<boolean> => {
  const rows = await tx.query
    .selectFrom(table)
    .select(['documentId'])
    .where('purchaseOrderItem', '=', lineId)
    .execute<Row>();
  if (!rows.length) return false;
  return !!(await tx.query
    .selectFrom(parent)
    .select(['id'])
    .where(
      'id',
      'in',
      rows.map((row) => String(row.documentId)),
    )
    .where('status', '!=', 'cancelled')
    .executeTakeFirst());
};

/**
 * Corrects the lines of an approved order. `lines` is the whole new list: a line with its id is kept, one left out is
 * removed, one without an id is added. The item and the unit of a kept line never change.
 */
export async function updateOrderItems(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
  input: readonly OrderLineInput[],
): Promise<void> {
  await lockEntries(tx, [docKey(PURCHASE_ORDER, id)]);
  const record = await readDocument(tx, 'purchaseOrders', id);
  const status = String(record.status);
  if (status === 'closed')
    refuse('PURCHASING_PO_CLOSED', 'The order is closed.', undefined, {
      number: text(record.number) ?? '',
    });
  if (!EDIT_STATES.includes(status))
    refuse(
      'PURCHASING_PO_NOT_APPROVED',
      'The order is not approved.',
      undefined,
      {
        number: text(record.number) ?? '',
      },
    );
  const stored = await storedOrderLines(tx, id);
  const byId = new Map(stored.items.map((row) => [String(row.id), row]));
  const access = await deps.documents().fieldAccess(caller, PURCHASE_ORDER);
  const mayPrice = (access.levels.get('cost') ?? 'edit') === 'edit';

  const items: Row[] = input.map((line, index) => {
    const kept = line.id ? byId.get(line.id) : undefined;
    if (line.id && !kept)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: not a line of this order.`,
        lineField(index, 'id'),
      );
    const row: Row = kept ? withoutKeys(kept) : {};
    const priced =
      mayPrice && PRICE_INPUT.some((name) => line[name] !== undefined);
    // A new price replaces the old one and whatever it was worked out from.
    if (kept && priced) for (const name of PRICE_INPUT) row[name] = null;
    for (const name of EDITABLE) {
      if (line[name] === undefined) continue;
      if (!mayPrice && (PRICE_INPUT as readonly string[]).includes(name))
        continue;
      row[name] = line[name];
    }
    if (kept && priced && line.priceListRate === undefined)
      row.priceListRate =
        line.rate === undefined ? kept.priceListRate : line.rate;
    if (kept) {
      const item = text(kept.itemName) ?? '';
      if (
        String(row.itemCode) !== String(kept.itemCode) ||
        String(row.uom) !== String(kept.uom)
      )
        refuse(
          'PURCHASING_PO_LINE_CHANGED',
          `${item}: the item and the unit cannot change.`,
          lineField(index, 'itemCode'),
          { item },
        );
      if (numberOf(row.qty) < numberOf(kept.receivedQty) - EPSILON)
        refuse(
          'PURCHASING_PO_BELOW_RECEIVED',
          `${item}: less than what was received.`,
          lineField(index, 'qty'),
          { item },
        );
      if (numberOf(row.qty) < numberOf(kept.invoicedQty) - EPSILON)
        refuse(
          'PURCHASING_PO_BELOW_INVOICED',
          `${item}: less than what was invoiced.`,
          lineField(index, 'qty'),
          { item },
        );
    }
    return row;
  });

  const keptIds = new Set(input.flatMap((line) => line.id ?? []));
  for (const [lineId, row] of byId) {
    if (keptIds.has(lineId)) continue;
    const item = text(row.itemName) ?? '';
    if (
      numberOf(row.receivedQty) > 0 ||
      numberOf(row.invoicedQty) > 0 ||
      (await referenced(tx, 'purchaseReceiptItems', 'purchaseReceipts', lineId))
    )
      refuse(
        'PURCHASING_PO_LINE_IN_USE',
        `${item}: documents were made from this line.`,
        'lines',
        { item },
      );
  }

  const header: Row = { ...record };
  const built = await buildOrder(
    tx,
    deps.purchasing,
    header,
    items,
    stored.taxes.map(withoutKeys),
  );
  assertStillPriced(
    // A typed 0 is judged as typed: the build would quietly put the list price in its place (#287).
    built.items.map((row, index) => {
      const line = input[index];
      return line?.rate !== undefined && !numberOf(line.rate)
        ? { itemName: row.itemName, isFreeItem: row.isFreeItem, rate: 0 }
        : row;
    }),
    (index) => {
      const line = input[index];
      return line?.id ? byId.get(line.id) : undefined;
    },
    (access.levels.get('cost') ?? 'edit') !== 'hidden',
  );
  input.forEach((line, index) => {
    const kept = line.id ? byId.get(line.id) : undefined;
    if (
      kept &&
      numberOf(kept.invoicedQty) > 0 &&
      Math.abs(numberOf(built.items[index].rate) - numberOf(kept.rate)) >
        EPSILON
    )
      refuse(
        'PURCHASING_PO_PRICE_INVOICED',
        `${String(kept.itemName)}: invoiced, the price cannot change.`,
        lineField(index, 'rate'),
        { item: String(kept.itemName) },
      );
  });
  if (
    numberOf(built.header.grandTotal) <
    numberOf(record.advancePaid) - EPSILON
  )
    refuse(
      'PURCHASING_PO_BELOW_ADVANCE',
      'The total would be below what was paid in advance.',
      'lines',
    );

  const write = async (
    table: string,
    rows: readonly Row[],
    ids: readonly (string | undefined)[],
  ) => {
    const old = await tx.query
      .selectFrom(table)
      .select(['id'])
      .where('documentId', '=', id)
      .execute<Row>();
    const stay = new Set(ids.flatMap((value) => value ?? []));
    for (const row of old)
      if (!stay.has(String(row.id)))
        await tx.query
          .deleteFrom(table)
          .where('id', '=', String(row.id))
          .execute();
    for (const [sort, row] of rows.entries()) {
      const existing = ids[sort];
      if (existing)
        await tx.query
          .updateTable(table)
          .set({ ...row, sort })
          .where('id', '=', existing)
          .execute();
      else
        await tx.query
          .insertInto(table)
          .values({ ...row, id: randomUUID(), documentId: id, sort })
          .execute();
    }
  };
  await write(
    'purchaseOrderItems',
    built.items.map(withoutKeys),
    input.map((line) => line.id),
  );
  await write('purchaseOrderTaxes', built.taxes.map(withoutKeys), []);
  await write(
    'purchaseOrderPaymentSchedules',
    built.paymentSchedule.map(withoutKeys),
    [],
  );
  await write(
    'purchaseOrderItemTaxDetails',
    built.itemWiseTaxDetails.map(withoutKeys),
    [],
  );
  const set: Row = {
    ...built.header,
    updatedById: caller.userId,
    updatedAt: new Date(),
  };
  await tx.query
    .updateTable('purchaseOrders')
    .set(set)
    .where('id', '=', id)
    .execute();

  const summary = (rows: readonly Row[]) =>
    rows
      .map(
        (row) =>
          `${String(row.itemName)}: ${numberOf(row.qty)} x ${roundTo(numberOf(row.rate), 9)}`,
      )
      .join('; ');
  await deps.audit()?.record(tx, {
    category: 'data',
    action: 'record.update',
    objectType: PURCHASE_ORDER,
    objectId: id,
    objectLabel: text(record.number) ?? undefined,
    changes: {
      fields: diffFields(
        {
          items: summary(stored.items),
          grandTotal: numberOf(record.grandTotal),
        },
        {
          items: summary(built.items),
          grandTotal: numberOf(built.header.grandTotal),
        },
        ['items', 'grandTotal'],
      ),
    },
  });
  await deps.engine().settle(tx, [docKey(PURCHASE_ORDER, id)], {
    type: PURCHASE_ORDER,
    id,
    number: text(record.number),
  });
  await orderQuotationCorrected(tx, deps.engine(), id, stored.items);
  await orderRequestCorrected(
    tx,
    deps.engine(),
    id,
    stored.items,
    !(await deps.purchasing.closed(tx)).has('materialRequests'),
  );
}

export interface ReturnInput {
  readonly returnDate?: string;
  readonly slipNumber?: string | null;
  readonly lines: readonly { readonly lineId: string; readonly qty: number }[];
}

/** Writes down that rejected or held goods went back to the supplier. Nothing moves in stock or in the books. */
export async function returnToSupplier(
  tx: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
  input: ReturnInput,
): Promise<void> {
  await lockEntries(tx, [docKey(PURCHASE_RECEIPT, id)]);
  const record = await readDocument(tx, 'purchaseReceipts', id);
  if (
    ['draft', 'returned', 'review', 'cancelled'].includes(String(record.status))
  )
    throw new DocumentError('NOT_EDITABLE', 'The receipt is not approved.');
  const rows = await storedReceiptItems(tx, id);
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const returnDate = dateText(input.returnDate) ?? today();
  const notes: string[] = [];
  for (const [index, line] of input.lines.entries()) {
    const row = byId.get(line.lineId);
    if (!row)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: not a line of this receipt.`,
        lineField(index, 'lineId'),
      );
    const item = text(row.itemName) ?? '';
    if (!(line.qty > 0) || line.qty > pendingReturn(row) + EPSILON)
      refuse(
        'PURCHASING_PR_RETURN_QTY',
        `${item}: more than what is still held.`,
        lineField(index, 'qty'),
        { item },
      );
    row.returnedToSupplierQty = roundTo(
      numberOf(row.returnedToSupplierQty) + line.qty,
      9,
    );
    await tx.query
      .updateTable('purchaseReceiptItems')
      .set({ returnedToSupplierQty: row.returnedToSupplierQty })
      .where('id', '=', line.lineId)
      .execute();
    await tx.query
      .insertInto('purchaseReceiptReturns')
      .values({
        id: randomUUID(),
        receiptId: id,
        lineId: line.lineId,
        qty: line.qty,
        returnDate,
        slipNumber: text(input.slipNumber),
        createdById: caller.userId,
        createdAt: new Date(),
      })
      .execute();
    notes.push(`${line.qty} ${item}`);
  }
  await writeReturnPending(tx, id, true);
  await deps.audit()?.record(tx, {
    category: 'data',
    action: 'record.update',
    objectType: PURCHASE_RECEIPT,
    objectId: id,
    objectLabel: text(record.number) ?? undefined,
    changes: {
      fields: {
        returnedToSupplierQty: { from: null, to: notes.join(', ') },
      },
    },
  });
}

/** What went back to the supplier from one receipt, newest last. */
export async function returnsOf(
  connection: DatabaseConnection,
  id: string,
): Promise<Row[]> {
  const rows = await connection.query
    .selectFrom('purchaseReceiptReturns')
    .select([
      'id',
      'lineId',
      'qty',
      'returnDate',
      'slipNumber',
      'createdById',
      'createdAt',
    ])
    .where('receiptId', '=', id)
    .orderBy('createdAt')
    .execute<Row>();
  return rows.map((row) => ({
    ...row,
    qty: numberOf(row.qty),
    returnDate: dateText(row.returnDate),
  }));
}

export interface ItemFact {
  readonly itemCode: string;
  /** On hand, in the item's stock unit: in the warehouse asked for, else in all of them. */
  readonly stockQty: number;
  readonly stockUom: string | null;
  /** Ordered on approved orders and not received yet, in the stock unit. */
  readonly incomingQty: number;
  /** Per stock unit, company currency, of the latest approved receipt; absent for who holds no "Giá". */
  readonly lastBaseRate?: number | null;
}

/** What the order form shows beside an item before it is ordered. */
export async function itemFacts(
  connection: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  itemCodes: readonly string[],
  warehouse: string | undefined,
): Promise<ItemFact[]> {
  await deps.documents().assertCanView(caller, PURCHASE_ORDER);
  const access = await deps.documents().fieldAccess(caller, PURCHASE_ORDER);
  const priced = (access.levels.get('cost') ?? 'edit') !== 'hidden';
  const items = await connection.query
    .selectFrom('items')
    .select(['id', 'uom'])
    .where('id', 'in', [...itemCodes])
    .execute<Row>();
  let bins = connection.query
    .selectFrom('stockBins')
    .select(['itemCode', 'actualQty'])
    .where('itemCode', 'in', [...itemCodes]);
  if (warehouse) bins = bins.where('warehouse', '=', warehouse);
  const onHand = await bins.execute<Row>();
  const waiting = await openOrderLines(connection, itemCodes, warehouse);
  const sum = (rows: readonly Row[], id: string, of: (row: Row) => number) =>
    roundTo(
      rows
        .filter((row) => String(row.itemCode) === id)
        .reduce((total, row) => total + of(row), 0),
      6,
    );
  const out: ItemFact[] = [];
  for (const item of items) {
    const id = String(item.id);
    out.push({
      itemCode: id,
      stockQty: sum(onHand, id, (row) => numberOf(row.actualQty)),
      stockUom: text(item.uom),
      incomingQty: sum(waiting, id, stillToCome),
      ...(priced ? { lastBaseRate: await lastBaseRate(connection, id) } : {}),
    });
  }
  return out;
}

const stillToCome = (row: Row): number =>
  Math.max(numberOf(row.qty) - numberOf(row.receivedQty), 0) *
  (numberOf(row.conversionFactor) || 1);

/** The lines of approved orders not yet received in full. */
async function openOrderLines(
  connection: DatabaseConnection,
  itemCodes: readonly string[],
  warehouse: string | undefined,
): Promise<Row[]> {
  let open = connection.query
    .selectFrom('purchaseOrderItems')
    .innerJoin(
      'purchaseOrders',
      'purchaseOrders.id',
      'purchaseOrderItems.documentId',
    )
    .select([
      'purchaseOrderItems.itemCode as itemCode',
      'purchaseOrderItems.warehouse as warehouse',
      'purchaseOrderItems.qty as qty',
      'purchaseOrderItems.receivedQty as receivedQty',
      'purchaseOrderItems.conversionFactor as conversionFactor',
    ])
    .where('purchaseOrderItems.itemCode', 'in', [...itemCodes])
    .where('purchaseOrders.status', 'in', ['approved', 'active']);
  if (warehouse)
    open = open.where('purchaseOrderItems.warehouse', '=', warehouse);
  return open.execute<Row>();
}

export interface LineStock {
  readonly itemCode: string;
  /** The warehouse asked for; `''` when the line and the head named none. */
  readonly warehouse: string;
  /** On hand in the item's stock unit: in `warehouse`, else in the item's own (when asked), else in all of them. */
  readonly stockQty: number;
  /** Still to come on approved orders, stock unit, for the same warehouse. */
  readonly incomingQty: number;
  readonly stockUom: string | null;
  readonly defaultWarehouse: string | null;
}

/**
 * The stock beside each line of a request, each in its own warehouse, in one request (chủ dự án 2026-12-22).
 * `itemDefault`: a pair without a warehouse counts the item's default warehouse, as the save fills the line with it.
 */
export async function lineStock(
  connection: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  pairs: readonly { readonly itemCode: string; readonly warehouse: string }[],
  itemDefault: boolean,
): Promise<LineStock[]> {
  await deps.documents().assertCanView(caller, PURCHASE_ORDER);
  const codes = [...new Set(pairs.map((pair) => pair.itemCode))];
  const items = await connection.query
    .selectFrom('items')
    .select(['id', 'uom', 'defaultWarehouse'])
    .where('id', 'in', codes)
    .execute<Row>();
  const bins = await connection.query
    .selectFrom('stockBins')
    .select(['itemCode', 'warehouse', 'actualQty'])
    .where('itemCode', 'in', codes)
    .execute<Row>();
  const waiting = await openOrderLines(connection, codes, undefined);
  const out: LineStock[] = [];
  for (const pair of pairs) {
    const item = items.find((row) => String(row.id) === pair.itemCode);
    if (!item) continue;
    const own = text(item.defaultWarehouse);
    const at = pair.warehouse || (itemDefault ? own : null);
    out.push({
      itemCode: pair.itemCode,
      warehouse: pair.warehouse,
      stockQty: roundTo(
        bins
          .filter(
            (row) =>
              String(row.itemCode) === pair.itemCode &&
              (!at || String(row.warehouse) === at),
          )
          .reduce((total, row) => total + numberOf(row.actualQty), 0),
        6,
      ),
      incomingQty: roundTo(
        waiting
          .filter(
            (row) =>
              String(row.itemCode) === pair.itemCode &&
              (!at || String(row.warehouse) === at),
          )
          .reduce((total, row) => total + stillToCome(row), 0),
        6,
      ),
      stockUom: text(item.uom),
      defaultWarehouse: own,
    });
  }
  return out;
}

/** The receipts of an order that are written and not confirmed yet, those the person may open. */
export async function pendingReceipts(
  connection: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  orderId: string,
): Promise<Row[]> {
  if (!(await deps.documents().canView(caller, PURCHASE_ORDER, orderId)))
    throw forbidden();
  const lines = await connection.query
    .selectFrom('purchaseReceiptItems')
    .select(['documentId', 'purchaseOrderItem', 'itemCode', 'qty', 'uom'])
    .where('purchaseOrder', '=', orderId)
    .execute<Row>();
  if (!lines.length) return [];
  const headers = await connection.query
    .selectFrom('purchaseReceipts')
    .select(['id', 'number', 'status', 'createdById'])
    .where(
      'id',
      'in',
      lines.map((row) => String(row.documentId)),
    )
    .where('status', 'in', ['draft', 'returned', 'review'])
    .execute<Row>();
  const out: Row[] = [];
  for (const header of headers) {
    const id = String(header.id);
    if (!(await deps.documents().canView(caller, PURCHASE_RECEIPT, id)))
      continue;
    out.push({
      ...header,
      lines: lines
        .filter((row) => String(row.documentId) === id)
        .map((row) => ({
          purchaseOrderItem: row.purchaseOrderItem,
          itemCode: row.itemCode,
          qty: numberOf(row.qty),
          uom: row.uom,
        })),
    });
  }
  return out;
}

/**
 * What the receipt screen needs to ask about a surplus before the server refuses it: the allowance of Thiết lập mua
 * hàng, the role that may take a surplus into stock and whether the person holds it. A warehouse keeper may not read
 * the settings themselves.
 */
export async function receiptRulesFor(
  connection: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
): Promise<{
  readonly overReceiptAllowance: number;
  readonly overReceiptRole: string | null;
  readonly canOverReceipt: boolean;
}> {
  await deps.documents().assertCanView(caller, PURCHASE_RECEIPT);
  const settings = await readSettingsGroup(connection, 'buying');
  const rights = await receiptRights(connection, deps.purchasing, caller);
  return {
    overReceiptAllowance: numberOf(settings.overReceiptAllowance),
    overReceiptRole: text(settings.overReceiptRole),
    canOverReceipt: rights.overReceipt,
  };
}

/** The stock ledger rows a receipt wrote, the money left out for a person without the "Giá" group. */
export async function receiptLedger(
  connection: DatabaseConnection,
  deps: CommandDeps,
  caller: DocumentCaller,
  id: string,
): Promise<{ readonly rows: readonly Row[] }> {
  const documents = deps.documents();
  if (!(await documents.canView(caller, PURCHASE_RECEIPT, id)))
    throw forbidden();
  const access = await documents.fieldAccess(caller, PURCHASE_RECEIPT);
  const priced = (access.levels.get('cost') ?? 'edit') !== 'hidden';
  const found = await voucherLedger(connection, { type: PURCHASE_RECEIPT, id });
  const rows = found.rows.map((row): Row => ({ ...row }));
  return priced ? { rows } : withoutCost({ rows });
}
