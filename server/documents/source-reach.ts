import type { DatabaseConnection } from '@nocobase/db';

import { text } from '../accounting/records.js';
import type { DocumentRegistry, DocumentType } from './registry.js';
import type { DocumentCaller, DocumentService } from './service.js';
import { DocumentError } from './values.js';

/**
 * What a document names by id as its source (the order a delivery is made of, the receipt an invoice bills, the lines of
 * either) must be something the person may open: the view scope of their roles, or the automatic one (the work given to
 * them on the source, an approval they hold: `server/assignment/viewers.ts`). One check for every type, on create and on
 * update, told by the names of the fields a type declares. A source out of reach answers as one that does not exist, the
 * way the draft routes answer.
 *
 * It runs before the write transaction: the view scope is read through the root connection, which waits forever inside a
 * transaction on SQLite.
 */

/** Fields that name a whole document, and the type each names. */
const DOCUMENTS: Readonly<Record<string, string>> = {
  quotation: 'quotation',
  salesOrder: 'salesOrder',
  salesOrderId: 'salesOrder',
  againstSalesOrder: 'salesOrder',
  deliveryNote: 'deliveryNote',
  salesInvoice: 'salesInvoice',
  againstSalesInvoice: 'salesInvoice',
  materialRequest: 'materialRequest',
  requestForQuotation: 'requestForQuotation',
  supplierQuotation: 'supplierQuotation',
  purchaseOrder: 'purchaseOrder',
  purchaseReceipt: 'purchaseReceipt',
  purchaseInvoice: 'purchaseInvoice',
  workOrder: 'workOrder',
  workOrderId: 'workOrder',
  jobCard: 'jobCard',
  jobCardId: 'jobCard',
};

/** Fields that name one line of a document: the line's table says which document. */
const LINES: Readonly<Record<string, string>> = {
  quotationItem: 'quotation',
  salesOrderItem: 'salesOrder',
  soDetail: 'salesOrder',
  deliveryNoteItem: 'deliveryNote',
  dnDetail: 'deliveryNote',
  salesInvoiceItem: 'salesInvoice',
  siDetail: 'salesInvoice',
  materialRequestItem: 'materialRequest',
  requestForQuotationItem: 'requestForQuotation',
  supplierQuotationItem: 'supplierQuotation',
  purchaseOrderItem: 'purchaseOrder',
  purchaseReceiptItem: 'purchaseReceipt',
  purchaseInvoiceItem: 'purchaseInvoice',
};

/** A field whose type is said by another field of the same line. */
const TYPED: Readonly<Record<string, string>> = { receiptId: 'receiptType' };

/** A field that names a document, or a line, of the record's own type. */
const OWN = 'returnAgainst';
const OWN_LINE = 'returnAgainstItem';

interface Pointer {
  readonly field: string;
  readonly target?: string;
  readonly typeField?: string;
  readonly line: boolean;
}

function pointersOf(
  type: DocumentType,
  fields: Readonly<Record<string, unknown>>,
): Pointer[] {
  return Object.keys(fields).flatMap((field): Pointer[] => {
    if (field === OWN) return [{ field, target: type.key, line: false }];
    if (field === OWN_LINE) return [{ field, target: type.key, line: true }];
    if (TYPED[field]) return [{ field, typeField: TYPED[field], line: false }];
    if (DOCUMENTS[field])
      return [{ field, target: DOCUMENTS[field], line: false }];
    if (LINES[field]) return [{ field, target: LINES[field], line: true }];
    return [];
  });
}

interface Named {
  readonly target: string;
  readonly id: string;
  readonly line: boolean;
  readonly path: string;
}

type Row = Readonly<Record<string, unknown>>;

function namedBy(
  pointers: readonly Pointer[],
  row: Row,
  path: (field: string) => string,
): Named[] {
  return pointers.flatMap((pointer) => {
    const id = text(row[pointer.field]);
    const target =
      pointer.target ?? text(row[pointer.typeField ?? '']) ?? undefined;
    return id && target
      ? [{ target, id, line: pointer.line, path: path(pointer.field) }]
      : [];
  });
}

