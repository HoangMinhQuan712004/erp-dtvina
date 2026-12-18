import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { ProcessEngine } from '../process/engine.js';
import { invoiceRowsOf } from './capture.js';
import { lockEntries } from '../process/progress.js';
import { countedQty, writeReceived } from './receipt.js';
import { weightedPercent } from './progress.js';
import {
  countedAfterReturns,
  returnedOf,
  returnedOfReceiptLines,
} from './returns.js';
import type { Row } from './shared.js';
import { refreshRequestsOfOrders } from './request-links.js';

/**
 * "Đã lập hoá đơn" on the lines of orders and receipts, and "Đã về" on the invoice. Always read again from the approved
 * documents, so approving and cancelling are the same work.
 */

const idsOf = (rows: readonly Row[], name: string): string[] => [
  ...new Set(rows.flatMap((row) => text(row[name]) ?? [])),
];

const stockQtyOf = (row: Row, qty: unknown): number =>
  numberOf(qty) * (numberOf(row.conversionFactor) || 1);

async function writeOrders(
  tx: DatabaseConnection,
  orderIds: readonly string[],
): Promise<void> {
  if (!orderIds.length) return;
  const lines = await tx.query
    .selectFrom('purchaseOrderItems')
    .selectAll()
    .where('documentId', 'in', [...orderIds])
    .execute<Row>();
  const billed = await invoiceRowsOf(tx, 'purchaseOrder', orderIds, null);
  for (const line of lines) {
    const factor = numberOf(line.conversionFactor) || 1;
    const invoiced = billed
      .filter((row) => String(row.purchaseOrderItem) === String(line.id))
      .reduce((sum, row) => sum + stockQtyOf(row, row.qty) / factor, 0);
    await tx.query
      .updateTable('purchaseOrderItems')
      .set({ invoicedQty: roundTo(invoiced, 6) })
      .where('id', '=', String(line.id))
      .execute();
  }
}

async function writeReceipts(
  tx: DatabaseConnection,
  receiptIds: readonly string[],
): Promise<void> {
  if (!receiptIds.length) return;
  const lines = await tx.query
    .selectFrom('purchaseReceiptItems')
    .selectAll()
    .where('documentId', 'in', [...receiptIds])
    .execute<Row>();
  const billed = await invoiceRowsOf(tx, 'purchaseReceipt', receiptIds, null);
  const returned = await returnedOfReceiptLines(
    tx,
    lines.map((line) => String(line.id)),
    null,
  );
  const progress = new Map<
    string,
    { qty: number; done: number; amount: number }[]
  >();
  for (const line of lines) {
    const factor = numberOf(line.conversionFactor) || 1;
    const own = billed.filter(
      (row) => String(row.purchaseReceiptItem) === String(line.id),
    );
    const invoiced = roundTo(
      own.reduce(
        (sum, row) => sum + stockQtyOf(row, row.matchedQty) / factor,
        0,
      ),
      6,
    );
    await tx.query
      .updateTable('purchaseReceiptItems')
      .set({
        invoicedQty: invoiced,
        purchaseInvoice: own.length
          ? String(own[own.length - 1].documentId)
          : null,
      })
      .where('id', '=', String(line.id))
      .execute();
    const key = String(line.documentId);
    // What was returned is no longer to be billed.
    const counted = countedQty(line);
    const left =
      countedAfterReturns(
        counted * factor,
        returnedOf(returned, String(line.id)),
      ) / factor;
    progress.set(key, [
      ...(progress.get(key) ?? []),
      {
        qty: left,
        done: invoiced,
        amount: counted ? (numberOf(line.baseNetAmount) * left) / counted : 0,
      },
    ]);
  }
  for (const id of receiptIds)
    await tx.query
      .updateTable('purchaseReceipts')
      .set({
        progressInvoiced: billed.some(
          (row) => String(row.purchaseReceipt) === id,
        )
          ? weightedPercent(progress.get(id) ?? [])
          : 0,
      })
      .where('id', '=', id)
      .execute();
}

/** How much of the goods an invoice bills has arrived; empty for an invoice of no goods. */
export async function writeInvoiceReceived(
  tx: DatabaseConnection,
  invoiceId: string,
): Promise<void> {
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', invoiceId)
    .execute<Row>();
  const goods = rows.filter(
    (row) =>
      text(row.warehouse) ||
      text(row.purchaseReceiptItem) ||
      numberOf(row.missingQty) > 0,
  );
  const head = await tx.query
    .selectFrom('purchaseInvoices')
    .select(['isReturn'])
    .where('id', '=', invoiceId)
    .executeTakeFirst<Row>();
  await tx.query
    .updateTable('purchaseInvoices')
    .set({
      progressReceived:
        goods.length && !flag(head?.isReturn)
          ? weightedPercent(
              goods.map((row) => ({
                qty: numberOf(row.qty),
                // What still waits, or was billed and will never come until corrected, has not arrived.
                done:
                  numberOf(row.qty) -
                  (text(row.missingHandling) === 'await'
                    ? numberOf(row.awaitingQty)
                    : numberOf(row.missingQty)),
                amount: numberOf(row.baseNetAmount),
              })),
            )
          : null,
    })
    .where('id', '=', invoiceId)
    .execute();
}

/** After an invoice was approved or cancelled. */
export async function writeInvoiced(
  tx: DatabaseConnection,
  invoiceId: string,
  engine: ProcessEngine | null,
): Promise<void> {
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .selectAll()
    .where('documentId', '=', invoiceId)
    .execute<Row>();
  const orderIds = idsOf(rows, 'purchaseOrder');
  const receiptIds = idsOf(rows, 'purchaseReceipt');
  // A receipt of the same order being approved or cancelled waits: what was received is read again under this lock.
  await lockEntries(
    tx,
    orderIds.map((id) => docKey('purchaseOrder', id)),
  );
  await writeOrders(tx, orderIds);
  // An invoice that brings its goods in counts as received on the order, and on the requests behind it.
  await writeReceived(tx, orderIds);
  await writeReceipts(tx, receiptIds);
  await writeInvoiceReceived(tx, invoiceId);
  if (engine && orderIds.length)
    await engine.settle(
      tx,
      orderIds.map((id) => docKey('purchaseOrder', id)),
    );
  if (engine) await refreshRequestsOfOrders(tx, engine, orderIds);
}
