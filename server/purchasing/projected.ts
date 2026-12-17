import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { ORDERED_STATES, PENDING_STATES } from './request-links.js';
import type { Row } from './shared.js';

/**
 * Tồn dự kiến (dot-3, mục 2.2 and 9.3), in stock units, for every (item, warehouse) of the items that have a reorder
 * level: what is on hand, ordered and not arrived, asked for and not ordered, on its way between warehouses, and billed
 * but not arrived without an order. One statement, whatever the number of items.
 */
export async function projectedQuantities(
  tx: DatabaseConnection,
): Promise<Map<string, number>> {
  const knex = await tx.client<Knex>();
  const wanted = () => knex('item_reorders').select('document_id');
  // A closed order keeps what it ordered against its request, but nothing more is coming for it.
  const ordered = ORDERED_STATES.filter((state) => state !== 'closed');
  const approved = ['approved', 'active', 'completed'];
  const atLeastZero = (sql: string) =>
    `case when ${sql} > 0 then ${sql} else 0 end`;

  const onHand = knex('stock_bins')
    .whereIn('item_code', wanted())
    .select('item_code as item', 'warehouse', 'actual_qty as qty');

  const onOrder = knex('purchase_order_items as i')
    .join('purchase_orders as o', 'o.id', 'i.document_id')
    .whereIn('o.status', ordered)
    .whereIn('i.item_code', wanted())
    .select('i.item_code as item', 'i.warehouse as warehouse')
    .select(
      knex.raw(
        `${atLeastZero('(i.qty - coalesce(i.received_qty, 0)) * coalesce(i.conversion_factor, 1)')} as qty`,
      ),
    );

  const awaited = knex('purchase_invoice_items as i')
    .join('purchase_invoices as inv', 'inv.id', 'i.document_id')
    .where('i.awaiting_qty', '>', 0)
    .whereNull('i.purchase_order_item')
    .whereIn('inv.status', approved)
    .whereIn('i.item_code', wanted())
    .select('i.item_code as item')
    .select(knex.raw('coalesce(i.warehouse, inv.set_warehouse) as warehouse'))
    .select(
      knex.raw('i.awaiting_qty * coalesce(i.conversion_factor, 1) as qty'),
    );

  const requested = knex('material_request_items as i')
    .join('material_requests as r', 'r.id', 'i.document_id')
    .whereIn('i.item_code', wanted())
    .where((open) => {
      open
        .whereIn('r.status', [
          'approved',
          'active',
          'paused',
          'completed',
          'review',
        ])
        // A request the night made that could not be sent on still counts, or the next night asks again.
        .orWhere((own) => {
          own.whereIn('r.status', PENDING_STATES).where('r.auto_reorder', true);
        });
    })
    .select('i.item_code as item', 'i.warehouse as warehouse')
    .select(
      knex.raw(
        `(case when r.purpose = 'issue' then -1 else 1 end) * ${atLeastZero('(i.stock_qty - coalesce(i.ordered_qty, 0))')} as qty`,
      ),
    );

  const inTransit = knex('stock_entry_items as i')
    .join('stock_entries as e', 'e.id', 'i.document_id')
    .where('e.status', 'approved')
    .where('e.add_to_transit', true)
    .whereIn('e.transit_status', ['inTransit', 'partlyReceived'])
    .whereIn('i.item_code', wanted())
    .select('i.item_code as item', 'e.to_warehouse as warehouse')
    .select(
      knex.raw(
        `${atLeastZero('(i.qty - coalesce(i.transferred_qty, 0)) * coalesce(i.conversion_factor, 1)')} as qty`,
      ),
    );

  const rows: Row[] = await knex
    .from(onHand.unionAll([onOrder, awaited, requested, inTransit]).as('parts'))
    .whereNotNull('warehouse')
    .groupBy('item', 'warehouse')
    .select('item', 'warehouse')
    .sum({ qty: 'qty' });
  return new Map(
    rows.map((row) => [
      `${String(row.item)}|${String(row.warehouse)}`,
      roundTo(numberOf(row.qty), 9),
    ]),
  );
}
