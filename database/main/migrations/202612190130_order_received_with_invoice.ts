import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * "Đã nhận" of a purchase order line holds what an approved invoice brought into the warehouse itself (`update_stock`),
 * as on ERPNext. Orders such an invoice already billed are worked out again, with the percent of the order; the order's
 * status follows at its next step. Self-contained.
 */

interface Row {
  readonly [column: string]: unknown;
}

const APPROVED = ['approved', 'active', 'completed'];
const number = (value: unknown): number => Number(value ?? 0) || 0;
const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't';
const round = (value: number, places: number): number =>
  Math.round(value * 10 ** places) / 10 ** places;

async function rewrite(knex: Knex, withInvoices: boolean): Promise<void> {
  const touched: { id: string }[] = await knex('purchase_invoice_items as i')
    .join('purchase_invoices as h', 'h.id', 'i.document_id')
    .where('h.update_stock', true)
    .whereIn('h.status', APPROVED)
    .whereNotNull('i.purchase_order_item')
    .join('purchase_order_items as o', 'o.id', 'i.purchase_order_item')
    .distinct('o.document_id as id');

  for (const { id } of touched) {
    const lines: Row[] = await knex('purchase_order_items as o')
      .leftJoin('items as item', 'item.id', 'o.item_code')
      .where('o.document_id', id)
      .select(
        'o.id as id',
        'o.qty as qty',
        'o.amount as amount',
        'o.conversion_factor as factor',
        'item.is_stock_item as stocked',
      );
    const lineIds = lines.map((line) => String(line.id));
    const brought = async (
      table: 'purchase_receipt_items' | 'purchase_invoice_items',
      head: 'purchase_receipts' | 'purchase_invoices',
    ): Promise<Row[]> => {
      const query = knex(`${table} as i`)
        .join(`${head} as h`, 'h.id', 'i.document_id')
        .whereIn('i.purchase_order_item', lineIds)
        .whereIn('h.status', APPROVED);
      if (head === 'purchase_invoices') void query.where('h.update_stock', true);
      const found: Row[] = await query.select(
        'i.purchase_order_item as line',
        'i.qty as qty',
        'i.surplus_qty as surplus',
        'i.surplus_handling as handling',
        'i.conversion_factor as factor',
      );
      return found;
    };
    const rows = [
      ...(await brought('purchase_receipt_items', 'purchase_receipts')),
      ...(withInvoices
        ? await brought('purchase_invoice_items', 'purchase_invoices')
        : []),
    ];
    const done = new Map<string, number>();
    for (const row of rows) {
      const kept =
        row.handling === 'hold' || row.handling === 'unknown'
          ? number(row.surplus)
          : 0;
      const stock = (number(row.qty) - kept) * (number(row.factor) || 1);
      done.set(String(row.line), (done.get(String(row.line)) ?? 0) + stock);
    }

    const goods: { qty: number; done: number; amount: number }[] = [];
    for (const line of lines) {
      const received = round(
        (done.get(String(line.id)) ?? 0) / (number(line.factor) || 1),
        6,
      );
      await knex('purchase_order_items')
        .where({ id: String(line.id) })
        .update({ received_qty: received });
      if (flag(line.stocked))
        goods.push({
          qty: number(line.qty),
          done: received,
          amount: number(line.amount),
        });
    }
    // Weighed by money, equal weights with no price; 100 only when every line is full (server/purchasing/progress.ts).
    let percent = 100;
    if (!goods.every((line) => line.done >= line.qty - 1e-9)) {
      const priced = goods.some((line) => line.amount > 0);
      let total = 0;
      let part = 0;
      for (const line of goods) {
        const weight = priced ? line.amount : 1;
        total += weight;
        if (line.qty > 0)
          part += weight * Math.min(Math.max(line.done / line.qty, 0), 1);
      }
      percent = total > 0 ? Math.min(round((part / total) * 100, 2), 99.99) : 0;
    }
    await knex('purchase_orders')
      .where({ id })
      .update({ progress_received: percent });
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202612190130_order_received_with_invoice',
  async up({ connection }) {
    await rewrite(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await rewrite(await connection.client<Knex>(), false);
  },
});

export default migration;
