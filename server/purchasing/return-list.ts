import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { debtFigures } from '../accounting/debt-currency.js';
import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { Visible } from './payables.js';
import { APPROVED_STATUSES } from './returns.js';
import type { Row } from './shared.js';

/**
 * "Trả lại hàng mua": every return, of receipts and of invoices, in one list. Money is left out for a person who sees no
 * prices.
 */

export const RETURN_TABS = ['all', 'draft', 'awaiting', 'owed'] as const;
export type ReturnTab = (typeof RETURN_TABS)[number];

export const RETURN_FILTERS = {
  supplierName: 'r.supplier_name',
  date: 'r.posting_date',
  number: 'r.number',
  returnDocumentNo: 'r.return_document_no',
} as const;

export const RETURN_OPS = [
  'contains',
  'eq',
  'ne',
  'gt',
  'gte',
  'lt',
  'lte',
  'empty',
  'notEmpty',
] as const;

export interface ReturnCondition {
  readonly field: keyof typeof RETURN_FILTERS;
  readonly op: (typeof RETURN_OPS)[number];
  readonly value?: string | undefined;
}

export interface ReturnRow {
  readonly id: string;
  readonly type: 'purchaseReceipt' | 'purchaseInvoice';
  readonly number: string | null;
  readonly supplierName: string | null;
  readonly status:
    | 'draft'
    | 'review'
    | 'returned'
    | 'confirmed'
    | 'awaitingAdjustment'
    | 'cancelled';
  readonly date: string | null;
  readonly returnDocumentNo: string | null;
  readonly source: { readonly id: string; readonly number: string | null };
  readonly currency: string | null;
  /** Positive; absent without the right to see prices. */
  readonly amount?: number;
}

export interface ReturnListInput {
  readonly visible: Visible;
  readonly prices: boolean;
  readonly tab: ReturnTab;
  readonly search?: string | undefined;
  readonly conditions?: readonly ReturnCondition[];
  readonly includeCancelled?: boolean;
  /** Only the returns of one record: of this receipt or invoice, or of goods bought on this order. */
  readonly of?: string | undefined;
  readonly page: number;
  readonly pageSize: number;
}

const likeOf = (words: string): string =>
  `%${words.toLocaleLowerCase('vi').replace(/[\\%_]/gu, '\\$&')}%`;

function where(
  knex: Knex,
  query: Knex.QueryBuilder,
  { field, op, value }: ReturnCondition,
): void {
  // One of the fixed names above, never anything the request sent.
  const column = RETURN_FILTERS[field];
  const one = value ?? '';
  if (op === 'empty') void query.whereRaw(`${column} is null`);
  else if (op === 'notEmpty') void query.whereRaw(`${column} is not null`);
  else if (op === 'contains')
    void query.where(
      knex.raw(`lower(${column}) like ? escape '\\'`, [likeOf(one)]),
    );
  else {
    const sign = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };
    void query.whereRaw(`${column} ${sign[op]} ?`, [one]);
  }
}

function union(knex: Knex, visible: Visible, of?: string): Knex.QueryBuilder {
  const part = (type: ReturnRow['type'], table: string): Knex.QueryBuilder => {
    const invoice = type === 'purchaseInvoice';
    const approved = `status in (${APPROVED_STATUSES.map(() => '?').join(', ')})`;
    const query = knex(table)
      .where('is_return', true)
      .select(
        knex.raw('? as type', [type]),
        'id',
        'number',
        // Once: PostgreSQL refuses an outer `r.supplier` when the union names two columns `supplier` (SQLite takes the first).
        'supplier',
        'supplier_name',
        'status',
        'posting_date',
        'created_at',
        'return_document_no',
        'return_against',
        'grand_total',
        'currency',
        // The supplier's adjustment invoice is awaited: the booking of the return holds tax with no day yet.
        invoice
          ? knex.raw(
              `case when ${approved} and return_booking like ? then 1 else 0 end as awaiting`,
              [...APPROVED_STATUSES, '%"tax":{"date":null,"parts":[{%'],
            )
          : knex.raw('0 as awaiting'),
        invoice
          ? knex.raw(
              `case when ${approved} and outstanding_amount < 0 then 1 else 0 end as owed`,
              [...APPROVED_STATUSES],
            )
          : knex.raw('0 as owed'),
      );
    // A credit note accounting wrote takes no goods back: it is not a return of this list.
    if (invoice)
      void query.whereExists(
        knex('purchase_invoice_items')
          .select(knex.raw('1'))
          .whereRaw('purchase_invoice_items.document_id = purchase_invoices.id')
          .whereNotNull('purchase_invoice_items.return_against_item'),
      );
    const own = visible[type];
    if (own !== true) void query.whereIn('id', [...own]);
    if (of) {
      const items = invoice
        ? 'purchase_invoice_items'
        : 'purchase_receipt_items';
      void query.where((inner) => {
        void inner
          .where('return_against', of)
          .orWhereIn(
            'id',
            knex(items).select('document_id').where('purchase_order', of),
          );
      });
    }
    return query;
  };
  return knex.from(
    knex
      .unionAll([
        part('purchaseReceipt', 'purchase_receipts'),
        part('purchaseInvoice', 'purchase_invoices'),
      ])
      .as('r'),
  );
}

