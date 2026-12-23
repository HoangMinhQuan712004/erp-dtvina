import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { factorOf, itemUnits, toStock } from '../catalogs/uom.js';
import type { DocumentRules } from '../documents/rules.js';
import { isSystemWrite } from '../documents/system-write.js';
import { DocumentError } from '../documents/values.js';
import { ORDERED_STATES, takingsOf } from './request-links.js';
import { MATERIAL_REQUEST, type RequestPurpose } from './request-types.js';
import {
  lineField,
  readItems,
  refuse,
  today,
  type PurchasingDeps,
  type Row,
} from './shared.js';

/** The rules of a request (dot-3, mục 1.1, 1.2 and 1.5): what a save fills in and checks. */

const unique = (values: readonly (string | null)[]): string[] => [
  ...new Set(values.filter((value): value is string => !!value)),
];

const chunks = <T>(list: readonly T[], size = 400): T[][] => {
  const out: T[][] = [];
  for (let at = 0; at < list.length; at += size)
    out.push(list.slice(at, at + size));
  return out;
};

/**
 * Where each item was bought last (the newest confirmed order), else the default supplier of the item (mục 1.2
 * `supplier`). A fixed number of statements, however many items.
 */
export async function usualSuppliers(
  tx: DatabaseConnection,
  itemIds: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const knex = await tx.client<Knex>();
  for (const part of chunks(unique(itemIds))) {
    const ranked = knex('purchase_order_items as i')
      .join('purchase_orders as o', 'o.id', 'i.document_id')
      .whereIn('i.item_code', part)
      .whereIn('o.status', ORDERED_STATES)
      .select(
        'i.item_code as item',
        'o.supplier as supplier',
        knex.raw(
          'row_number() over (partition by i.item_code order by o.transaction_date desc, o.created_at desc) as n',
        ),
      )
      .as('ranked');
    const latest: Row[] = await knex(ranked)
      .where('n', 1)
      .select('item', 'supplier');
    for (const row of latest)
      if (text(row.supplier)) out.set(String(row.item), String(row.supplier));
    const missing = part.filter((id) => !out.has(id));
    if (!missing.length) continue;
    const defaults = await tx.query
      .selectFrom('itemDefaultRows')
      .select(['documentId', 'defaultSupplier'])
      .where('documentId', 'in', missing)
      .execute<Row>();
    for (const row of defaults)
      if (text(row.defaultSupplier))
        out.set(String(row.documentId), String(row.defaultSupplier));
  }
  return out;
}

/** `item|warehouse` → what is on hand. */
export async function onHandOf(
  tx: DatabaseConnection,
  itemIds: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (const part of chunks(unique(itemIds))) {
    const rows = await tx.query
      .selectFrom('stockBins')
      .select(['itemCode', 'warehouse', 'actualQty'])
      .where('itemCode', 'in', part)
      .execute<Row>();
    for (const row of rows)
      out.set(
        `${String(row.itemCode)}|${String(row.warehouse)}`,
        numberOf(row.actualQty),
      );
  }
  return out;
}

const SUMMARY_LENGTH = 500;

