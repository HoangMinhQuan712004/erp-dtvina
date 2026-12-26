import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { ProcessEngine } from '../process/engine.js';
import { lockEntries } from '../process/progress.js';
import { weightedPercent } from '../purchasing/progress.js';
import { DELIVERY_NOTE, SALES_ORDER } from './documents.js';
import { writeDelivered } from './delivery.js';
import type { Row } from './shared.js';

/**
 * "Đã lập hoá đơn" on the lines of orders and delivery notes, and "Đã giao" of an order that an invoice taking the goods out added to
 * (docs/design/ban-hang-fields/dot-3-hoa-don.md 2). Always read again from the approved invoices, so approving and cancelling are the
 * same work, as for the purchase invoice (`purchasing/invoiced.ts`).
 *
 * A line is counted once on an order: an invoice made from a delivery note carries the `soDetail` of the note's line as well as its
 * `dnDetail`, so the order counts the invoice row by its `soDetail` alone and the note counts it by its `dnDetail` alone.
 */

/** The states of an invoice that count: what an approved invoice says, not a draft, not a cancelled one. */
export const INVOICE_COUNTED = ['approved', 'active', 'completed'];

type LinkColumn = 'soDetail' | 'dnDetail' | 'salesOrder' | 'deliveryNote';

/** The quantity of a row in stock units (the order's and the note's lines are read in their own units against this). */
export const stockQtyOf = (row: Row, qty: unknown = row.qty): number =>
  numberOf(qty) * (numberOf(row.conversionFactor) || 1);

const idsOf = (rows: readonly Row[], name: string): string[] => [
  ...new Set(rows.flatMap((row) => text(row[name]) ?? [])),
];

/** The heads of the invoices (by id) whose rows are given, with the columns the counting reads. */
async function headsOf(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<Map<string, Row>> {
  const ids = idsOf(rows, 'documentId');
  if (!ids.length) return new Map();
  const heads = await tx.query
    .selectFrom('salesInvoices')
    .select(['id', 'status', 'isReturn', 'updateOrderInvoiced', 'updateStock'])
    .where('id', 'in', ids)
    .execute<Row>();
  return new Map(heads.map((head) => [String(head.id), head]));
}

/**
 * Rows of approved sales invoices (returns among them) that name `column` in `ids`, not those of `except`. A return invoice that does not
 * take its quantity off the order (`updateOrderInvoiced` off) is left out when `forOrder` is set.
 */
export async function invoiceRowsOf(
  tx: DatabaseConnection,
  column: LinkColumn,
  ids: readonly string[],
  except: string | null,
  forOrder = false,
): Promise<Row[]> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return [];
  const rows = await tx.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where(column, 'in', unique)
    .execute<Row>();
  const heads = await headsOf(tx, rows);
  return rows.filter((row) => {
    const head = heads.get(String(row.documentId));
    if (!head || !INVOICE_COUNTED.includes(String(head.status))) return false;
    if (except && String(row.documentId) === except) return false;
    if (forOrder && flag(head.isReturn) && !flag(head.updateOrderInvoiced))
      return false;
    return true;
  });
}

/**
 * Rows of invoices still being made (not counted yet, not cancelled) that name `column` in `ids`: what the list of lines left to bill
 * subtracts so two people do not bill the same goods (`đang lập`, dot-3 2).
 */
export async function draftRowsOf(
  tx: DatabaseConnection,
  column: LinkColumn,
  ids: readonly string[],
  except: string | null,
): Promise<Row[]> {
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return [];
  const rows = await tx.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where(column, 'in', unique)
    .execute<Row>();
  const heads = await headsOf(tx, rows);
  return rows.filter((row) => {
    const head = heads.get(String(row.documentId));
    if (!head || flag(head.isReturn)) return false;
    if (except && String(row.documentId) === except) return false;
    const status = String(head.status);
    return status !== 'cancelled' && !INVOICE_COUNTED.includes(status);
  });
}

const sumIn = (rows: readonly Row[], unitFactor: number): number =>
  rows.reduce((sum, row) => sum + stockQtyOf(row) / unitFactor, 0);

