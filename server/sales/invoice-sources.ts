import type { DatabaseConnection } from '@nocobase/db';

import { dateText, text } from '../accounting/records.js';
import { numberOf } from '../accounting/posting-math.js';
import {
  headTaxes,
  lineTemplates,
  ORDER_TAX_TABLES,
  type HeadTax,
} from '../documents/source-taxes.js';
import { billableOf } from './invoice-progress.js';
import type { Row } from './shared.js';

/**
 * What a customer was delivered or ordered and no invoice took (docs/design/ban-hang-fields/dot-3-hoa-don.md 2, "Tạo ▾" and "Lấy dòng từ"):
 * the approved delivery notes with lines still to bill, and the confirmed orders (not on hold, not closed) with lines still to bill.
 * Each line says how much is left (`remaining`), which is what a new invoice starts with.
 */
export interface InvoiceSourceLine {
  readonly id: string;
  readonly itemCode: string;
  readonly itemName: string;
  readonly uom: string;
  readonly conversionFactor: number;
  readonly qty: number;
  readonly rate: number;
  /** The price before the line's discount, and that discount: the invoice keeps what was agreed. */
  readonly priceListRate: number;
  readonly discountPercentage: number;
  readonly discountAmount: number;
  readonly warehouse: string | null;
  readonly itemTaxTemplate: string | null;
  /** The tax of the head of the document the line comes from: its own, else its order's. */
  readonly headTax: HeadTax | null;
  /** On a note's line: the order and the order line it was made from. */
  readonly orderId: string | null;
  readonly orderLineId: string | null;
}

export interface InvoiceSourceDocument {
  readonly kind: 'deliveryNote' | 'salesOrder';
  readonly id: string;
  readonly number: string;
  readonly date: string | null;
  readonly currency: string | null;
  readonly taxesAndCharges: string | null;
  readonly customer: string;
  /** The discount on the whole document. */
  readonly applyDiscountOn: string | null;
  readonly additionalDiscountPercentage: number;
  readonly discountAmount: number;
  readonly lines: readonly InvoiceSourceLine[];
}

const NOTE_STATUSES = ['approved', 'active', 'completed'];
const ORDER_STATUSES = ['approved', 'active'];

/** The lines of every document given, by document, read and measured in one go. */
async function linesOf(
  tx: DatabaseConnection,
  kind: 'deliveryNote' | 'salesOrder',
  heads: readonly Row[],
): Promise<Map<string, InvoiceSourceLine[]>> {
  const ids = heads.map((head) => String(head.id));
  if (!ids.length) return new Map();
  const table =
    kind === 'deliveryNote' ? 'deliveryNoteItems' : 'salesOrderItems';
  const rows = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('documentId', 'in', ids)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const left = new Map(
    (await billableOf(tx, kind, rows)).map((line) => [
      line.line,
      line.remaining,
    ]),
  );
  // A delivery note that carries no tax takes the tax of the order each line came from (lỗi #266).
  const orderOf = (row: Row): string =>
    kind === 'deliveryNote'
      ? (text(row.againstSalesOrder) ?? '')
      : String(row.documentId);
  const orderTax = await headTaxes(
    tx,
    ORDER_TAX_TABLES.sales,
    rows.map(orderOf),
  );
  const noteTax =
    kind === 'deliveryNote'
      ? await headTaxes(
          tx,
          {
            head: 'deliveryNotes',
            items: 'deliveryNoteItems',
            taxes: 'deliveryNoteTaxes',
          },
          ids,
        )
      : new Map<string, HeadTax>();
  const orderTemplates =
    kind === 'deliveryNote'
      ? await lineTemplates(
          tx,
          'salesOrderItems',
          rows.flatMap((row) => text(row.soDetail) ?? []),
        )
      : new Map<string, string>();
  const out = new Map<string, InvoiceSourceLine[]>();
  for (const row of rows) {
    const remaining = left.get(String(row.id)) ?? 0;
    if (!(remaining > 0)) continue;
    const documentId = String(row.documentId);
    const found = out.get(documentId) ?? [];
    out.set(documentId, found);
    found.push({
      id: String(row.id),
      itemCode: String(row.itemCode),
      itemName: text(row.itemName) ?? '',
      uom: text(row.uom) ?? '',
      conversionFactor: numberOf(row.conversionFactor) || 1,
      qty: remaining,
      rate: numberOf(row.rate),
      priceListRate: numberOf(row.priceListRate),
      discountPercentage: numberOf(row.discountPercentage),
      discountAmount: numberOf(row.discountAmount),
      warehouse: text(row.warehouse),
      itemTaxTemplate:
        text(row.itemTaxTemplate) ??
        orderTemplates.get(text(row.soDetail) ?? '') ??
        null,
      headTax: noteTax.get(documentId) ?? orderTax.get(orderOf(row)) ?? null,
      orderId: kind === 'deliveryNote' ? text(row.againstSalesOrder) : null,
      orderLineId: kind === 'deliveryNote' ? text(row.soDetail) : null,
    });
  }
  return out;
}

