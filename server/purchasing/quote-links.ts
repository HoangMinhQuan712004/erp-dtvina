import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { ProcessCause, ProcessEngine } from '../process/engine.js';
import { lockEntries } from '../process/progress.js';
import { REQUEST_FOR_QUOTATION, SUPPLIER_QUOTATION } from './quote-types.js';
import { refuse, type Row } from './shared.js';

/**
 * How requests for quotation, quotations and purchase orders follow one another (dot-3, mục 3 to 5). A request and its
 * quotations are joined by the field of the quotation, not by the document chain: a chain would move the request to
 * "completed" at the first quotation and then take no second one. An order and its quotation are chained.
 */

/** A request for quotation in one of these takes quotations. */
export const OPEN_QUOTING_STATES = ['approved', 'active', 'completed'];
/** A quotation in one of these may still be ordered from. */
export const ORDERABLE_QUOTATION_STATES = ['approved', 'active', 'completed'];
/** A quotation confirmed and not cancelled: its supplier has answered. */
export const RECEIVED_STATES = [
  'approved',
  'active',
  'paused',
  'completed',
  'closed',
];
/** An order whose quantity counts as ordered from its quotation; a closed order keeps it. */
export const ORDERED_STATES = RECEIVED_STATES;

const unique = (values: readonly (string | null)[]): string[] => [
  ...new Set(values.filter((value): value is string => !!value)),
];

/** One order line that names a quoted line. */
export interface QuotedTaking {
  readonly orderId: string;
  readonly number: string | null;
  readonly status: string;
  readonly quotation: string;
  readonly quotationItem: string;
  /** In stock units. */
  readonly stockQty: number;
}