async function buildRequest(
  tx: DatabaseConnection,
  deps: PurchasingDeps,
  header: Row,
  sent: readonly Row[],
): Promise<{ header: Row; items: Row[] }> {
  const closed = await deps.closed(tx);
  const stockOn = !closed.has('stock');
  const purpose = (text(header.purpose) ?? 'purchase') as RequestPurpose;
  if (!stockOn && purpose !== 'purchase')
    refuse(
      'PURCHASING_MR_PURPOSE_STOCK',
      'Kho is switched off: only a request to buy can be written.',
      'purpose',
    );
  const transactionDate = dateText(header.transactionDate) ?? today();
  const out: Row = { purpose, transactionDate };
  if (!sent.length)
    refuse('PURCHASING_MR_NO_ITEMS', 'The request has no item line.', 'lines');

  const ids = unique(sent.map((row) => text(row.itemCode)));
  const items = await readItems(tx, ids);
  const units = await itemUnits(tx, ids);
  const suppliers =
    purpose === 'purchase'
      ? await usualSuppliers(tx, ids)
      : new Map<string, string>();
  const onHand = stockOn ? await onHandOf(tx, ids) : new Map<string, number>();
  const groups = new Set<string>();
  const warehouseIds = unique([
    text(header.setWarehouse),
    ...sent.map((row) => text(row.warehouse)),
  ]);
  if (warehouseIds.length)
    for (const row of await tx.query
      .selectFrom('warehouses')
      .select(['id', 'isGroup'])
      .where('id', 'in', warehouseIds)
      .execute<Row>())
      if (flag(row.isGroup)) groups.add(String(row.id));

  const rows: Row[] = [];
  for (const [index, raw] of sent.entries()) {
    const row: Row = { ...raw };
    const item = items.get(text(row.itemCode) ?? '');
    if (!item)
      throw new DocumentError(
        'INVALID_VALUE',
        `Row ${index + 1}: choose the item.`,
        lineField(index, 'itemCode'),
      );
    if (purpose === 'purchase' && !item.isPurchaseItem)
      refuse(
        'PURCHASING_MR_ITEM_PURPOSE',
        `${item.name} is not marked as bought.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    if (purpose !== 'purchase' && !item.isStockItem)
      refuse(
        'PURCHASING_MR_ITEM_STOCK',
        `${item.name} is not kept in stock.`,
        lineField(index, 'itemCode'),
        { item: item.name },
      );
    row.itemName = text(row.itemName) ?? item.name;
    row.description = text(row.description) ?? item.description;
    row.itemGroup = item.itemGroup;
    const uom =
      text(row.uom) ??
      (purpose === 'purchase' ? item.purchaseUom : null) ??
      item.stockUom;
    row.uom = uom;
    row.stockUom = item.stockUom;
    let factor = numberOf(row.conversionFactor);
    if (uom === item.stockUom) factor = 1;
    else if (!(factor > 0))
      factor =
        units[item.id]?.units.find((unit) => unit.uom === uom)?.factor ??
        (await factorOf(tx, item.id, uom, lineField(index, 'uom'))).factor;
    row.conversionFactor = factor;
    const qty = numberOf(row.qty);
    if (!(qty > 0))
      refuse(
        'PURCHASING_MR_QTY',
        `Row ${index + 1}: the quantity must be above zero.`,
        lineField(index, 'qty'),
        { item: item.name },
      );
    row.stockQty = await toStock(
      tx,
      qty,
      factor,
      { uom, stockUom: item.stockUom },
      lineField(index, 'qty'),
    );
    const warehouse =
      text(row.warehouse) ?? text(header.setWarehouse) ?? item.defaultWarehouse;
    row.warehouse = warehouse;
    const needsWarehouse =
      stockOn && (purpose !== 'purchase' || item.isStockItem);
    if (needsWarehouse && (!warehouse || groups.has(warehouse)))
      refuse(
        'PURCHASING_MR_WAREHOUSE',
        `Choose the warehouse for ${item.name}.`,
        lineField(index, 'warehouse'),
        { item: item.name },
      );
    const from =
      purpose === 'transfer'
        ? (text(row.fromWarehouse) ?? text(header.setFromWarehouse))
        : null;
    row.fromWarehouse = from;
    if (purpose === 'transfer') {
      if (!from)
        refuse(
          'PURCHASING_MR_WAREHOUSE',
          `Choose the warehouse ${item.name} is taken from.`,
          lineField(index, 'fromWarehouse'),
          { item: item.name },
        );
      if (from === warehouse)
        refuse(
          'PURCHASING_MR_SAME_WAREHOUSE',
          `${item.name}: the two warehouses must differ.`,
          lineField(index, 'fromWarehouse'),
          { item: item.name },
        );
    }
    const scheduleDate =
      dateText(row.scheduleDate) ?? dateText(header.scheduleDate);
    if (!scheduleDate || scheduleDate < transactionDate)
      refuse(
        'PURCHASING_MR_SCHEDULE_DATE',
        `${item.name}: the needed day is required and not before the request date.`,
        lineField(index, 'scheduleDate'),
        { item: item.name },
      );
    row.scheduleDate = scheduleDate;
    row.supplier =
      purpose === 'purchase'
        ? (text(row.supplier) ?? suppliers.get(item.id) ?? null)
        : null;
    row.onHandQty =
      warehouse && item.isStockItem && stockOn
        ? (onHand.get(`${item.id}|${warehouse}`) ?? 0)
        : null;
    row.orderedQty = 0;
    row.receivedQty = 0;
    rows.push(row);
  }
  const days = rows.map((row) => String(row.scheduleDate)).sort();
  out.scheduleDate = flag(header.autoReorder) ? days[days.length - 1] : days[0];
  const summary = [...new Set(rows.map((row) => String(row.itemName)))].join(
    ', ',
  );
  out.itemSummary =
    summary.length > SUMMARY_LENGTH
      ? `${summary.slice(0, SUMMARY_LENGTH - 1)}…`
      : summary;
  return { header: out, items: rows };
}

/** Header fields whose change moves the lines' defaults. */
const RECOMPUTE = [
  'purpose',
  'transactionDate',
  'scheduleDate',
  'setWarehouse',
  'setFromWarehouse',
];

export function requestRules(deps: PurchasingDeps): DocumentRules {
  const storedLines = (tx: DatabaseConnection, id: string) =>
    tx.query
      .selectFrom('materialRequestItems')
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .execute<Row>();
  return {
    beforeCreate: (_context, values) => {
      values.transactionDate ??= today();
      // Only the nightly run makes an automatic request.
      if (!isSystemWrite(MATERIAL_REQUEST)) {
        values.autoReorder = false;
        values.reorderKey = null;
      }
      return Promise.resolve();
    },
    beforeUpdate: (_context, { values }) => {
      delete values.autoReorder;
      delete values.reorderKey;
      return Promise.resolve();
    },
    lines: async ({ tx }, { id, before, values, lines, replaceLines }) => {
      if (before && !lines && !RECOMPUTE.some((name) => name in values)) return;
      const header: Row = { ...before, ...values };
      // The header's day is worked out from the lines, so only a day the person sent fills an empty line; a line left
      // empty in an edited draft takes the stored one, which its box shows faintly (chủ dự án 2026-12-22).
      if (
        !('scheduleDate' in values) &&
        !lines?.items?.some((row) => !dateText(row.scheduleDate))
      )
        header.scheduleDate = null;
      const items =
        lines?.items ??
        (id !== undefined
          ? (await storedLines(tx, id)).map((row) => {
              const rest = { ...row };
              delete rest.id;
              delete rest.documentId;
              delete rest.sort;
              return rest;
            })
          : []);
      const built = await buildRequest(tx, deps, header, items);
      Object.assign(values, built.header);
      replaceLines('items', built.items);
    },
  };
}

/** The documents made from a request that are past draft. */
export async function submittedDocuments(
  tx: DatabaseConnection,
  requestId: string,
): Promise<string[]> {
  return [
    ...new Set(
      (await takingsOf(tx, [requestId]))
        .filter((taking) => !['draft', 'returned'].includes(taking.status))
        .map((taking) => taking.number ?? taking.documentId),
    ),
  ];
}

/** The requests for quotation asking for its lines that are past draft. */
async function submittedRfqs(
  tx: DatabaseConnection,
  requestId: string,
): Promise<string[]> {
  const rows = await tx.query
    .selectFrom('requestForQuotationItems')
    .innerJoin(
      'requestForQuotations',
      'requestForQuotations.id',
      'requestForQuotationItems.documentId',
    )
    .select(['requestForQuotations.number as number'])
    .where('requestForQuotationItems.materialRequest', '=', requestId)
    .where('requestForQuotations.status', 'not in', [
      'draft',
      'returned',
      'cancelled',
    ])
    .execute<{ number: string }>();
  return [...new Set(rows.map((row) => String(row.number)))];
}

/** What a step of a request checks, in the step's transaction (mục 1.5). */
export async function requestStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly transition: string },
): Promise<void> {
  if (step.transition !== 'cancel') return;
  const numbers = [
    ...(await submittedDocuments(tx, step.id)),
    ...(await submittedRfqs(tx, step.id)),
  ];
  if (!numbers.length) return;
  const list = numbers.join(', ');
  refuse(
    'PURCHASING_MR_HAS_DOCUMENTS',
    `The request already has ${list}. Cancel these first.`,
    undefined,
    { list },
  );
}
