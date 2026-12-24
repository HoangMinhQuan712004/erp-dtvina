import type { DatabaseConnection } from '@nocobase/db';

import { numberOf } from '../accounting/posting-math.js';
import { dateText, text } from '../accounting/records.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { SOURCE_STATUSES } from './return-note.js';

/**
 * "Trả lại hàng bán": the return notes and the return invoices in one list, drafts first then newest. The page and its Excel
 * export read the same thing: only what the person's data scope opens, money left out without the price fields.
 */

export const SALES_RETURN_TABS = ['all', 'draft', 'owed'] as const;
export type SalesReturnTab = (typeof SALES_RETURN_TABS)[number];

export const SALES_RETURN_FILTERS = [
  'customerName',
  'date',
  'number',
  'returnReason',
] as const;

export const SALES_RETURN_OPS = [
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

export interface SalesReturnCondition {
  readonly field: (typeof SALES_RETURN_FILTERS)[number];
  readonly op: (typeof SALES_RETURN_OPS)[number];
  readonly value?: string | undefined;
}

type Key = 'deliveryNote' | 'salesInvoice';
type Row = Record<string, unknown>;

export interface SalesReturnRow {
  readonly id: string;
  readonly type: Key;
  readonly number: string | null;
  readonly status: string | null;
  readonly customerName: string | null;
  readonly date: string | null;
  readonly returnKind: string;
  readonly returnReason: string | null;
  readonly source: string | null;
  readonly grandTotal?: number;
  readonly refundDue?: number;
}

export interface SalesReturnListInput {
  readonly tab?: SalesReturnTab | undefined;
  readonly search?: string | undefined;
  readonly conditions?: readonly SalesReturnCondition[] | undefined;
  readonly includeCancelled?: boolean | undefined;
  /** Only the returns of one delivery note or sales invoice. */
  readonly of?: string | undefined;
  readonly ids?: readonly string[] | undefined;
  readonly page: number;
  readonly pageSize: number;
}

export interface SalesReturnAccess {
  readonly may: Readonly<Record<Key, boolean>>;
  readonly money: Readonly<Record<Key, boolean>>;
}

/** Which of the two types the person reads, and whose money (the "Giá" group). */
export async function salesReturnAccess(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
): Promise<SalesReturnAccess> {
  const may = { deliveryNote: false, salesInvoice: false };
  const money = { deliveryNote: false, salesInvoice: false };
  for (const key of ['deliveryNote', 'salesInvoice'] as const) {
    const type = registry.get(key);
    if (!type) continue;
    may[key] = (await documents.roleScope(caller, type, 'view')) !== false;
    money[key] =
      (await documents.groupLevels(caller, type)).get('price') !== 'hidden';
  }
  return { may, money };
}

function holds(row: Row, { field, op, value }: SalesReturnCondition): boolean {
  const raw =
    field === 'date'
      ? (dateText(row.postingDate) ?? '')
      : (text(row[field]) ?? '');
  if (op === 'empty') return raw === '';
  if (op === 'notEmpty') return raw !== '';
  const have = raw.toLocaleLowerCase('vi');
  const want = (value ?? '').toLocaleLowerCase('vi');
  if (op === 'contains') return have.includes(want);
  if (op === 'eq') return have === want;
  if (op === 'ne') return have !== want;
  if (op === 'gt') return have > want;
  if (op === 'gte') return have >= want;
  if (op === 'lt') return have < want;
  return have <= want;
}

export async function listSalesReturns(
  connection: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  access: SalesReturnAccess,
  input: SalesReturnListInput,
): Promise<{ total: number; rows: SalesReturnRow[] }> {
  const tab = input.tab ?? 'all';
  const words = input.search?.trim().toLocaleLowerCase('vi') ?? '';
  const wanted = input.ids ? new Set(input.ids) : null;
  // The person's data scope holds here too: only the ids of the returns they may open are counted and paged.
  const pick = async (key: Key, table: 'deliveryNotes' | 'salesInvoices') => {
    // Only an invoice leaves money owed back.
    if (!access.may[key] || (tab === 'owed' && key === 'deliveryNote'))
      return [];
    let query = connection.query.selectFrom(table).where('isReturn', '=', true);
    if (!input.includeCancelled)
      query = query.where('status', '<>', 'cancelled');
    if (tab === 'draft') query = query.where('status', '=', 'draft');
    if (input.of) query = query.where('returnAgainst', '=', input.of);
    if (tab === 'owed') query = query.where('outstandingAmount', '<', 0);
    const found = (
      await query
        .select([
          'id',
          'status',
          'postingDate',
          'number',
          'customerName',
          'returnReason',
        ])
        .execute<Row>()
    ).filter(
      (row) =>
        (!wanted || wanted.has(String(row.id))) &&
        (!words ||
          [row.number, row.customerName].some((one) =>
            (text(one) ?? '').toLocaleLowerCase('vi').includes(words),
          )) &&
        (input.conditions ?? []).every((one) => holds(row, one)),
    );
    const mine = await documents.viewable(
      caller,
      key,
      found.map((row) => String(row.id)),
    );
    return found
      .filter((row) => mine.has(String(row.id)))
      .map((row) => ({ row, type: key }));
  };
  const all = [
    ...(await pick('deliveryNote', 'deliveryNotes')),
    ...(await pick('salesInvoice', 'salesInvoices')),
  ].sort((a, b) => {
    const draft =
      Number(b.row.status === 'draft') - Number(a.row.status === 'draft');
    if (draft) return draft;
    const day = String(dateText(b.row.postingDate) ?? '').localeCompare(
      String(dateText(a.row.postingDate) ?? ''),
    );
    return day || String(b.row.id).localeCompare(String(a.row.id));
  });
  const paged = all.slice(
    (input.page - 1) * input.pageSize,
    input.page * input.pageSize,
  );
  const full = new Map<string, Row>();
  for (const [type, table] of [
    ['deliveryNote', 'deliveryNotes'],
    ['salesInvoice', 'salesInvoices'],
  ] as const) {
    const ids = paged
      .filter((one) => one.type === type)
      .map((one) => String(one.row.id));
    if (!ids.length) continue;
    for (const row of await connection.query
      .selectFrom(table)
      .selectAll()
      .where('id', 'in', ids)
      .execute<Row>())
      full.set(String(row.id), row);
  }
  // A note made with a return invoice carries no money of its own here: one return is one sum (return-pair.ts).
  const paired = new Set<string>();
  const noteIds = paged
    .filter((one) => one.type === 'deliveryNote')
    .map((one) => String(one.row.id));
  if (noteIds.length && access.money.salesInvoice)
    for (const row of await connection.query
      .selectFrom('deliveryNoteItems')
      .innerJoin(
        'salesInvoices',
        'salesInvoices.id',
        'deliveryNoteItems.againstSalesInvoice',
      )
      .select(['deliveryNoteItems.documentId as id'])
      .where('deliveryNoteItems.documentId', 'in', noteIds)
      .where('salesInvoices.isReturn', '=', true)
      .where('salesInvoices.status', 'in', [...SOURCE_STATUSES])
      .execute<Row>())
      paired.add(String(row.id));
  return {
    total: all.length,
    rows: paged.map(({ row: brief, type }) => {
      const row = full.get(String(brief.id))!;
      const prices = access.money[type] && !paired.has(String(row.id));
      return {
        id: String(row.id),
        type,
        number: text(row.number),
        status: text(row.status),
        customerName: text(row.customerName),
        date: dateText(row.postingDate),
        returnKind: text(row.returnKind) ?? 'goods',
        returnReason: text(row.returnReason),
        source: text(row.returnAgainst),
        ...(prices
          ? {
              grandTotal: numberOf(row.grandTotal),
              refundDue:
                type === 'salesInvoice'
                  ? Math.max(-numberOf(row.outstandingAmount), 0)
                  : 0,
            }
          : {}),
      };
    }),
  };
}
