import type { DatabaseConnection } from '@nocobase/db';

import { flag, text } from '../accounting/records.js';
import { docKey } from '../documents/registry.js';
import type { ProcessEngine } from '../process/engine.js';
import type { Row } from './shared.js';

/** A return changes what its orders have received, and it has no source link that would settle them. */
export async function settleReturnedOrders(
  tx: DatabaseConnection,
  engine: ProcessEngine,
  items: 'purchaseReceiptItems' | 'purchaseInvoiceItems',
  documentId: string,
): Promise<void> {
  const head = await tx.query
    .selectFrom(
      items === 'purchaseReceiptItems'
        ? 'purchaseReceipts'
        : 'purchaseInvoices',
    )
    .select(['isReturn'])
    .where('id', '=', documentId)
    .executeTakeFirst<Row>();
  if (!flag(head?.isReturn)) return;
  const rows = await tx.query
    .selectFrom(items)
    .select(['purchaseOrder'])
    .where('documentId', '=', documentId)
    .execute<Row>();
  const orders = [
    ...new Set(rows.flatMap((row) => text(row.purchaseOrder) ?? [])),
  ];
  if (orders.length)
    await engine.settle(
      tx,
      orders.map((id) => docKey('purchaseOrder', id)),
    );
}