/**
 * The returns the supplier owes money back on. A return netted against an invoice still owing owes nothing back: the
 * column of the document says so only for the ledger, so each one it names is asked how much the supplier truly owes.
 * `base` is in the company's currency, positive.
 */
export async function owedReturns(
  connection: DatabaseConnection,
  visible: Visible,
  of?: string,
): Promise<{ id: string; supplier: string; base: number }[]> {
  const knex = await connection.client<Knex>();
  const candidates: Row[] = await union(knex, visible, of)
    .whereNot('r.status', 'cancelled')
    .where('r.owed', 1)
    .select('r.id', 'r.type', 'r.supplier', 'r.currency');
  const out: { id: string; supplier: string; base: number }[] = [];
  for (const row of candidates) {
    const figures = await debtFigures(connection, {
      type: String(row.type),
      id: String(row.id),
      party: String(row.supplier),
      currency: String(row.currency),
    });
    if (figures.amount < 0)
      out.push({
        id: String(row.id),
        supplier: String(row.supplier),
        base: -figures.base,
      });
  }
  return out;
}

export async function listReturns(
  connection: DatabaseConnection,
  input: ReturnListInput,
): Promise<{
  total: number;
  counts: Record<ReturnTab, number>;
  rows: ReturnRow[];
}> {
  const knex = await connection.client<Knex>();
  const base = (): Knex.QueryBuilder => {
    const query = union(knex, input.visible, input.of);
    if (!input.includeCancelled) void query.whereNot('r.status', 'cancelled');
    for (const one of input.conditions ?? []) where(knex, query, one);
    const words = input.search?.trim();
    if (words)
      void query.where((inner) => {
        for (const column of [
          'r.number',
          'r.supplier_name',
          'r.return_document_no',
        ])
          void inner.orWhereRaw(`lower(${column}) like ? escape '\\'`, [
            likeOf(words),
          ]);
      });
    return query;
  };
  const owedIds = new Set(
    (await owedReturns(connection, input.visible, input.of)).map(
      (one) => one.id,
    ),
  );
  const tabbed = (query: Knex.QueryBuilder, tab: ReturnTab) => {
    if (tab === 'draft') void query.where('r.status', 'draft');
    if (tab === 'awaiting') void query.where('r.awaiting', 1);
    if (tab === 'owed')
      void (owedIds.size
        ? query.whereIn('r.id', [...owedIds])
        : query.whereRaw('1 = 0'));
    return query;
  };
  const counts = {} as Record<ReturnTab, number>;
  for (const tab of RETURN_TABS) {
    const [row]: Row[] = await tabbed(base(), tab).count({ n: '*' });
    counts[tab] = numberOf(row?.n);
  }
  const found: Row[] = await tabbed(base(), input.tab)
    .orderByRaw(`CASE WHEN r.status = 'draft' THEN 0 ELSE 1 END`)
    .orderBy('r.posting_date', 'desc')
    .orderBy('r.created_at', 'desc')
    .orderBy('r.id')
    .limit(input.pageSize)
    .offset((input.page - 1) * input.pageSize)
    .select('r.*');
  const sources = new Map<string, string | null>();
  for (const [type, table] of [
    ['purchaseReceipt', 'purchase_receipts'],
    ['purchaseInvoice', 'purchase_invoices'],
  ] as const) {
    const ids = found
      .filter((row) => row.type === type && row.return_against)
      .map((row) => String(row.return_against));
    if (!ids.length) continue;
    const numbered: Row[] = await knex(table)
      .whereIn('id', ids)
      .select('id', 'number');
    for (const row of numbered) sources.set(String(row.id), text(row.number));
  }
  return {
    total: counts[input.tab],
    counts,
    rows: found.map((row) => ({
      id: String(row.id),
      type: String(row.type) as ReturnRow['type'],
      number: text(row.number),
      supplierName: text(row.supplier_name),
      status:
        row.status === 'draft' ||
        row.status === 'review' ||
        row.status === 'returned'
          ? row.status
          : row.status === 'cancelled'
            ? 'cancelled'
            : numberOf(row.awaiting)
              ? 'awaitingAdjustment'
              : 'confirmed',
      date: dateText(row.posting_date),
      returnDocumentNo: text(row.return_document_no),
      source: {
        id: String(row.return_against),
        number: sources.get(String(row.return_against)) ?? null,
      },
      currency: text(row.currency),
      ...(input.prices ? { amount: -numberOf(row.grand_total) } : {}),
    })),
  };
}
