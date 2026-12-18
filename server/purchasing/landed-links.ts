import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import { lockEntries } from '../process/progress.js';
import type { ReceivingType } from './landed-types.js';
import { refuse, type Row } from './shared.js';

/** Which confirmed buying cost vouchers stand on a receipt or an invoice. */

export async function vouchersOfSource(
  tx: DatabaseConnection,
  receiptType: ReceivingType,
  receiptId: string,
): Promise<string[]> {
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex('landed_cost_receipts as r')
    .join('landed_cost_vouchers as v', 'v.id', 'r.document_id')
    .where('r.receipt_id', receiptId)
    .where('r.receipt_type', receiptType)
    .where('v.status', 'approved')
    .select('v.number as number');
  return [...new Set(rows.flatMap((row) => text(row.number) ?? []))].sort();
}

/** The confirmed vouchers that took a charge from a line of the invoice. */
export async function vouchersClaiming(
  tx: DatabaseConnection,
  invoiceId: string,
): Promise<string[]> {
  const knex = await tx.client<Knex>();
  const rows: Row[] = await knex('landed_cost_charges as c')
    .join('landed_cost_vouchers as v', 'v.id', 'c.document_id')
    .where('c.purchase_invoice', invoiceId)
    .where('v.status', 'approved')
    .select('v.number as number');
  return [...new Set(rows.flatMap((row) => text(row.number) ?? []))].sort();
}

/** A receipt that carries a shared cost is not cancelled (dot-4 2.6). */
export async function refuseReceiptCancel(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const head = await tx.query
    .selectFrom('purchaseReceipts')
    .select(['isReturn'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (flag(head?.isReturn)) return;
  const list = (await vouchersOfSource(tx, 'purchaseReceipt', id)).join(', ');
  if (list)
    refuse(
      'PURCHASING_PR_HAS_LANDED_COST',
      `A buying cost was shared into it: ${list}.`,
      undefined,
      { list },
    );
}

/** Nor is an invoice whose goods carry a shared cost, or whose cost line was shared. Refusing rolls the cancel back. */
export async function refuseInvoiceCancel(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  // A confirmation reading this invoice holds the same lock.
  await lockEntries(tx, [docKey('purchaseInvoice', id)]);
  const list = [
    ...new Set([
      ...(await vouchersOfSource(tx, 'purchaseInvoice', id)),
      ...(await vouchersClaiming(tx, id)),
    ]),
  ]
    .sort()
    .join(', ');
  if (list)
    refuse(
      'PURCHASING_PI_COST_ALLOCATED',
      `Its cost was already shared: ${list}.`,
      undefined,
      { list },
    );
}
