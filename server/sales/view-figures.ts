/**
 * The money of the progress strip of the sales order view (`de-bai-man-xem.md`): what was billed, what is still to bill and what
 * was collected. An invoice may carry lines of several orders, so each order takes its share of the invoice by net amount.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag } from '../accounting/records.js';
import { invoiceRowsOf } from './invoice-progress.js';
import type { Row } from './shared.js';

export interface OrderViewMoney {
  readonly invoices: number;
  readonly billed: number;
  readonly unbilled: number;
  readonly collected: number;
  readonly due: number;
}

export async function orderViewMoney(
  tx: DatabaseConnection,
  orderId: string,
): Promise<OrderViewMoney> {
  const order = await tx.query
    .selectFrom('salesOrders')
    .select(['grandTotal', 'advancePaid'])
    .where('id', '=', orderId)
    .executeTakeFirst<Row>();
  const total = numberOf(order?.grandTotal);
  const rows = await invoiceRowsOf(tx, 'salesOrder', [orderId], null, true);
  const ids = [...new Set(rows.map((row) => String(row.documentId)))];
  const heads = ids.length
    ? await tx.query
        .selectFrom('salesInvoices')
        .select(['id', 'isReturn', 'netTotal', 'grandTotal', 'outstandingAmount'])
        .where('id', 'in', ids)
        .execute<Row>()
    : [];
  let billed = 0;
  let due = 0;
  let invoices = 0;
  for (const head of heads) {
    if (flag(head.isReturn)) continue;
    const net = rows
      .filter((row) => String(row.documentId) === String(head.id))
      .reduce((sum, row) => sum + numberOf(row.netAmount ?? row.amount), 0);
    const whole = numberOf(head.netTotal);
    const share = whole > 0 ? Math.min(1, net / whole) : 1;
    invoices += 1;
    billed += numberOf(head.grandTotal) * share;
    due += Math.max(numberOf(head.outstandingAmount), 0) * share;
  }
  billed = roundTo(billed, 2);
  due = roundTo(due, 2);
  return {
    invoices,
    billed,
    unbilled: roundTo(Math.max(total - billed, 0), 2),
    // Money received before the invoice counts as collected too.
    collected: roundTo(billed - due + numberOf(order?.advancePaid), 2),
    due,
  };
}
