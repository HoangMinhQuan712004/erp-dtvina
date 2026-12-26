import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentCaller, DocumentService } from '../documents/service.js';

/**
 * The newest purchase orders that ask for services only, among those the caller may view: the list says "Không cần nhận"
 * for them, where the stored "received" percent cannot tell them from an order whose goods all came (#277).
 */
export async function serviceOrders(
  database: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
): Promise<string[]> {
  const knex = await database.client<Knex>();
  const rows: { id: string }[] = await knex('purchase_orders as o')
    .whereExists(
      knex('purchase_order_items as l').whereRaw('l.document_id = o.id'),
    )
    .whereNotExists(
      knex('purchase_order_items as l')
        .join('items as i', 'i.id', 'l.item_code')
        .whereRaw('l.document_id = o.id')
        .where('i.is_stock_item', true),
    )
    .orderBy('o.number', 'desc')
    .limit(500)
    .select('o.id');
  if (!rows.length) return [];
  const seen = await documents
    .getMany(
      caller,
      'purchaseOrder',
      rows.map((row) => String(row.id)),
    )
    .catch(() => []);
  return seen.map((record) => String(record.id));
}
