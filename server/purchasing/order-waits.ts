import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import type { Row } from './shared.js';

/**
 * What of an order line is still to come, for an invoice that bills it before the goods are received.
 *
 * ERPNext keeps what was received on the order's own row (`received_qty` of the purchase order item, written by the
 * receipts and the invoices that take stock) and an invoice made from the order has nothing of its own to wait for: a row of
 * the order received in full leaves no goods on their way. Here a row's `awaitingQty` is what its invoice still expects, so
 * it is never more than the order line has left: the order's quantity, less what it received, less what other approved
 * invoices already wait for on the same line. Quantities are in the order line's unit.
 */
const APPROVED = ['approved', 'active', 'completed'];

/** What other approved invoices wait for on each order line, in the order line's unit. */
export async function awaitedByOthers(
  tx: DatabaseConnection,
  orderLines: readonly Row[],
  exceptInvoice: string | null,
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const ids = orderLines.map((line) => String(line.id));
  if (!ids.length) return out;
  const rows = await tx.query
    .selectFrom('purchaseInvoiceItems')
    .innerJoin(
      'purchaseInvoices',
      'purchaseInvoices.id',
      'purchaseInvoiceItems.documentId',
    )
    .select([
      'purchaseInvoiceItems.purchaseOrderItem as line',
      'purchaseInvoiceItems.documentId as invoice',
      'purchaseInvoiceItems.awaitingQty as awaitingQty',
      'purchaseInvoiceItems.conversionFactor as conversionFactor',
    ])
    .where('purchaseInvoiceItems.purchaseOrderItem', 'in', ids)
    .where('purchaseInvoiceItems.awaitingQty', '>', 0)
    .where('purchaseInvoices.status', 'in', APPROVED)
    .execute<Row>();
  const factors = new Map(
    orderLines.map((line) => [
      String(line.id),
      numberOf(line.conversionFactor) || 1,
    ]),
  );
  for (const row of rows) {
    if (exceptInvoice && String(row.invoice) === exceptInvoice) continue;
    const key = String(row.line);
    out.set(
      key,
      (out.get(key) ?? 0) +
        (numberOf(row.awaitingQty) * (numberOf(row.conversionFactor) || 1)) /
          (factors.get(key) ?? 1),
    );
  }
  return out;
}

/**
 * How much of its quantity the invoice row waits for (in the row's own unit): all of it. What the order line already
 * received never reaches here as an order-only row: `spreadOverReceipts` (`order-receipts.ts`) joins it to the receipts
 * first, so what is left is goods still to come, over-billing within the allowance included. `used` only records what
 * the invoice's rows took of each order line.
 */
export function waitableQty(
  row: Row,
  line: Row | undefined,
  _others: ReadonlyMap<string, number>,
  used: Map<string, number>,
): number {
  const qty = numberOf(row.qty);
  if (line) {
    const key = String(line.id);
    const orderFactor = numberOf(line.conversionFactor) || 1;
    const factor = numberOf(row.conversionFactor) || 1;
    used.set(key, (used.get(key) ?? 0) + (qty * factor) / orderFactor);
  }
  return qty;
}

/**
 * What an approved row may still show as on its way: the order line was received from elsewhere since (a receipt made
 * straight from the order), so what its invoice waits for never exceeds what the line has left.
 */
export function stillWaitable(
  row: Row,
  line: Row | undefined,
  others: ReadonlyMap<string, number>,
): number {
  const stored = numberOf(row.awaitingQty);
  if (!line) return stored;
  const key = String(line.id);
  // Nothing arrived yet: an invoice billed over the order still waits for all of it.
  if (numberOf(line.receivedQty) + (others.get(key) ?? 0) <= 0) return stored;
  const orderFactor = numberOf(line.conversionFactor) || 1;
  const factor = numberOf(row.conversionFactor) || 1;
  const left = Math.max(
    numberOf(line.qty) - numberOf(line.receivedQty) - (others.get(key) ?? 0),
    0,
  );
  return Math.min(stored, roundTo((left * orderFactor) / factor, 9));
}