const itemsTable = (type: DocumentType): string | undefined =>
  type.lines.find((line) => line.key === 'items')?.collection;

/** The money side whose price a confirmed line cannot go without, per type that moves goods or bills them. */
const PRICED_TYPES: Readonly<Record<string, 'price' | 'cost'>> = {
  quotation: 'price',
  salesOrder: 'price',
  deliveryNote: 'price',
  salesInvoice: 'price',
  purchaseOrder: 'cost',
  purchaseReceipt: 'cost',
  purchaseInvoice: 'cost',
};

export const pricedSide = (typeKey: string): 'price' | 'cost' | undefined =>
  PRICED_TYPES[typeKey];

/** The papers that are not sent or confirmed with a line of no price, whoever does it (#287, #288). */
const MUST_PRICE: ReadonlySet<string> = new Set([
  'quotation',
  'salesOrder',
  'salesInvoice',
  'purchaseOrder',
  'purchaseInvoice',
]);

export const mustPrice = (typeKey: string): boolean => MUST_PRICE.has(typeKey);

/** A price before the discount: goods given away carry their price and a discount of all of it. */
const priced = (row: Row): boolean =>
  Number(row.rate ?? 0) !== 0 ||
  (Number(row.priceListRate ?? 0) > 0 &&
    (Number(row.discountPercentage ?? 0) >= 100 ||
      Number(row.discountAmount ?? 0) >= Number(row.priceListRate)));

/**
 * The lines of a paper that carry no price, by their place in the form. A return, an opening balance, a free item and a
 * line taken from a confirmed paper that already had no price are let through, so work begun before is not stuck.
 */
export async function zeroPriceLines(
  connection: DatabaseConnection,
  type: DocumentType,
  registry: DocumentRegistry,
  id: string,
): Promise<readonly { readonly index: number; readonly name: string }[]> {
  const table = type.lines.find((line) => line.key === 'items');
  if (!table || !('rate' in table.fields)) return [];
  const head = await connection.query
    .selectFrom(type.collection)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  if (!head || Number(head.isReturn) || Number(head.isOpening)) return [];
  const pointers = pointersOf(type, table.fields).filter(
    (pointer) => pointer.line,
  );
  const rows = await connection.query
    .selectFrom(table.collection)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Record<string, unknown>>();
  const bare: { index: number; name: string }[] = [];
  for (const [index, row] of rows.entries()) {
    if (priced(row) || Number(row.isFreeItem)) continue;
    let inherited = false;
    for (const one of namedBy(pointers, row, (field) => field)) {
      const source = registry.get(one.target);
      const from = source && pricedSide(source.key) && itemsTable(source);
      if (!from) continue;
      const taken = await connection.query
        .selectFrom(from)
        .selectAll()
        .where('id', '=', one.id)
        .executeTakeFirst<Record<string, unknown>>();
      inherited ||= Boolean(taken) && !priced(taken as Row);
    }
    if (!inherited)
      bare.push({
        index,
        name: text(row.itemName) ?? text(row.itemCode) ?? '',
      });
  }
  return bare;
}

/** The refusal of lines with no price (#287): who does not see prices is told nothing about them. */
export function priceRefusal(
  bare: readonly { readonly index: number; readonly name: string }[],
  sees: boolean,
): DocumentError {
  const field = `lines.items.${bare[0].index}.rate`;
  if (!sees)
    return new DocumentError(
      'DOCUMENT_PRICE_MISSING',
      'Some goods have no price yet: someone who sees prices must enter it.',
      field,
    );
  const names = bare.slice(0, 3).map((line) => line.name);
  const items = names.join(', ');
  const more = bare.length - names.length;
  return new DocumentError(
    'DOCUMENT_PRICE_ZERO',
    `${items} has no unit price: goods given away keep their price with a discount of 100%.`,
    field,
    undefined,
    { items, ...(more ? { more, context: 'more' } : {}) },
  );
}

