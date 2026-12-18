import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRegistry } from '../documents/registry.js';
import { text } from '../accounting/records.js';
import type { DocumentReach, DocumentService } from '../documents/service.js';
import { DocumentError } from '../documents/values.js';
import type { Row } from './shared.js';

/**
 * What a document of buying names by id (the receipt a cost is shared into, the invoice a charge comes from, the receipt an
 * invoice or a return is made of, the order a receipt or an invoice is made of) must be something the person may read. Checked before the write transaction: the record
 * scope is read through the root connection, which waits forever inside a transaction on SQLite. A record outside the scope
 * answers as one that does not exist.
 */

type Target = 'purchaseReceipt' | 'purchaseInvoice' | 'purchaseOrder';

/** A field that names a whole document, or one of its lines (then `table` finds the document). */
interface Pointer {
  readonly field: string;
  /** The document type it points into; absent when `typeField` says. */
  readonly type?: Target;
  readonly typeField?: string;
  readonly table?: string;
}

const ITEM_TABLES: Readonly<Record<Target, string>> = {
  purchaseReceipt: 'purchaseReceiptItems',
  purchaseInvoice: 'purchaseInvoiceItems',
  purchaseOrder: 'purchaseOrderItems',
};

interface Spec {
  /** The collection of the document, to leave alone what it already names. */
  readonly collection: string;
  readonly head: readonly Pointer[];
  /** By line key, with the collection of the lines. */
  readonly lines: Readonly<
    Record<
      string,
      { readonly table: string; readonly pointers: readonly Pointer[] }
    >
  >;
}

const line = (field: string, type: Target): Pointer => ({
  field,
  type,
  table: ITEM_TABLES[type],
});

/** The order a receipt or invoice line is made of, and its line. */
const ORDER_LINKS: readonly Pointer[] = [
  { field: 'purchaseOrder', type: 'purchaseOrder' },
  line('purchaseOrderItem', 'purchaseOrder'),
];

export const REACH_SPECS: Readonly<Record<string, Spec>> = {
  landedCostVoucher: {
    collection: 'landedCostVouchers',
    head: [],
    lines: {
      receipts: {
        table: 'landedCostReceipts',
        pointers: [{ field: 'receiptId', typeField: 'receiptType' }],
      },
      charges: {
        table: 'landedCostCharges',
        pointers: [
          { field: 'purchaseInvoice', type: 'purchaseInvoice' },
          line('purchaseInvoiceItem', 'purchaseInvoice'),
        ],
      },
    },
  },
  purchaseReceipt: {
    collection: 'purchaseReceipts',
    head: [{ field: 'returnAgainst', type: 'purchaseReceipt' }],
    lines: {
      items: {
        table: 'purchaseReceiptItems',
        pointers: [
          line('returnAgainstItem', 'purchaseReceipt'),
          line('purchaseInvoiceItem', 'purchaseInvoice'),
          ...ORDER_LINKS,
        ],
      },
    },
  },
  purchaseInvoice: {
    collection: 'purchaseInvoices',
    head: [{ field: 'returnAgainst', type: 'purchaseInvoice' }],
    lines: {
      items: {
        table: 'purchaseInvoiceItems',
        pointers: [
          line('returnAgainstItem', 'purchaseInvoice'),
          { field: 'purchaseReceipt', type: 'purchaseReceipt' },
          line('purchaseReceiptItem', 'purchaseReceipt'),
          ...ORDER_LINKS,
        ],
      },
    },
  },
};

interface Named {
  readonly target: Target;
  readonly id: string;
  readonly table?: string;
  readonly path: string;
}

function namedBy(
  pointers: readonly Pointer[],
  row: Readonly<Record<string, unknown>>,
  path: (field: string) => string,
): Named[] {
  return pointers.flatMap((pointer) => {
    const id = text(row[pointer.field]);
    const target =
      pointer.type ??
      (text(row[pointer.typeField ?? '']) as Target | null) ??
      undefined;
    if (!id || !target || !(target in ITEM_TABLES)) return [];
    return [{ target, id, table: pointer.table, path: path(pointer.field) }];
  });
}

export function buyingReach(
  typeKey: keyof typeof REACH_SPECS,
  deps: {
    readonly documents: () => DocumentService;
    readonly registry: DocumentRegistry;
    readonly connection: () => DatabaseConnection;
  },
): DocumentReach {
  const spec = REACH_SPECS[typeKey];
  return async (caller, { id, values, lines }) => {
    const named = [
      ...namedBy(spec.head, values, (field) => field),
      ...Object.entries(spec.lines).flatMap(([key, one]) =>
        (lines?.[key] ?? []).flatMap((row, at) =>
          namedBy(
            one.pointers,
            row.values,
            (field) => `lines.${key}.${at}.${field}`,
          ),
        ),
      ),
    ];
    if (!named.length) return;
    const documents = deps.documents();
    const scoped = new Map<Target, boolean>();
    for (const target of new Set(named.map((one) => one.target))) {
      const type = deps.registry.get(target);
      scoped.set(
        target,
        !!type && (await documents.roleScope(caller, type, 'view')) !== true,
      );
    }
    const checked = named.filter((one) => scoped.get(one.target));
    if (!checked.length) return;
    const connection = deps.connection();

    // What the record already names was chosen by someone who could: an edit that sends it back is not a new link.
    const kept = new Set<string>();
    if (id) {
      const head = await connection.query
        .selectFrom(spec.collection)
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst<Row>();
      for (const one of namedBy(spec.head, head ?? {}, () => ''))
        kept.add(one.id);
      for (const one of Object.values(spec.lines)) {
        const rows = await connection.query
          .selectFrom(one.table)
          .selectAll()
          .where('documentId', '=', id)
          .execute<Row>();
        for (const row of rows)
          for (const found of namedBy(one.pointers, row, () => ''))
            kept.add(found.id);
      }
    }
    const fresh = checked.filter((one) => !kept.has(one.id));

    for (const target of new Set(fresh.map((one) => one.target))) {
      const mine = fresh.filter((one) => one.target === target);
      // A line id names its document.
      const lineIds = mine.flatMap((one) => (one.table ? [one.id] : []));
      const owners = new Map<string, string>();
      if (lineIds.length)
        for (const row of await connection.query
          .selectFrom(ITEM_TABLES[target])
          .select(['id', 'documentId'])
          .where('id', 'in', lineIds)
          .execute<Row>())
          owners.set(String(row.id), String(row.documentId));
      const documentOf = (one: Named): string =>
        one.table ? (owners.get(one.id) ?? '') : one.id;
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
  };
}