/** The order lines, not cancelled, that name a line of the quotations `ids`. */
export async function quotedTakings(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<QuotedTaking[]> {
  if (!ids.length) return [];
  const rows = await tx.query
    .selectFrom('purchaseOrderItems')
    .innerJoin(
      'purchaseOrders',
      'purchaseOrders.id',
      'purchaseOrderItems.documentId',
    )
    .select([
      'purchaseOrderItems.supplierQuotation as quotation',
      'purchaseOrderItems.supplierQuotationItem as quotationItem',
      'purchaseOrderItems.stockQty as stockQty',
      'purchaseOrders.id as orderId',
      'purchaseOrders.number as number',
      'purchaseOrders.status as status',
    ])
    .where('purchaseOrderItems.supplierQuotation', 'in', [...ids])
    .where('purchaseOrders.status', '!=', 'cancelled')
    .execute<Row>();
  return rows.map((row) => ({
    orderId: String(row.orderId),
    number: text(row.number),
    status: String(row.status),
    quotation: String(row.quotation),
    quotationItem: String(row.quotationItem),
    stockQty: numberOf(row.stockQty),
  }));
}

/** Who has answered the requests `ids`, then their percent and status. */
export async function refreshRfqs(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  ids: readonly (string | null)[],
  cause?: ProcessCause,
): Promise<void> {
  const requests = unique(ids);
  if (!requests.length) return;
  const keys = requests.map((id) => docKey(REQUEST_FOR_QUOTATION, id));
  await lockEntries(tx, keys);
  const answered = new Set(
    (
      await tx.query
        .selectFrom('supplierQuotations')
        .select(['requestForQuotation', 'supplier'])
        .where('requestForQuotation', 'in', requests)
        .where('status', 'in', RECEIVED_STATES)
        .execute<Row>()
    ).map(
      (row) => `${String(row.requestForQuotation)} ${String(row.supplier)}`,
    ),
  );
  const rows = await tx.query
    .selectFrom('requestForQuotationSuppliers')
    .select(['id', 'documentId', 'supplier', 'quoteStatus'])
    .where('documentId', 'in', requests)
    .execute<Row>();
  for (const row of rows) {
    const status = answered.has(
      `${String(row.documentId)} ${String(row.supplier)}`,
    )
      ? 'received'
      : 'pending';
    if (row.quoteStatus !== status)
      await tx.query
        .updateTable('requestForQuotationSuppliers')
        .set({ quoteStatus: status })
        .where('id', '=', String(row.id))
        .execute();
  }
  await engine.settle(tx, keys, cause);
}

/** What the approved orders have taken of the quotations `ids`, then their percent and status. */
export async function refreshQuotations(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  ids: readonly (string | null)[],
  cause?: ProcessCause,
): Promise<void> {
  const quotations = unique(ids);
  if (!quotations.length) return;
  const keys = quotations.map((id) => docKey(SUPPLIER_QUOTATION, id));
  await lockEntries(tx, keys);
  const ordered = new Map<string, number>();
  for (const taking of await quotedTakings(tx, quotations))
    if (ORDERED_STATES.includes(taking.status))
      ordered.set(
        taking.quotationItem,
        (ordered.get(taking.quotationItem) ?? 0) + taking.stockQty,
      );
  const lines = await tx.query
    .selectFrom('supplierQuotationItems')
    .select(['id', 'orderedQty'])
    .where('documentId', 'in', quotations)
    .execute<Row>();
  for (const line of lines) {
    const next = roundTo(ordered.get(String(line.id)) ?? 0, 9);
    if (numberOf(line.orderedQty) !== next)
      await tx.query
        .updateTable('supplierQuotationItems')
        .set({ orderedQty: next })
        .where('id', '=', String(line.id))
        .execute();
  }
  await engine.settle(tx, keys, cause);
}

// ------------------------------------------------------------------ the orders

/**
 * A copy of an order keeps the line's columns and none of its links: a line may name only a quotation the order was
 * made from. Anything else is cleared. Returns the lines that keep theirs.
 */
export async function dropUnlinkedQuoted(
  tx: DatabaseConnection,
  orderId: string,
): Promise<Row[]> {
  const rows = await tx.query
    .selectFrom('purchaseOrderItems')
    .selectAll()
    .where('documentId', '=', orderId)
    .execute<Row>();
  if (!rows.some((row) => text(row.supplierQuotation))) return [];
  const links = await tx.query
    .selectFrom('docLinks')
    .select(['sourceKey'])
    .where('targetKey', '=', docKey('purchaseOrder', orderId))
    .execute<Row>();
  const linked = new Set(links.map((row) => String(row.sourceKey)));
  const kept: Row[] = [];
  for (const row of rows) {
    const quotation = text(row.supplierQuotation);
    if (!quotation) continue;
    if (linked.has(docKey(SUPPLIER_QUOTATION, quotation))) kept.push(row);
    else
      await tx.query
        .updateTable('purchaseOrderItems')
        .set({ supplierQuotation: null, supplierQuotationItem: null })
        .where('id', '=', String(row.id))
        .execute();
  }
  return kept;
}

/** Order lines naming a quoted line: it exists, holds that item and is of the order's supplier. */
export async function assertQuotationLines(
  tx: DatabaseConnection,
  supplier: string | null,
  lines: readonly Row[],
): Promise<void> {
  const named = unique(lines.map((row) => text(row.supplierQuotationItem)));
  if (!lines.some((row) => text(row.supplierQuotation)) && !named.length)
    return;
  const found = new Map(
    (named.length
      ? await tx.query
          .selectFrom('supplierQuotationItems')
          .innerJoin(
            'supplierQuotations',
            'supplierQuotations.id',
            'supplierQuotationItems.documentId',
          )
          .select([
            'supplierQuotationItems.id as id',
            'supplierQuotationItems.itemCode as itemCode',
            'supplierQuotations.id as quotation',
            'supplierQuotations.number as number',
            'supplierQuotations.supplier as supplier',
          ])
          .where('supplierQuotationItems.id', 'in', named)
          .execute<Row>()
      : []
    ).map((row) => [String(row.id), row]),
  );
  for (const [index, row] of lines.entries()) {
    if (!text(row.supplierQuotation) && !text(row.supplierQuotationItem))
      continue;
    const source = found.get(text(row.supplierQuotationItem) ?? '');
    if (
      !source ||
      String(source.quotation) !== text(row.supplierQuotation) ||
      String(source.itemCode) !== text(row.itemCode) ||
      String(source.supplier) !== supplier
    )
      refuse(
        'PURCHASING_SQ_LINK',
        `Row ${index + 1}: not a line of the quotation it names.`,
        `lines.items.${index}.supplierQuotationItem`,
        { number: text(source?.number) ?? '' },
      );
  }
}

interface Step {
  readonly id: string;
  readonly transition: string;
  readonly to: string;
}

/** An order being confirmed takes only from a quotation still in force; the refusal names it. */
async function assertOrderable(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<void> {
  await lockEntries(
    tx,
    ids.map((id) => docKey(SUPPLIER_QUOTATION, id)),
  );
  const rows = await tx.query
    .selectFrom('supplierQuotations')
    .select(['number', 'status'])
    .where('id', 'in', [...ids])
    .execute<Row>();
  for (const row of rows)
    if (!ORDERABLE_QUOTATION_STATES.includes(String(row.status)))
      refuse(
        'PURCHASING_SQ_CLOSED',
        `The quotation ${String(row.number)} is no longer in use.`,
        'lines',
        { number: text(row.number) ?? '' },
      );
}

/**
 * What a step of a purchase order does to the quotations its lines name. It runs before the step of the material
 * requests, so the locks are always taken in the order quotation, request.
 */
export async function orderQuotationStep(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  step: Step,
  check = true,
): Promise<void> {
  const approving =
    step.transition === 'submit' || step.transition === 'approve';
  if (!approving && step.transition !== 'cancel') return;
  const rows = await dropUnlinkedQuoted(tx, step.id);
  const ids = unique(rows.map((row) => text(row.supplierQuotation)));
  if (!ids.length) return;
  if (approving && check) await assertOrderable(tx, ids);
  if (step.to === 'approved' || step.to === 'cancelled')
    await refreshQuotations(tx, engine, ids, {
      type: 'purchaseOrder',
      id: step.id,
      number: null,
    });
}

/** "Sửa đơn" of an approved order: the quotations of the old lines and of the new ones are read again. */
export async function orderQuotationCorrected(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  orderId: string,
  before: readonly Row[],
): Promise<void> {
  const rows = await dropUnlinkedQuoted(tx, orderId);
  await refreshQuotations(
    tx,
    engine,
    [...before, ...rows].map((row) => text(row.supplierQuotation)),
  );
}

// ------------------------------------------------- the quotations and requests

/** What a step of a request for quotation checks: it is not cancelled while quotations answer it. */
export async function rfqStep(
  tx: DatabaseConnection,
  step: Step,
): Promise<void> {
  if (step.transition !== 'cancel') return;
  await lockEntries(tx, [docKey(REQUEST_FOR_QUOTATION, step.id)]);
  const rows = await tx.query
    .selectFrom('supplierQuotations')
    .select(['number'])
    .where('requestForQuotation', '=', step.id)
    .where('status', 'in', [...RECEIVED_STATES, 'review'])
    .execute<Row>();
  if (rows.length) {
    const list = rows.map((row) => String(row.number)).join(', ');
    refuse(
      'PURCHASING_RFQ_HAS_QUOTATIONS',
      `Cannot cancel: quotations ${list} were made.`,
      'status',
      { list },
    );
  }
}

/**
 * What a step of a quotation does: confirmed against an open request, not cancelled while an order stands on it, and the
 * request told who has answered. `assertOpen` is the check a save makes of the request and the supplier.
 */
export async function quotationStep(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  step: Step,
  assertOpen: (rfqId: string, supplierId: string) => Promise<void>,
): Promise<void> {
  const header = await tx.query
    .selectFrom('supplierQuotations')
    .select(['requestForQuotation', 'supplier'])
    .where('id', '=', step.id)
    .executeTakeFirst<Row>();
  const rfqId = text(header?.requestForQuotation);
  if (step.transition === 'cancel') {
    await lockEntries(tx, [docKey(SUPPLIER_QUOTATION, step.id)]);
    const orders = (await quotedTakings(tx, [step.id])).filter(
      (taking) => !['draft', 'returned'].includes(taking.status),
    );
    if (orders.length) {
      const list = unique(orders.map((taking) => taking.number)).join(', ');
      refuse(
        'PURCHASING_SQ_HAS_ORDERS',
        `Cannot cancel: orders ${list} were made.`,
        'status',
        { list },
      );
    }
  }
  if (!rfqId) return;
  if (step.transition === 'submit' || step.transition === 'approve') {
    await lockEntries(tx, [docKey(REQUEST_FOR_QUOTATION, rfqId)]);
    await assertOpen(rfqId, String(header?.supplier));
  }
  if (step.to === 'approved' || step.to === 'cancelled')
    await refreshRfqs(tx, engine, [rfqId], {
      type: SUPPLIER_QUOTATION,
      id: step.id,
      number: null,
    });
}
