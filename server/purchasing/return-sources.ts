import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { dateText, text } from '../accounting/records.js';
import { BIN_TABLE } from '../stock/ledger.js';
import { returnability, type ReturnSourceType } from './return-views.js';
import { APPROVED_STATUSES, EPSILON } from './returns.js';
import { today, type Row } from './shared.js';

/**
 * What a new return to a supplier is picked from: receipts and invoices in one list, newest first, only those that still
 * give goods back. No money: the list is for people who may see no price.
 *
 * Paged by cursor. SQL drops what surely gives nothing (all billed or returned, stock gone), then `returnability` (the
 * rule the source screen reads) judges the rest in order until the page is full, so a page is never short and only about
 * a page of documents is judged.
 */

export interface ReturnSourceRow {
  readonly id: string;
  readonly type: ReturnSourceType;
  readonly number: string | null;
  readonly billNo: string | null;
  readonly supplierName: string | null;
  readonly postingDate: string | null;
  /** The first names of the goods received, and how many more there are. */
  readonly items: string[];
  readonly more: number;
}

const NAMED = 3;

const TABLES = {
  purchaseReceipt: {
    head: 'purchase_receipts',
    items: 'purchase_receipt_items',
  },
  purchaseInvoice: {
    head: 'purchase_invoices',
    items: 'purchase_invoice_items',
  },
} as const;

const likeOf = (words: string): string =>
  `%${words.toLocaleLowerCase('vi').replace(/[\\%_]/gu, '\\$&')}%`;

export interface ReturnSourcesInput {
  /** Of each type the person may pick from, the records their view scope reaches. */
  readonly types: Partial<Record<ReturnSourceType, ReadonlySet<string> | true>>;
  readonly search?: string | undefined;
  readonly supplier?: string | undefined;
  /** `type:id` of the last row of the page before. */
  readonly after?: string | undefined;
  readonly pageSize: number;
}

/** Records of one type that may give something back: a superset of what `returnability` accepts. */
function candidates(
  knex: Knex,
  type: ReturnSourceType,
  visible: ReadonlySet<string> | true,
  input: ReturnSourcesInput,
): Knex.QueryBuilder {
  const { head, items } = TABLES[type];
  const invoice = type === 'purchaseInvoice';
  const approved = APPROVED_STATUSES.map((status) => `'${status}'`).join(', ');
  // What the line received or billed, less what invoices and approved returns took, in stock units.
  const bought = invoice
    ? 'coalesce(i.qty, 0)'
    : `coalesce(i.qty, 0) - case when i.surplus_handling = 'hold' then coalesce(i.surplus_qty, 0) else 0 end - coalesce(i.invoiced_qty, 0)`;
  const left = `(${bought}) * coalesce(i.conversion_factor, 1) + coalesce((
      select sum(r.qty * coalesce(r.conversion_factor, 1)) from ${items} r
      join ${head} rh on rh.id = r.document_id
      where r.return_against_item = i.id and rh.is_return = ? and rh.status in (${approved})
    ), 0) > ?`;
  const query = knex(`${head} as h`)
    .select(
      knex.raw('? as type', [type]),
      'h.id',
      'h.number',
      invoice ? 'h.bill_no' : knex.raw('null as bill_no'),
      'h.supplier_name',
      'h.posting_date',
      'h.created_at',
    )
    .whereIn('h.status', APPROVED_STATUSES)
    .where((inner) => {
      void inner.whereNull('h.is_return').orWhere('h.is_return', false);
    })
    .whereExists((exists) => {
      void exists
        .select(knex.raw('1'))
        .from(`${items} as i`)
        .whereRaw('i.document_id = h.id')
        .whereRaw(left, [true, EPSILON])
        // Goods that have all left the warehouse cannot be given back; a service on an invoice needs no stock.
        .where((stock) => {
          void stock.whereExists((bin) => {
            void bin
              .select(knex.raw('1'))
              .from(`${BIN_TABLE} as b`)
              .whereRaw('b.item_code = i.item_code')
              .where('b.actual_qty', '>', 0);
            if (!invoice) void bin.whereRaw('b.warehouse = i.warehouse');
          });
          if (invoice)
            void stock.orWhereNotIn(
              'i.item_code',
              knex('items').select('id').where('is_stock_item', true),
            );
        });
    });
  if (invoice) void query.where('h.goods_captured', true);
  if (visible !== true) void query.whereIn('h.id', [...visible]);
  if (input.supplier) void query.where('h.supplier', input.supplier);
  const words = input.search?.trim();
  if (words) {
    const like = likeOf(words);
    const match = (column: string) =>
      knex.raw(`lower(${column}) like ? escape '\\'`, [like]);
    void query.where((inner) => {
      void inner.where(match('h.number'));
      if (invoice) void inner.orWhere(match('h.bill_no'));
      void inner.orWhereIn(
        'h.id',
        knex(items)
          .select('document_id')
          .where(match('item_name'))
          .orWhere(match('batch_no')),
      );
    });
  }
  return query;
}

