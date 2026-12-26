import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import { checkSalesChain } from './invoice-chain.js';
import type { SalesInvoiceWarning } from './invoice-errors.js';
import { today as todayText, type Row, type SalesDeps } from './shared.js';

/**
 * What a saved sales invoice says before it is approved (docs/design/ban-hang-fields/dot-3-hoa-don.md 4.3 and the mock `hoa-don-nhap`,
 * `hoa-don-lap-sau`): the warnings the chain rules raise (`SALES_STOCK_NOT_MOVED`, `SALES_LATE_INVOICE`, `SALES_RATE_CHANGED`), and for an
 * invoice made from delivery notes what the order still has to deliver. A refusal is not a notice: the save and the approval refuse it,
 * so here it only means there is nothing to say.
 */
export interface InvoiceNotices {
  readonly warnings: readonly SalesInvoiceWarning[];
  /** The delivery notes the rows name: their number and the day the goods left. */
  readonly notes: readonly { number: string; date: string | null }[];
  /** The order's lines not delivered yet, when the invoice bills notes. */
  readonly undelivered: {
    readonly order: string;
    readonly lines: readonly { item: string; qty: number; uom: string }[];
  } | null;
  /**
   * Of an approved invoice that is not a return: `paid` with the day the last payment settled it and how many days before (positive) or
   * after (negative) the due day; `overdue` with the days past due and what the customer owes past due in all (this invoice
   * included). Null while it is open and not late.
   */
  readonly payment:
    | {
        readonly state: 'paid';
        readonly date: string;
        readonly daysEarly: number | null;
      }
    | {
        readonly state: 'overdue';
        readonly days: number;
        readonly customer: string;
        readonly count: number;
        readonly total: number;
      }
    | null;
}

const DAY = 86_400_000;
const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** The payment line of an approved invoice (see `InvoiceNotices.payment`). */
async function paymentNotice(
  tx: DatabaseConnection,
  record: Row,
): Promise<InvoiceNotices['payment']> {
  if (text(record.status) !== 'approved' || record.isReturn === true)
    return null;
  const id = text(record.id);
  const due = dateText(record.dueDate);
  if (!id) return null;
  if (numberOf(record.outstandingAmount) <= 0) {
    const last = await tx.query
      .selectFrom('paymentLedgerEntries')
      .select(['postingDate'])
      .where('againstVoucherType', '=', 'salesInvoice')
      .where('againstVoucherNo', '=', id)
      .where('voucherNo', '<>', id)
      .where('delinked', '=', false)
      .orderBy('postingDate', 'desc')
      .limit(1)
      .executeTakeFirst<Row>();
    const date = last ? dateText(last.postingDate) : null;
    return date
      ? {
          state: 'paid',
          date,
          daysEarly: due ? daysBetween(date, due) : null,
        }
      : null;
  }
  const today = todayText();
  if (!due || due >= today) return null;
  const customer = text(record.customer);
  const owing = customer
    ? await tx.query
        .selectFrom('salesInvoices')
        .select(['outstandingAmount'])
        .where('customer', '=', customer)
        .where('status', '=', 'approved')
        .where('isReturn', '=', false)
        .where('outstandingAmount', '>', 0)
        .where('dueDate', '<', today)
        .execute<Row>()
    : [];
  return {
    state: 'overdue',
    days: daysBetween(due, today),
    customer: text(record.customerName) ?? '',
    count: owing.length,
    total: owing.reduce((sum, row) => sum + numberOf(row.outstandingAmount), 0),
  };
}

export async function invoiceNotices(
  tx: DatabaseConnection,
  deps: SalesDeps,
  record: Row,
  overrideRate: boolean,
): Promise<InvoiceNotices> {
  const lines = (record.lines ?? {}) as {
    items?: readonly Row[];
    taxes?: readonly Row[];
  };
  const rows = lines.items ?? [];
  const warnings = await checkSalesChain(tx, deps, {
    header: record,
    rows,
    taxes: lines.taxes,
    id: text(record.id) ?? null,
    overrideRate,
  }).catch(() => [] as SalesInvoiceWarning[]);

  const noteIds = [
    ...new Set(rows.flatMap((row) => text(row.deliveryNote) ?? [])),
  ];
  const notes = noteIds.length
    ? await tx.query
        .selectFrom('deliveryNotes')
        .select(['id', 'number', 'postingDate'])
        .where('id', 'in', noteIds)
        .execute<Row>()
    : [];
  const orderIds = [
    ...new Set(rows.flatMap((row) => text(row.salesOrder) ?? [])),
  ];
  let undelivered: InvoiceNotices['undelivered'] = null;
  // Said only of an invoice that bills delivered goods alone: with a row no note names, "not delivered" would contradict it.
  if (
    noteIds.length &&
    orderIds.length &&
    rows.every((row) => text(row.deliveryNote))
  ) {
    const orders = await tx.query
      .selectFrom('salesOrders')
      .select(['id', 'number'])
      .where('id', 'in', orderIds)
      .execute<Row>();
    const open = await tx.query
      .selectFrom('salesOrderItems')
      .select(['itemName', 'qty', 'deliveredQty', 'uom'])
      .where('documentId', 'in', orderIds)
      .orderBy('sort')
      .execute<Row>();
    const left = open
      .map((line) => ({
        item: text(line.itemName) ?? '',
        qty: numberOf(line.qty) - numberOf(line.deliveredQty),
        uom: text(line.uom) ?? '',
      }))
      .filter((line) => line.qty > 0);
    if (left.length)
      undelivered = {
        order: orders.map((order) => text(order.number) ?? '').join(', '),
        lines: left,
      };
  }
  return {
    warnings,
    notes: notes.map((note) => ({
      number: text(note.number) ?? '',
      date: dateText(note.postingDate) ?? null,
    })),
    undelivered,
    payment: await paymentNotice(tx, record),
  };
}