/**
 * "Sửa số lượng, giá" of an approved order: a line added, or one that had a price, may not end without one. A line that
 * already had none and keeps none does not stop the others being corrected.
 */
export function assertStillPriced(
  after: readonly Row[],
  before: (index: number) => Row | undefined,
  sees: boolean,
): void {
  const bare = after.flatMap((row, index) => {
    const kept = before(index);
    return !priced(row) && !Number(row.isFreeItem) && (!kept || priced(kept))
      ? [{ index, name: text(row.itemName) ?? text(row.itemCode) ?? '' }]
      : [];
  });
  if (bare.length) throw priceRefusal(bare, sees);
}

/**
 * The first line of a document that has no price and took none from anywhere: it names no source line, is not a free item
 * and its rate is 0. Answers the item's name.
 */
export async function unpricedLine(
  connection: DatabaseConnection,
  type: DocumentType,
  id: string,
): Promise<string | undefined> {
  const table = type.lines.find((line) => line.key === 'items');
  if (!table || !('rate' in table.fields)) return undefined;
  const pointers = pointersOf(type, table.fields);
  const rows = await connection.query
    .selectFrom(table.collection)
    .selectAll()
    .where('documentId', '=', id)
    .execute<Record<string, unknown>>();
  const bare = rows.find(
    (row) =>
      !Number(row.rate ?? 0) &&
      !row.isFreeItem &&
      !namedBy(pointers, row, (field) => field).length,
  );
  return bare ? (text(bare.itemName) ?? text(bare.itemCode) ?? '') : undefined;
}

export async function assertSourcesInReach(
  deps: {
    readonly documents: DocumentService;
    readonly registry: DocumentRegistry;
    readonly connection: DatabaseConnection;
  },
  type: DocumentType,
  caller: DocumentCaller,
  input: {
    /** The record being changed: what it already names was chosen by someone who could. */
    readonly id?: string;
    readonly values?: Row;
    readonly lines?: Readonly<
      Record<string, readonly { readonly values: Row }[] | undefined>
    >;
  },
): Promise<void> {
  const head = pointersOf(type, type.fields);
  const tables = type.lines
    .map((table) => ({ table, pointers: pointersOf(type, table.fields) }))
    .filter((entry) => entry.pointers.length);
  if (!head.length && !tables.length) return;

  const named = [
    ...namedBy(head, input.values ?? {}, (field) => field),
    ...tables.flatMap(({ table, pointers }) =>
      (input.lines?.[table.key] ?? []).flatMap((row, at) =>
        namedBy(
          pointers,
          row.values,
          (field) => `lines.${table.key}.${at}.${field}`,
        ),
      ),
    ),
  ];
  if (!named.length) return;

  const { documents, registry, connection } = deps;
  // Only a type the person does not see all of needs looking at.
  const scoped = new Map<string, DocumentType>();
  for (const target of new Set(named.map((one) => one.target))) {
    const found = registry.get(target);
    if (
      found?.kind === 'document' &&
      (await documents.roleScope(caller, found, 'view')) !== true
    )
      scoped.set(target, found);
  }
  const checked = named.filter((one) => scoped.has(one.target));
  if (!checked.length) return;

  const kept = new Set<string>();
  if (input.id) {
    const stored = await connection.query
      .selectFrom(type.collection)
      .selectAll()
      .where('id', '=', input.id)
      .executeTakeFirst<Record<string, unknown>>();
    for (const one of namedBy(head, stored ?? {}, () => '')) kept.add(one.id);
    for (const { table, pointers } of tables)
      for (const row of await connection.query
        .selectFrom(table.collection)
        .selectAll()
        .where('documentId', '=', input.id)
        .execute<Record<string, unknown>>())
        for (const one of namedBy(pointers, row, () => '')) kept.add(one.id);
  }
  const fresh = checked.filter((one) => !kept.has(one.id));

  for (const [target, source] of scoped) {
    const mine = fresh.filter((one) => one.target === target);
    if (!mine.length) continue;
    const lineIds = mine.flatMap((one) => (one.line ? [one.id] : []));
    const owners = new Map<string, string>();
    const table = itemsTable(source);
    if (lineIds.length && table)
      for (const row of await connection.query
        .selectFrom(table)
        .select(['id', 'documentId'])
        .where('id', 'in', lineIds)
        .execute<Record<string, unknown>>())
        owners.set(String(row.id), String(row.documentId));
    const documentOf = (one: Named): string =>
      one.line ? (owners.get(one.id) ?? '') : one.id;
    const ids = [...new Set(mine.map(documentOf).filter(Boolean))];
    const seen = new Set<string>();
    for (let at = 0; at < ids.length; at += 100) {
      const found = await documents.list(
        caller,
        target,
        { ids: ids.slice(at, at + 100), limit: 100 },
        { idsOnly: true },
      );
      for (const item of found.items) seen.add(String(item.id));
    }
    const hidden = mine.find((one) => !seen.has(documentOf(one)));
    if (hidden)
      throw new DocumentError(
        'SOURCE_NOT_FOUND',
        `Source ${target} ${hidden.id} was not found.`,
        hidden.path,
      );
  }
}

