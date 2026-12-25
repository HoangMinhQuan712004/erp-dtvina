import type { DatabaseConnection } from '@nocobase/db';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import type {
  BeforeApprovalHook,
  DocumentService,
  RelatedHook,
} from '../documents/service.js';
import { DELIVERY_NOTE } from './documents.js';
import { returnKindOf } from './return-invoice.js';
import { returnRowsOf } from './return-note.js';
import { refuse, type Row } from './shared.js';

/**
 * One confirmation of a return invoice brings the goods back too (chủ dự án 2026-12-22): for goods that left with delivery notes, a
 * return note of each is made and confirmed in the same transaction as the invoice, so the warehouse and the debt never disagree. Goods
 * already brought back by a return note and not yet credited are not brought back twice. The note's rows name the invoice row that
 * credits them (`againstSalesInvoice`, `siDetail`), which is what ties the pair: cancelling the invoice cancels the notes, and a note
 * is not cancelled while its invoice stands. A person who may not make delivery notes confirms the invoice alone.
 */

export interface PairDeps {
  readonly connection: () => DatabaseConnection;
  readonly documents: () => DocumentService;
}

const INVOICE = 'salesInvoice';
const APPROVED = ['approved', 'active', 'completed'];
const EPSILON = 1e-6;

const stockQtyOf = (row: Row): number =>
  Math.abs(
    numberOf(row.stockQty) ||
      numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
  );

const rowsOfDocument = (
  tx: DatabaseConnection,
  table: 'salesInvoiceItems' | 'deliveryNoteItems',
  id: string,
): Promise<Row[]> =>
  tx.query
    .selectFrom(table)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();

/** What return invoices already credited of the note rows `ids`, in stock units. */
async function creditedOf(
  tx: DatabaseConnection,
  ids: readonly string[],
  except: string,
): Promise<Map<string, number>> {
  const rows = await tx.query
    .selectFrom('salesInvoiceItems')
    .innerJoin(
      'salesInvoices',
      'salesInvoices.id',
      'salesInvoiceItems.documentId',
    )
    .select([
      'salesInvoiceItems.dnDetail as dnDetail',
      'salesInvoiceItems.qty as qty',
      'salesInvoiceItems.stockQty as stockQty',
      'salesInvoiceItems.conversionFactor as conversionFactor',
      'salesInvoices.id as invoiceId',
      'salesInvoices.returnKind as returnKind',
    ])
    .where('salesInvoiceItems.dnDetail', 'in', [...ids])
    .where('salesInvoices.isReturn', '=', true)
    .where('salesInvoices.status', 'in', APPROVED)
    .execute<Row>();
  const out = new Map<string, number>();
  for (const row of rows) {
    if (String(row.invoiceId) === except || returnKindOf(row) === 'discount')
      continue;
    const key = String(row.dnDetail);
    out.set(key, (out.get(key) ?? 0) + stockQtyOf(row));
  }
  return out;
}

export function pairReturnNotes(deps: PairDeps): BeforeApprovalHook {
  return async (caller, { id }) => {
    const tx = deps.connection();
    const invoice = await tx.query
      .selectFrom('salesInvoices')
      .selectAll()
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (
      !invoice ||
      !flag(invoice.isReturn) ||
      returnKindOf(invoice) === 'discount' ||
      flag(invoice.updateStock)
    )
      return;
    const rows = (await rowsOfDocument(tx, 'salesInvoiceItems', id)).filter(
      (row) => text(row.dnDetail),
    );
    if (!rows.length) return;
    const documents = deps.documents();
    const type = documents.type(DELIVERY_NOTE);
    for (const action of ['create', 'submit'])
      if ((await documents.roleScope(caller, type, action)) === false) return;

    const ids = rows.map((row) => String(row.dnDetail));
    const noteLines = await tx.query
      .selectFrom('deliveryNoteItems')
      .selectAll()
      .where('id', 'in', ids)
      .execute<Row>();
    const byId = new Map(noteLines.map((line) => [String(line.id), line]));
    // Brought back by return notes and not credited yet: what this invoice may credit without bringing more.
    const free = new Map<string, number>();
    for (const row of await returnRowsOf(tx, ids, null)) {
      const key = String(row.dnDetail);
      free.set(
        key,
        (free.get(key) ?? 0) -
          numberOf(row.qty) * (numberOf(row.conversionFactor) || 1),
      );
    }
    for (const [key, qty] of await creditedOf(tx, ids, id))
      free.set(key, (free.get(key) ?? 0) - qty);

    const byNote = new Map<string, { row: Row; qty: number }[]>();
    for (const row of rows) {
      const line = byId.get(String(row.dnDetail));
      if (!line) continue;
      const key = String(line.id);
      const wanted = stockQtyOf(row);
      const covered = Math.min(Math.max(free.get(key) ?? 0, 0), wanted);
      free.set(key, (free.get(key) ?? 0) - covered);
      const needed = wanted - covered;
      if (!(needed > EPSILON)) continue;
      const note = String(line.documentId);
      byNote.set(note, [
        ...(byNote.get(note) ?? []),
        {
          row,
          qty: roundTo(needed / (numberOf(line.conversionFactor) || 1), 9),
        },
      ]);
    }

    for (const [source, goods] of byNote) {
      const made = await documents.create(caller, DELIVERY_NOTE, {
        values: {
          isReturn: true,
          returnAgainst: source,
          customer: text(invoice.customer),
          postingDate: dateText(invoice.postingDate),
          // The full invoice form asks no reason; the note needs one and says where it came from.
          returnReason:
            text(invoice.returnReason) ?? 'Trả hàng theo hoá đơn trả',
        },
        lines: {
          items: goods.map(({ row, qty }) => ({
            values: {
              dnDetail: String(row.dnDetail),
              qty,
              ...(text(row.warehouse)
                ? { warehouse: text(row.warehouse) }
                : {}),
              ...(text(row.batchNo) ? { batchNo: text(row.batchNo) } : {}),
              ...(text(row.serialNo) ? { serialNo: text(row.serialNo) } : {}),
            },
          })),
        },
      });
      const noteId = String(made.id);
      const step = await documents.transition(
        caller,
        DELIVERY_NOTE,
        noteId,
        'submit',
      );
      if (!APPROVED.includes(step.status))
        refuse(
          'SALES_RETURN_FLOW',
          'The delivery note needs an approval flow: make the return note first and confirm the invoice once it is approved.',
        );
      for (const { row } of goods)
        await tx.query
          .updateTable('deliveryNoteItems')
          .set({ againstSalesInvoice: id, siDetail: String(row.id) })
          .where('documentId', '=', noteId)
          .where('dnDetail', '=', String(row.dnDetail))
          .execute();
    }
  };
}