/** The notes and the orders of one customer that still have something to bill; `only` narrows to one document. */
export async function invoiceSources(
  tx: DatabaseConnection,
  customer: string,
  only?: { readonly kind: 'deliveryNote' | 'salesOrder'; readonly id: string },
): Promise<{
  readonly notes: InvoiceSourceDocument[];
  readonly orders: InvoiceSourceDocument[];
  /** The order asked for is closed or on hold: only what it delivered is offered (#290). */
  readonly stopped?: { readonly number: string; readonly status: string };
}> {
  const asked =
    only?.kind === 'salesOrder'
      ? await tx.query
          .selectFrom('salesOrders')
          .select(['number', 'status'])
          .where('id', '=', only.id)
          .executeTakeFirst<Row>()
      : undefined;
  const stopped =
    asked && ['closed', 'paused'].includes(String(asked.status))
      ? { number: text(asked.number) ?? '', status: String(asked.status) }
      : undefined;
  const notes =
    !only || only.kind === 'deliveryNote' || stopped
      ? await tx.query
          .selectFrom('deliveryNotes')
          .selectAll()
          .where('customer', '=', customer)
          .where('isReturn', '=', false)
          .where('status', 'in', NOTE_STATUSES)
          .where('id', 'like', only && !stopped ? only.id : '%')
          .orderBy('postingDate')
          .limit(100)
          .execute<Row>()
      : [];
  const orders =
    !only || only.kind === 'salesOrder'
      ? await tx.query
          .selectFrom('salesOrders')
          .selectAll()
          .where('customer', '=', customer)
          .where('status', 'in', ORDER_STATUSES)
          .where('id', 'like', only ? only.id : '%')
          .orderBy('transactionDate')
          .limit(100)
          .execute<Row>()
      : [];
  const noteLines = await linesOf(tx, 'deliveryNote', notes);
  const orderLines = await linesOf(tx, 'salesOrder', orders);
  const document = (
    kind: 'deliveryNote' | 'salesOrder',
    head: Row,
  ): InvoiceSourceDocument => ({
    kind,
    id: String(head.id),
    number: text(head.number) ?? String(head.id),
    date: dateText(
      kind === 'deliveryNote' ? head.postingDate : head.transactionDate,
    ),
    currency: text(head.currency),
    taxesAndCharges: text(head.taxesAndCharges),
    customer,
    applyDiscountOn: text(head.applyDiscountOn),
    additionalDiscountPercentage: numberOf(head.additionalDiscountPercentage),
    discountAmount: numberOf(head.discountAmount),
    lines:
      (kind === 'deliveryNote' ? noteLines : orderLines).get(String(head.id)) ??
      [],
  });
  const out = {
    notes: [] as InvoiceSourceDocument[],
    orders: [] as InvoiceSourceDocument[],
  };
  for (const head of notes) {
    const found = document('deliveryNote', head);
    const one = stopped
      ? {
          ...found,
          lines: found.lines.filter((line) => line.orderId === only?.id),
        }
      : found;
    if (one.lines.length) out.notes.push(one);
  }
  for (const head of orders) {
    const one = document('salesOrder', head);
    if (one.lines.length) out.orders.push(one);
  }
  return { ...out, ...(stopped ? { stopped } : {}) };
}