/** What a person types to price a line; everything else of a money group is worked out. */
const PRICE_INPUTS = [
  'rate',
  'priceListRate',
  'discountPercentage',
  'discountAmount',
];

interface LineRow {
  readonly values: Readonly<Record<string, unknown>>;
}

/**
 * The lines a person who may not write the money creates (H1): what they sent of it is gone, and a line made of another
 * takes that line's price (same unit). What no source says is left to the price list of the type's own rules.
 */
export async function pricesOfSources<
  T extends { readonly lines: Readonly<Record<string, readonly LineRow[]>> },
>(
  deps: {
    readonly registry: DocumentRegistry;
    readonly connection: DatabaseConnection;
  },
  type: DocumentType,
  prepared: T,
): Promise<T> {
  const rows = prepared.lines.items;
  const table = type.lines.find((line) => line.key === 'items');
  if (!rows?.length || !table) return prepared;
  const pointers = pointersOf(type, table.fields).filter(
    (pointer) => pointer.line && pointer.target,
  );
  const wanted = new Map<string, Set<string>>();
  for (const row of rows)
    for (const one of namedBy(pointers, row.values, () => ''))
      wanted.set(one.target, (wanted.get(one.target) ?? new Set()).add(one.id));
  if (!wanted.size) return prepared;
  const sources = new Map<string, Record<string, unknown>>();
  for (const [target, ids] of wanted) {
    const source = deps.registry.get(target);
    const collection = source && itemsTable(source);
    if (!collection) continue;
    for (const row of await deps.connection.query
      .selectFrom(collection)
      .selectAll()
      .where('id', 'in', [...ids])
      .execute<Record<string, unknown>>())
      sources.set(String(row.id), row);
  }
  return {
    ...prepared,
    lines: {
      ...prepared.lines,
      items: rows.map((row) => {
        // A return takes the price of the line it gives back, ahead of the order behind it.
        const found = namedBy(pointers, row.values, (field) => field)
          .sort(
            (a, b) => Number(b.path === OWN_LINE) - Number(a.path === OWN_LINE),
          )
          .map((one) => sources.get(one.id))
          .find(Boolean);
        if (!found) return row;
        if (row.values.uom && found.uom && row.values.uom !== found.uom)
          return row;
        const taken = PRICE_INPUTS.filter(
          (name) =>
            name in table.fields &&
            row.values[name] === undefined &&
            found[name] !== null &&
            found[name] !== undefined,
        ).map((name) => [name, Number(found[name])] as const);
        return taken.length
          ? { ...row, values: { ...row.values, ...Object.fromEntries(taken) } }
          : row;
      }),
    },
  };
}