/** The approved return notes made with a return invoice go when it goes. */
export function cancelPairedNotes(deps: PairDeps): BeforeApprovalHook {
  return async (caller, { id }) => {
    const tx = deps.connection();
    const rows = await tx.query
      .selectFrom('deliveryNoteItems')
      .innerJoin(
        'deliveryNotes',
        'deliveryNotes.id',
        'deliveryNoteItems.documentId',
      )
      .select(['deliveryNotes.id as id'])
      .where('deliveryNoteItems.againstSalesInvoice', '=', id)
      .where('deliveryNotes.isReturn', '=', true)
      .where('deliveryNotes.status', 'in', APPROVED)
      .execute<Row>();
    for (const note of new Set(rows.map((row) => String(row.id))))
      await deps.documents().cancel(caller, DELIVERY_NOTE, note, INVOICE);
  };
}

/** A return note made with a return invoice is not cancelled on its own while that invoice stands. */
export function guardPairedNote(deps: PairDeps): BeforeApprovalHook {
  return async (_caller, { id }) => {
    const tx = deps.connection();
    const note = await tx.query
      .selectFrom('deliveryNotes')
      .select(['isReturn'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!note || !flag(note.isReturn)) return;
    const named = (await rowsOfDocument(tx, 'deliveryNoteItems', id)).flatMap(
      (row) => text(row.againstSalesInvoice) ?? [],
    );
    if (!named.length) return;
    const standing = await tx.query
      .selectFrom('salesInvoices')
      .select(['number'])
      .where('id', 'in', named)
      .where('status', 'in', APPROVED)
      .executeTakeFirst<Row>();
    if (standing)
      refuse(
        'SALES_RETURN_PAIR',
        `This return note was made with invoice ${String(standing.number)}: cancel the invoice, the note goes with it.`,
        undefined,
        { number: String(standing.number) },
      );
  };
}

/**
 * A return invoice and the return notes that brought its goods back are tied by their rows, not by the chain: each shows the
 * other beside its chain. Goods brought back before the invoice was made carry no mark, so a note of the same delivered rows
 * that no invoice has claimed counts as well.
 */
export function pairedNotesRelated(side: 'invoice' | 'note'): RelatedHook {
  return async (tx, id) => {
    if (side === 'note') {
      const rows = await rowsOfDocument(tx, 'deliveryNoteItems', id);
      const invoices = [
        ...new Set(rows.flatMap((row) => text(row.againstSalesInvoice) ?? [])),
      ];
      if (!invoices.length) return {};
      const returns = await tx.query
        .selectFrom('salesInvoices')
        .select(['id'])
        .where('id', 'in', invoices)
        .where('isReturn', '=', true)
        .execute<Row>();
      return {
        ancestors: returns.map((row) => ({
          type: INVOICE,
          id: String(row.id),
        })),
      };
    }
    const invoice = await tx.query
      .selectFrom('salesInvoices')
      .select(['isReturn'])
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (!invoice || !flag(invoice.isReturn)) return {};
    const delivered = (
      await rowsOfDocument(tx, 'salesInvoiceItems', id)
    ).flatMap((row) => text(row.dnDetail) ?? []);
    const marked = await tx.query
      .selectFrom('deliveryNoteItems')
      .select(['documentId'])
      .where('againstSalesInvoice', '=', id)
      .execute<Row>();
    const unclaimed =
      marked.length || !delivered.length
        ? []
        : await tx.query
            .selectFrom('deliveryNoteItems')
            .select(['documentId'])
            .where('dnDetail', 'in', delivered)
            .where('againstSalesInvoice', 'is', null)
            .execute<Row>();
    const ids = [
      ...new Set(
        [...marked, ...unclaimed].map((row) => String(row.documentId)),
      ),
    ];
    if (!ids.length) return {};
    const notes = await tx.query
      .selectFrom('deliveryNotes')
      .select(['id'])
      .where('id', 'in', ids)
      .where('isReturn', '=', true)
      .where('status', 'in', APPROVED)
      .orderBy('createdAt')
      .execute<Row>();
    return {
      descendants: notes.map((row) => ({
        type: DELIVERY_NOTE,
        id: String(row.id),
      })),
    };
  };
}
