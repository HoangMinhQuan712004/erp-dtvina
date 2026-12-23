import type { DatabaseConnection } from '@nocobase/db';

import { dateText, text } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { Row } from './shared.js';

/**
 * The sales a customer may still give goods back from: confirmed invoices and delivery notes, newest first (the first
 * screen of "Khách trả hàng"). A note billed in full is shown as its invoice, one billed in part shows too, each with its own part.
 * Filtered, searched and paged here; only what the caller may open is counted, and no money is read.
 */

export type SourceKind = 'deliveryNote' | 'salesInvoice';

const TABLES = {
  deliveryNote: { head: 'deliveryNotes', lines: 'deliveryNoteItems' },
  salesInvoice: { head: 'salesInvoices', lines: 'salesInvoiceItems' },
} as const;

const SOURCE = ['approved', 'active', 'completed'];
/** A search matches at most this many documents by item or batch. */
const MATCHES = 2000;
/** The goods named on a row; the rest is counted. */
const NAMED = 3;

export interface ReturnSourceRow {
  readonly type: SourceKind;
  readonly id: string;
  readonly number: string | null;
  readonly customerName: string | null;
  readonly date: string | null;
  /** The delivery notes an invoice bills; empty for a note (it has no invoice yet). */
  readonly notes: readonly string[];
  readonly items: readonly string[];
  /** The items of `items`, in the same order, for their pictures. */
  readonly itemCodes: readonly string[];
  readonly more: number;
}

export interface ReturnSourcePage {
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly rows: readonly ReturnSourceRow[];
}

export async function listReturnSources(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  types: readonly SourceKind[],
  query: {
    readonly search?: string;
    readonly customer?: string;
    readonly page: number;
    readonly pageSize: number;
  },
): Promise<ReturnSourcePage> {
  const found: { type: SourceKind; id: string; date: string }[] = [];
  const search = query.search?.trim();
  for (const type of types) {
    const { head, lines } = TABLES[type];
    let ids: string[] = [];
    if (search) {
      const matched = await connection.query
        .selectFrom(lines)
        .select(['documentId'])
        .where((eb) =>
          eb.or([
            eb('itemName', 'like', `%${search}%`),
            eb('batchNo', 'like', `%${search}%`),
          ]),
        )
        .limit(MATCHES)
        .execute<Row>();
      ids = [...new Set(matched.map((row) => String(row.documentId)))];
    }
    let q = connection.query
      .selectFrom(head)
      .select(['id', 'postingDate'])
      .where('isReturn', '=', false)
      .where('status', 'in', SOURCE)
      .where((eb) =>
        eb.or([
          eb('progressReturned', 'is', null),
          eb('progressReturned', '<', 100),
        ]),
      );
    if (type === 'deliveryNote')
      q = q.where((eb) =>
        eb.or([
          eb('progressInvoiced', 'is', null),
          eb('progressInvoiced', '<', 100),
        ]),
      );
    if (query.customer) q = q.where('customer', '=', query.customer);
    if (search)
      q = q.where((eb) =>
        eb.or([
          eb('number', 'like', `%${search}%`),
          eb('customerName', 'like', `%${search}%`),
          ...(ids.length ? [eb('id', 'in', ids)] : []),
        ]),
      );
    const heads = await q.execute<Row>();
    const mine = await documents.viewable(
      caller,
      type,
      heads.map((row) => String(row.id)),
    );
    for (const row of heads)
      if (mine.has(String(row.id)))
        found.push({
          type,
          id: String(row.id),
          date: String(dateText(row.postingDate) ?? ''),
        });
  }
  found.sort(
    (a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
  );
  const paged = found.slice(
    (query.page - 1) * query.pageSize,
    query.page * query.pageSize,
  );

  const heads = new Map<string, Row>();
  const goods = new Map<string, Row[]>();
  for (const type of types) {
    const ids = paged.filter((one) => one.type === type).map((one) => one.id);
    if (!ids.length) continue;
    const { head, lines } = TABLES[type];
    for (const row of await connection.query
      .selectFrom(head)
      .select(['id', 'number', 'customerName'])
      .where('id', 'in', ids)
      .execute<Row>())
      heads.set(String(row.id), row);
    for (const row of await connection.query
      .selectFrom(lines)
      .select(
        type === 'salesInvoice'
          ? ['documentId', 'itemName', 'itemCode', 'deliveryNote']
          : ['documentId', 'itemName', 'itemCode'],
      )
      .where('documentId', 'in', ids)
      .orderBy('sort')
      .orderBy('id')
      .execute<Row>()) {
      const key = String(row.documentId);
      goods.set(key, [...(goods.get(key) ?? []), row]);
    }
  }
  const noteIds = [
    ...new Set(
      [...goods.values()].flat().flatMap((row) => text(row.deliveryNote) ?? []),
    ),
  ];
  const visible = await documents.viewable(caller, 'deliveryNote', noteIds);
  const numbers = new Map<string, string>();
  if (visible.size)
    for (const row of await connection.query
      .selectFrom('deliveryNotes')
      .select(['id', 'number'])
      .where('id', 'in', [...visible])
      .execute<Row>())
      numbers.set(String(row.id), String(row.number));

  return {
    page: query.page,
    pageSize: query.pageSize,
    total: found.length,
    rows: paged.map((one): ReturnSourceRow => {
      const head = heads.get(one.id);
      const rows = goods.get(one.id) ?? [];
      const named = new Map<string, string>();
      for (const row of rows) {
        const name = text(row.itemName);
        if (name && !named.has(name)) named.set(name, text(row.itemCode) ?? '');
      }
      const names = [...named.keys()];
      return {
        type: one.type,
        id: one.id,
        number: text(head?.number),
        customerName: text(head?.customerName),
        date: one.date || null,
        notes: [
          ...new Set(
            rows.flatMap(
              (row) => numbers.get(text(row.deliveryNote) ?? '') ?? [],
            ),
          ),
        ],
        items: names.slice(0, NAMED),
        itemCodes: names.slice(0, NAMED).map((name) => named.get(name) ?? ''),
        more: Math.max(names.length - NAMED, 0),
      };
    }),
  };
}
