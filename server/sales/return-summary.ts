import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type { Row } from './shared.js';

/**
 * What the banners over a return and over the document it returns say (docs/design/ban-hang-fields/dot-4-tra-hang.md 6): the returns
 * of a note with their goods, warehouse and reason, the invoice that bills the note and the return invoices that follow it; for a
 * return invoice the invoice it returns, the return note that brings the goods back and what the customer still owes. Amounts are
 * left out without the price fields.
 */

const LIVE = ['approved', 'active', 'completed'];

interface Named {
  readonly id: string;
  readonly number: string | null;
}

async function names(
  tx: DatabaseConnection,
  table: 'uoms' | 'warehouses',
  ids: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return out;
  for (const row of await tx.query
    .selectFrom(table)
    .select(['id', 'name'])
    .where('id', 'in', list)
    .execute<Row>())
    out.set(String(row.id), String(row.name));
  return out;
}

async function numberedHead(
  tx: DatabaseConnection,
  table: 'deliveryNotes' | 'salesInvoices',
  id: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
}

export async function returnSummary(
  tx: DatabaseConnection,
  type: 'deliveryNote' | 'salesInvoice',
  id: string,
  prices: boolean,
): Promise<Record<string, unknown>> {
  if (type === 'deliveryNote') {
    const head = await numberedHead(tx, 'deliveryNotes', id);
    const sourceId =
      head && flag(head.isReturn) ? text(head.returnAgainst) : id;
    const source = sourceId
      ? await numberedHead(tx, 'deliveryNotes', sourceId)
      : undefined;
    if (!source)
      return { source: null, returns: [], billedBy: [], returnInvoices: [] };
    const notes = await tx.query
      .selectFrom('deliveryNotes')
      .selectAll()
      .where('isReturn', '=', true)
      .where('returnAgainst', '=', String(source.id))
      .where('status', 'in', LIVE)
      .orderBy('postingDate')
      .orderBy('id')
      .execute<Row>();
    const lines = notes.length
      ? await tx.query
          .selectFrom('deliveryNoteItems')
          .selectAll()
          .where(
            'documentId',
            'in',
            notes.map((one) => String(one.id)),
          )
          .orderBy('sort')
          .execute<Row>()
      : [];
    const units = await names(
      tx,
      'uoms',
      lines.map((one) => text(one.uom) ?? ''),
    );
    const stores = await names(
      tx,
      'warehouses',
      lines.map((one) => text(one.warehouse) ?? ''),
    );
    const billedRows = await tx.query
      .selectFrom('salesInvoiceItems')
      .select(['documentId'])
      .where('deliveryNote', '=', String(source.id))
      .execute<Row>();
    const invoiceIds = [
      ...new Set(billedRows.map((one) => String(one.documentId))),
    ];
    const invoices = invoiceIds.length
      ? await tx.query
          .selectFrom('salesInvoices')
          .selectAll()
          .where('id', 'in', invoiceIds)
          .where('status', 'in', LIVE)
          .orderBy('postingDate')
          .execute<Row>()
      : [];
    return {
      source: { id: String(source.id), number: text(source.number) },
      returns: notes.map((note) => {
        const mine = lines.filter(
          (one) => String(one.documentId) === String(note.id),
        );
        return {
          id: String(note.id),
          number: text(note.number),
          date: dateText(note.postingDate),
          reason: text(note.returnReason),
          warehouse: [
            ...new Set(
              mine.map((one) => stores.get(text(one.warehouse) ?? '') ?? ''),
            ),
          ]
            .filter(Boolean)
            .join(', '),
          lines: mine.map((one) => ({
            itemName: text(one.itemName),
            qty: Math.abs(numberOf(one.qty)),
            uomName: units.get(text(one.uom) ?? '') ?? null,
          })),
        };
      }),
      billedBy: invoices
        .filter((one) => !flag(one.isReturn))
        .map((one): Named => ({
          id: String(one.id),
          number: text(one.number),
        })),
      returnInvoices: invoices
        .filter((one) => flag(one.isReturn))
        .map((one) => ({
          id: String(one.id),
          number: text(one.number),
          offsetOriginal: !flag(one.updateOutstandingForSelf),
          ...(prices ? { total: Math.abs(numberOf(one.grandTotal)) } : {}),
        })),
    };
  }
  const invoice = await numberedHead(tx, 'salesInvoices', id);
  if (!invoice || !flag(invoice.isReturn))
    return { original: null, notes: [], lines: [], otherDebt: null };
  const original = text(invoice.returnAgainst)
    ? await numberedHead(tx, 'salesInvoices', String(invoice.returnAgainst))
    : undefined;
  const rows = await tx.query
    .selectFrom('salesInvoiceItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  const units = await names(
    tx,
    'uoms',
    rows.map((one) => text(one.uom) ?? ''),
  );
  const sources = [
    ...new Set(rows.map((one) => text(one.deliveryNote) ?? '').filter(Boolean)),
  ];
  // The notes its confirmation made (return-pair.ts); without any, the returns of the notes it bills.
  const own = await tx.query
    .selectFrom('deliveryNoteItems')
    .innerJoin(
      'deliveryNotes',
      'deliveryNotes.id',
      'deliveryNoteItems.documentId',
    )
    .select(['deliveryNotes.id as id', 'deliveryNotes.number as number'])
    .where('deliveryNoteItems.againstSalesInvoice', '=', id)
    .where('deliveryNotes.isReturn', '=', true)
    .where('deliveryNotes.status', 'in', LIVE)
    .execute<Row>();
  const notes = own.length
    ? [...new Map(own.map((one) => [String(one.id), one])).values()]
    : sources.length
      ? await tx.query
          .selectFrom('deliveryNotes')
          .select(['id', 'number'])
          .where('isReturn', '=', true)
          .where('returnAgainst', 'in', sources)
          .where('status', 'in', LIVE)
          .orderBy('postingDate')
          .execute<Row>()
      : [];
  let otherDebt: Record<string, unknown> | null = null;
  if (prices && text(invoice.customer)) {
    const open = await tx.query
      .selectFrom('salesInvoices')
      .select(['id', 'number', 'outstandingAmount'])
      .where('customer', '=', String(invoice.customer))
      .where('isReturn', '=', false)
      .where('status', 'in', LIVE)
      .where('outstandingAmount', '>', 0)
      .orderBy('postingDate')
      .limit(2)
      .execute<Row>();
    const one = open.find(
      (row) => String(row.id) !== String(invoice.returnAgainst),
    );
    if (one) {
      const debt = numberOf(one.outstandingAmount);
      otherDebt = {
        id: String(one.id),
        number: text(one.number),
        outstanding: debt,
        left: Math.max(debt - Math.abs(numberOf(invoice.grandTotal)), 0),
      };
    }
  }
  return {
    original: original
      ? {
          id: String(original.id),
          number: text(original.number),
          ...(prices
            ? { outstanding: numberOf(original.outstandingAmount) }
            : {}),
        }
      : null,
    notes: notes.map((one): Named => ({
      id: String(one.id),
      number: text(one.number),
    })),
    discount: text(invoice.returnKind) === 'discount',
    lines: rows.map((one) => ({
      itemName: text(one.itemName),
      qty: Math.abs(numberOf(one.qty)),
      uomName: units.get(text(one.uom) ?? '') ?? null,
      ...(prices ? { amount: Math.abs(numberOf(one.netAmount)) } : {}),
    })),
    otherDebt,
  };
}
