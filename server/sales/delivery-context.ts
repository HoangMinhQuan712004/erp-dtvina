import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf } from '../accounting/posting-math.js';
import { entryContext, type ContextView } from '../stock/voucher-figures.js';

/** One row of a delivery note draft as the screen asks about it. `qty` is in the stock unit. */
export interface DeliveryContextLine {
  readonly itemCode: string;
  readonly warehouse?: string | null;
  readonly qty?: number | null;
  /** The sales order line the row delivers. */
  readonly soDetail?: string | null;
  /** The lot the row names, for its expiry. */
  readonly batchNo?: string | null;
}

export interface DeliveryContextView extends ContextView {
  /** What the order line still owes, in the unit of the order line (null for a row with no order line). */
  readonly remaining: number | null;
  /** The unit of the order line, for the same figure. */
  readonly remainingUom: string | null;
  readonly hasSerialNo: boolean;
  readonly hasBatchNo: boolean;
  /** The expiry day (yyyy-mm-dd) of the lot the row names. */
  readonly batchExpiry: string | null;
}

/**
 * The figures behind a delivery note draft (docs/design/ban-hang-fields/dot-2-giao-hang.md, mục 13): per row what the warehouse holds, the
 * cost an issue is estimated at (the stock voucher's own answer, `provisional` when the ledger settles it at posting), the quantity short,
 * and what the order line still owes. One call per draft; the stock part is `entryContext`, not worked out again here.
 */
export async function deliveryContext(
  connection: DatabaseConnection,
  input: { readonly lines: readonly DeliveryContextLine[]; readonly excludeId?: string | null },
): Promise<{ readonly lines: readonly DeliveryContextView[] }> {
  if (!input.lines.length) return { lines: [] };
  const knex = await connection.client<Knex>();
  const stock = await entryContext(connection, {
    lines: input.lines.map((line) => ({
      itemCode: line.itemCode,
      warehouse: line.warehouse ?? null,
      qty: line.qty ?? null,
    })),
    excludeId: null,
  });
  const details = [...new Set(input.lines.map((line) => line.soDetail).filter((id): id is string => !!id))];
  const owed = new Map<string, { remaining: number; uom: string | null }>();
  if (details.length) {
    const rows: { id: string; qty: unknown; delivered_qty: unknown; uom: string | null }[] =
      await knex('sales_order_items').whereIn('id', details).select('id', 'qty', 'delivered_qty', 'uom');
    for (const row of rows)
      owed.set(String(row.id), {
        remaining: Math.max(numberOf(row.qty) - numberOf(row.delivered_qty), 0),
        uom: row.uom ?? null,
      });
  }
  const codes = [...new Set(input.lines.map((line) => line.itemCode))];
  const flagRows: { id: string; has_serial_no: unknown; has_batch_no: unknown }[] = await knex('items')
    .whereIn('id', codes)
    .select('id', 'has_serial_no', 'has_batch_no');
  const flags = new Map(flagRows.map((row) => [String(row.id), row] as const));
  const lots = input.lines.filter((line) => line.batchNo);
  const expiry = new Map<string, string | null>();
  if (lots.length) {
    const rows: { item_code: string; name: string; expiry_date: unknown }[] = await knex('batches')
      .whereIn('item_code', [...new Set(lots.map((line) => line.itemCode))])
      .whereIn('name', [...new Set(lots.map((line) => String(line.batchNo)))])
      .select('item_code', 'name', 'expiry_date');
    for (const row of rows)
      expiry.set(
        `${row.item_code}|${row.name}`,
        row.expiry_date ? new Date(row.expiry_date as string).toISOString().slice(0, 10) : null,
      );
  }
  const on = (value: unknown): boolean => value === true || value === 1;
  return {
    lines: stock.lines.map((view, index) => {
      const detail = input.lines[index]?.soDetail;
      const left = detail ? owed.get(detail) : undefined;
      const line = input.lines[index];
      const flag = flags.get(view.itemCode);
      return {
        ...view,
        remaining: left?.remaining ?? null,
        remainingUom: left?.uom ?? null,
        hasSerialNo: on(flag?.has_serial_no),
        hasBatchNo: on(flag?.has_batch_no),
        batchExpiry: line?.batchNo ? (expiry.get(`${view.itemCode}|${line.batchNo}`) ?? null) : null,
      };
    }),
  };
}