async function writeOrders(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<void> {
  if (!orderIds.length) return;
  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select(['id', 'invoicedQty', 'conversionFactor'])
    .where('documentId', 'in', [...orderIds])
    .execute<Row>();
  const billed = await invoiceRowsOf(tx, 'salesOrder', orderIds, null, true);
  for (const line of lines) {
    const factor = numberOf(line.conversionFactor) || 1;
    const own = billed.filter(
      (row) => String(row.soDetail) === String(line.id),
    );
    const next = roundTo(sumIn(own, factor), 9);
    if (Math.abs(next - numberOf(line.invoicedQty)) < 1e-9) continue;
    await tx.query
      .updateTable('salesOrderItems')
      .set({ invoicedQty: next })
      .where('id', '=', String(line.id))
      .execute();
  }
}

export async function writeNotesInvoiced(
  tx: DatabaseConnection,
  noteIds: readonly string[],
): Promise<void> {
  if (!noteIds.length) return;
  const lines = await tx.query
    .selectFrom('deliveryNoteItems')
    .select([
      'id',
      'documentId',
      'qty',
      'conversionFactor',
      'invoicedQty',
      'returnedQty',
      'baseNetAmount',
    ])
    .where('documentId', 'in', [...noteIds])
    .execute<Row>();
  const billed = await invoiceRowsOf(tx, 'deliveryNote', noteIds, null);
  const progress = new Map<
    string,
    { qty: number; done: number; amount: number }[]
  >();
  for (const line of lines) {
    const factor = numberOf(line.conversionFactor) || 1;
    const own = billed.filter(
      (row) => String(row.dnDetail) === String(line.id),
    );
    const invoiced = roundTo(sumIn(own, factor), 9);
    if (Math.abs(invoiced - numberOf(line.invoicedQty)) >= 1e-9)
      await tx.query
        .updateTable('deliveryNoteItems')
        .set({ invoicedQty: invoiced })
        .where('id', '=', String(line.id))
        .execute();
    const qty = numberOf(line.qty);
    // What came back is no longer to be billed (delivery_note.py `update_billing_status`).
    const left = Math.max(qty - numberOf(line.returnedQty), 0);
    const key = String(line.documentId);
    progress.set(key, [
      ...(progress.get(key) ?? []),
      {
        qty: left,
        done: invoiced,
        amount: qty ? (numberOf(line.baseNetAmount) * left) / qty : 0,
      },
    ]);
  }
  for (const id of noteIds)
    await tx.query
      .updateTable('deliveryNotes')
      .set({ progressInvoiced: weightedPercent(progress.get(id) ?? []) })
      .where('id', '=', id)
      .execute();
}

/**
 * What an order has delivered when invoices take goods out too (status_updater.py: a sales invoice that `update_stock` counts as
 * delivered): what the approved notes say (`writeDelivered`), and on top of it what approved invoices that took the goods out say.
 * Every writer of an order's delivered quantity calls this one, so the two sources never overwrite each other.
 */
export async function writeDeliveredWithInvoices(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<void> {
  const ids = [...new Set(orderIds)];
  if (!ids.length) return;
  await writeDelivered(tx, ids);
  const lines = await tx.query
    .selectFrom('salesOrderItems')
    .select(['id', 'deliveredQty', 'conversionFactor'])
    .where('documentId', 'in', ids)
    .execute<Row>();
  const taken = await invoiceRowsOf(tx, 'salesOrder', ids, null, true);
  if (!taken.length) return;
  const heads = await headsOf(tx, taken);
  const stocked = taken.filter((row) =>
    flag(heads.get(String(row.documentId))?.updateStock),
  );
  for (const line of lines) {
    const factor = numberOf(line.conversionFactor) || 1;
    const own = stocked.filter(
      (row) => String(row.soDetail) === String(line.id),
    );
    if (!own.length) continue;
    const extra = own.reduce(
      (sum, row) => sum + stockQtyOf(row, row.deliveredQty ?? row.qty) / factor,
      0,
    );
    await tx.query
      .updateTable('salesOrderItems')
      .set({ deliveredQty: roundTo(numberOf(line.deliveredQty) + extra, 9) })
      .where('id', '=', String(line.id))
      .execute();
  }
}

/** After an invoice was approved or cancelled: its orders and notes are read again, and the orders' progress settles. */
export async function writeSalesInvoiced(
  tx: DatabaseConnection,
  invoiceId: string,
  engine: ProcessEngine | null,
  cause?: { readonly number?: string | null },
): Promise<void> {
  const rows = await tx.query
    .selectFrom('salesInvoiceItems')
    .select(['salesOrder', 'deliveryNote'])
    .where('documentId', '=', invoiceId)
    .execute<Row>();
  const orderIds = idsOf(rows, 'salesOrder');
  const noteIds = idsOf(rows, 'deliveryNote');
  if (!orderIds.length && !noteIds.length) return;
  // A note or an order being approved or cancelled at the same time waits: what is billed is read again under these locks.
  await lockEntries(tx, [
    ...orderIds.map((id) => docKey(SALES_ORDER, id)),
    ...noteIds.map((id) => docKey(DELIVERY_NOTE, id)),
  ]);
  await writeOrders(tx, orderIds);
  await writeNotesInvoiced(tx, noteIds);
  await writeDeliveredWithInvoices(tx, orderIds);
  if (engine && orderIds.length)
    await engine.settle(
      tx,
      orderIds.map((id) => docKey(SALES_ORDER, id)),
      { type: 'salesInvoice', id: invoiceId, number: cause?.number ?? null },
    );
}

/** What is left of one line to bill, in the unit of that line. */
export interface BillableLine {
  /** The id of the order or note line. */
  readonly line: string;
  readonly itemCode: string;
  /** What the line asks for, net of what came back. */
  readonly qty: number;
  readonly invoiced: number;
  /** Quantity in invoices being made, not counted yet. */
  readonly drafting: number;
  /** `qty - invoiced - drafting`, never below zero: what "Tạo ▾" puts on the new invoice. */
  readonly remaining: number;
}

/**
 * The lines of a sales order or a delivery note with what is left to bill (dot-3 2):
 * - order: `qtyNet = min(qty, max(qty - returnedQty, deliveredQty))` (sales_order.py `get_qty_net_of_returns`:1242-1251) less what is
 *   invoiced and what drafts already take;
 * - note: `qty - invoicedQty - returnedQty` (delivery_note.py `make_sales_invoice`:1193).
 * `except` leaves out the invoice being edited, whose own rows are not "already taken".
 */
export async function billableLines(
  tx: DatabaseConnection,
  source: { readonly kind: 'salesOrder' | 'deliveryNote'; readonly id: string },
  except: string | null = null,
): Promise<BillableLine[]> {
  const lines = await tx.query
    .selectFrom(
      source.kind === 'salesOrder' ? 'salesOrderItems' : 'deliveryNoteItems',
    )
    .selectAll()
    .where('documentId', '=', source.id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  return billableOf(tx, source.kind, lines, except);
}

/**
 * `billableLines` of rows already read, from one document or from many: the invoices that name any of them are read
 * once (the list of what is left to bill asks for every note and order of a customer at once).
 */
export async function billableOf(
  tx: DatabaseConnection,
  kind: 'salesOrder' | 'deliveryNote',
  lines: readonly Row[],
  except: string | null = null,
): Promise<BillableLine[]> {
  const order = kind === 'salesOrder';
  const column: LinkColumn = order ? 'soDetail' : 'dnDetail';
  const ids = lines.map((line) => String(line.id));
  const billed = await invoiceRowsOf(tx, column, ids, except, order);
  const drafts = await draftRowsOf(tx, column, ids, except);
  return lines.map((line) => {
    const factor = numberOf(line.conversionFactor) || 1;
    const qty = numberOf(line.qty);
    const net = order
      ? Math.min(
          qty,
          Math.max(
            qty - numberOf(line.returnedQty),
            numberOf(line.deliveredQty),
          ),
        )
      : Math.max(qty - numberOf(line.returnedQty), 0);
    const mine = (rows: readonly Row[]) =>
      sumIn(
        rows.filter((row) => String(row[column]) === String(line.id)),
        factor,
      );
    const invoiced = roundTo(mine(billed), 9);
    const drafting = roundTo(mine(drafts), 9);
    return {
      line: String(line.id),
      itemCode: String(line.itemCode),
      qty: roundTo(net, 9),
      invoiced,
      drafting,
      remaining: roundTo(Math.max(net - invoiced - drafting, 0), 9),
    };
  });
}

/**
 * `billableLines` for many delivery notes in two statements: what each line can be billed and what is billed (the work
 * list measures a whole page at once, .agents/rules/assignment.md).
 */
export async function billedOfNoteLines(
  tx: DatabaseConnection,
  noteIds: readonly string[],
): Promise<
  {
    line: string;
    documentId: string;
    qty: number;
    invoiced: number;
    row: Row;
  }[]
> {
  if (!noteIds.length) return [];
  const lines = await tx.query
    .selectFrom('deliveryNoteItems')
    .selectAll()
    .where('documentId', 'in', [...noteIds])
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const billed = await invoiceRowsOf(
    tx,
    'dnDetail',
    lines.map((line) => String(line.id)),
    null,
  );
  return lines.map((line) => {
    const factor = numberOf(line.conversionFactor) || 1;
    return {
      line: String(line.id),
      documentId: String(line.documentId),
      qty: roundTo(
        Math.max(numberOf(line.qty) - numberOf(line.returnedQty), 0),
        9,
      ),
      invoiced: roundTo(
        sumIn(
          billed.filter((row) => String(row.dnDetail) === String(line.id)),
          factor,
        ),
        9,
      ),
      row: line,
    };
  });
}