/** Up to `limit` candidates after the cursor, newest first. */
async function pageOfCandidates(
  knex: Knex,
  input: ReturnSourcesInput,
  after: string | undefined,
  limit: number,
): Promise<Row[]> {
  const parts = (Object.keys(input.types) as ReturnSourceType[]).map((type) => {
    const query = candidates(knex, type, input.types[type]!, input);
    if (after) {
      const [afterType, afterId] = after.split(':');
      const table = TABLES[afterType as ReturnSourceType].head;
      void query.whereRaw(
        `(h.posting_date, h.created_at, h.id) < (select posting_date, created_at, id from ${table} where id = ?)`,
        [afterId ?? ''],
      );
    }
    return query;
  });
  if (!parts.length) return [];
  return (await knex
    .from(knex.unionAll(parts).as('s'))
    .select('*')
    .orderBy([
      { column: 'posting_date', order: 'desc' },
      { column: 'created_at', order: 'desc' },
      { column: 'id', order: 'desc' },
    ])
    .limit(limit)) as Row[];
}

/** The goods received of each record of a page, in line order, named once each. */
async function goodsOf(
  knex: Knex,
  type: ReturnSourceType,
  ids: readonly string[],
): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length) return out;
  const rows = (await knex(TABLES[type].items)
    .select('document_id', 'item_name')
    .whereIn('document_id', [...ids])
    .orderBy(['document_id', 'sort'])) as Row[];
  for (const row of rows) {
    const key = String(row.document_id);
    const name = text(row.item_name);
    const names = out.get(key) ?? [];
    if (name && !names.includes(name)) names.push(name);
    out.set(key, names);
  }
  return out;
}

export async function returnSources(
  tx: DatabaseConnection,
  input: ReturnSourcesInput,
): Promise<{ items: ReturnSourceRow[]; next: string | null }> {
  const knex = await tx.client<Knex>();
  const postingDate = today();
  const wanted = input.pageSize + 1;
  const found: Row[] = [];
  let after = input.after;
  while (found.length < wanted) {
    const chunk = await pageOfCandidates(knex, input, after, wanted);
    for (const row of chunk) {
      const type = String(row.type) as ReturnSourceType;
      const head = await tx.query
        .selectFrom(`${type}s`)
        .selectAll()
        .where('id', '=', String(row.id))
        .executeTakeFirst<Row>();
      if (!head) continue;
      const judged = await returnability(tx, type, head, postingDate);
      if (judged.reason === null) found.push(row);
      if (found.length === wanted) break;
    }
    const last = chunk[chunk.length - 1];
    if (!last || chunk.length < wanted) break;
    after = `${String(last.type)}:${String(last.id)}`;
  }
  const shown = found.slice(0, input.pageSize);
  const idsOf = (type: ReturnSourceType) =>
    shown.filter((row) => row.type === type).map((row) => String(row.id));
  const goods = new Map([
    ...(await goodsOf(knex, 'purchaseReceipt', idsOf('purchaseReceipt'))),
    ...(await goodsOf(knex, 'purchaseInvoice', idsOf('purchaseInvoice'))),
  ]);
  const last = shown[shown.length - 1];
  return {
    items: shown.map((row) => {
      const names = goods.get(String(row.id)) ?? [];
      return {
        id: String(row.id),
        type: String(row.type) as ReturnSourceType,
        number: text(row.number),
        billNo: text(row.bill_no),
        supplierName: text(row.supplier_name),
        postingDate: dateText(row.posting_date),
        items: names.slice(0, NAMED),
        more: Math.max(names.length - NAMED, 0),
      };
    }),
    next:
      found.length > input.pageSize && last
        ? `${String(last.type)}:${String(last.id)}`
        : null,
  };
}
