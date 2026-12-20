import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from '../accounting/company.js';
import type { InvoiceLines } from '../accounting/invoice-store.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import { APPROVED, receiptParts, rowMode } from './capture.js';
import { readItems, type Row } from './shared.js';

/**
 * An invoice that names only a line of the order, for goods the order's receipts already brought.
 *
 * ERPNext lets the invoice be made from the purchase order whatever was received: the row carries `po_detail` and no
 * `pr_detail`, and the receipts' billed amount is worked out from it afterwards. `update_billed_amount_based_on_po`
 * (`stock/doctype/purchase_receipt/services/billing_status.py`) spreads what such invoices bill over the receipts of the
 * order line, first receipt first (FIFO), by quantity and amount, so each receipt reads as billed for exactly its part, and
 * the goods count as received on the order row (`received_qty`): nothing is waited for, nothing is received twice. With
 * `Stock Received But Not Billed` the receipt's credit is what the invoice clears.
 *
 * Here the same is done when the draft is saved: such a row is split into rows that name the receipt lines, first receipt
 * first, each for what that line still has to bill, and what is left (goods not received yet) stays a row of the order alone,
 * waiting for its goods. The rows then follow the rules of an invoice of a receipt: no second debt, no goods on their way for
 * what came, no entry on 151, and the receipt reads as invoiced for its part. Saving again changes nothing: a row already
 * naming a receipt line is left as it is.
 */
export async function spreadOverReceipts(
  tx: DatabaseConnection,
  header: Row,
  lines: InvoiceLines,
  except: string | null,
  stockOn: boolean,
): Promise<void> {
  if (!stockOn) return;
  if (
    flag(header.updateStock) ||
    flag(header.isReturn) ||
    flag(header.isOpening) ||
    flag(header.isSupplierAdjustment)
  )
    return;
  const rows = lines.items;
  const named = rows.filter(
    (row) => text(row.purchaseOrderItem) && !text(row.purchaseReceiptItem),
  );
  if (!named.length) return;
  const items = await readItems(
    tx,
    rows.map((row) => text(row.itemCode) ?? ''),
  );
  const orderLineIds = [
    ...new Set(named.flatMap((row) => text(row.purchaseOrderItem) ?? [])),
  ];
  const found = await tx.query
    .selectFrom('purchaseReceiptItems')
    .innerJoin(
      'purchaseReceipts',
      'purchaseReceipts.id',
      'purchaseReceiptItems.documentId',
    )
    .select([
      'purchaseReceiptItems.id as id',
      'purchaseReceiptItems.purchaseOrderItem as orderLine',
      'purchaseReceiptItems.documentId as receipt',
      'purchaseReceipts.status as status',
    ])
    .where('purchaseReceiptItems.purchaseOrderItem', 'in', orderLineIds)
    .orderBy('purchaseReceipts.postingDate', 'asc')
    .orderBy('purchaseReceipts.createdAt', 'asc')
    .orderBy('purchaseReceiptItems.sort', 'asc')
    .execute<Row>();
  const usable = found.filter((row) => APPROVED.includes(String(row.status)));
  if (!usable.length) return;
  const company = await readCompany(tx);
  const parts = await receiptParts(
    tx,
    usable.map((row) => String(row.id)),
    text(header.currency) ?? company.defaultCurrency,
    except,
  );
  // What rows of this draft already take of each receipt line, in stock units.
  const used = new Map<string, number>();
  for (const row of rows) {
    const id = text(row.purchaseReceiptItem);
    if (id)
      used.set(
        id,
        (used.get(id) ?? 0) +
          numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      );
  }
  const out: Row[] = [];
  let changed = false;
  for (const row of rows) {
    const line = text(row.purchaseOrderItem);
    const mode = rowMode(
      row,
      header,
      items.get(text(row.itemCode) ?? ''),
      stockOn,
    );
    if (!line || text(row.purchaseReceiptItem) || mode !== 'awaiting') {
      out.push(row);
      continue;
    }
    const factor = numberOf(row.conversionFactor) || 1;
    let left = numberOf(row.qty);
    const pieces: Row[] = [];
    for (const one of usable.filter(
      (part) => String(part.orderLine) === line,
    )) {
      if (left <= 1e-9) break;
      const part = parts.get(String(one.id));
      if (!part) continue;
      const free = part.remainingStock - (used.get(String(one.id)) ?? 0);
      if (free <= 1e-9) continue;
      const stock = Math.min(left * factor, free);
      const qty = roundTo(stock / factor, 9);
      used.set(String(one.id), (used.get(String(one.id)) ?? 0) + stock);
      left = roundTo(left - qty, 9);
      pieces.push({
        ...row,
        id: pieces.length ? undefined : row.id,
        qty,
        purchaseReceipt: String(one.receipt),
        purchaseReceiptItem: String(one.id),
      });
    }
    if (!pieces.length) {
      out.push(row);
      continue;
    }
    changed = true;
    out.push(...pieces);
    if (left > 1e-9) out.push({ ...row, id: undefined, qty: left });
  }
  if (!changed) return;
  // The row that kept the id is the first piece; the rest are new rows.
  lines.items.splice(0, lines.items.length, ...out);
}
