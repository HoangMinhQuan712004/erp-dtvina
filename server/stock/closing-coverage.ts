import type { Knex } from 'knex';

import { dateText } from '../accounting/records.js';
import { LEDGER_TABLE } from './ledger.js';

/**
 * How much of the stock a company that counts at the end of the period has counted on the last day of a period (Loại công ty, đợt 3;
 * docs/design/mockups/kho/chot-ky.html, state kkdk-quy): "5 trên 5 kho đã có phiếu kiểm kê ngày 30/09/2026". A warehouse counts as counted
 * when a stock count posted on that day names it; the warehouses are the ones the ledger has rows for up to that day.
 */
export interface CountCoverage {
  readonly endDate: string;
  readonly warehouses: { readonly total: number; readonly counted: number };
  /** The posted stock counts dated on the last day. */
  readonly countVouchers: number;
}

export async function countCoverage(
  knex: Knex,
  end: string,
): Promise<CountCoverage> {
  const held: { warehouse: string }[] = await knex(LEDGER_TABLE)
    .where('is_cancelled', false)
    .where('posting_date', '<=', end)
    .distinct('warehouse');
  const heldSet = new Set(held.map((row) => String(row.warehouse)));
  const counts: { warehouse: string; voucher: string }[] = await knex(
    'stock_reconciliation_items as i',
  )
    .join('stock_reconciliations as r', 'r.id', 'i.document_id')
    .where({
      'r.status': 'approved',
      'r.purpose': 'stockReconciliation',
      'r.posting_date': end,
    })
    .select('i.warehouse', 'r.id as voucher');
  const counted = new Set(
    counts.map((row) => String(row.warehouse)).filter((id) => heldSet.has(id)),
  );
  return {
    endDate: dateText(end) || end,
    warehouses: { total: heldSet.size, counted: counted.size },
    countVouchers: new Set(counts.map((row) => String(row.voucher))).size,
  };
}
