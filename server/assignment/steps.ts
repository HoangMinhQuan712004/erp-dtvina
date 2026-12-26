/**
 * The work steps the application's own documents hand to the next department (.agents/rules/assignment.md, "Bước việc
 * của các loại chứng từ"), declared here in one place instead of in each module's type file. Each step says how much of
 * its source is done and how much is left, from the columns the module itself already keeps — no second formula — and
 * the work of a source stays open while anything is left.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { shortItems } from '../manufacturing/work-order-products.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag } from '../accounting/records.js';
import {
  docKey,
  parseDocKey,
  type DocumentRegistry,
} from '../documents/registry.js';
import { countedQty } from '../purchasing/receipt.js';
import {
  countedAfterReturns,
  returnedOf,
  returnedOfReceiptLines,
} from '../purchasing/returns.js';
import { billedOfNoteLines } from '../sales/invoice-progress.js';

type Row = Record<string, unknown>;

export interface MeasureLine {
  readonly lineId: string;
  readonly name: string;
  readonly qty: number;
  readonly done: number;
  readonly left: number;
  readonly uomId: string | null;
  /** The goods of the line, for its picture. */
  readonly itemId?: string | null;
}

export interface Measure {
  readonly done: number;
  readonly left: number;
  /** Lines with something to do, done or not; empty for a step counted by documents. */
  readonly lines: readonly MeasureLine[];
}

export interface MeasureContext {
  /** Whether Kho is switched off: nothing is delivered then. */
  readonly stockOff: (tx: DatabaseConnection) => Promise<boolean>;
}

/** What the goods of a paper being typed are, for the whole paper at once (the route preview, before it is saved). */
export interface ItemFacts {
  /** Any goods chosen at all. */
  readonly any: boolean;
  /** At least one that is kept in stock, while Kho is on. */
  readonly stocked: boolean;
  /** At least one the company makes: it has a default, active, approved BOM. */
  readonly made: boolean;
}

async function withDefaultBom(
  tx: DatabaseConnection,
  itemIds: readonly string[],
): Promise<Set<string>> {
  if (!itemIds.length) return new Set();
  const made = await tx.query
    .selectFrom('boms')
    .select(['itemId'])
    .where('itemId', 'in', [...itemIds])
    .where('status', '=', 'approved')
    .where('isActive', '=', true)
    .where('isDefault', '=', true)
    .execute<Row>();
  return new Set(made.map((row) => String(row.itemId)));
}

/** The same rules the `measure`s below read, asked about goods alone. */
export async function itemFacts(
  tx: DatabaseConnection,
  itemIds: readonly string[],
  context: MeasureContext,
): Promise<ItemFacts> {
  const ids = [...new Set(itemIds.filter(Boolean))];
  const [services, made, stockOff] = [
    await servicesOf(
      tx,
      ids.map((itemCode) => ({ itemCode })),
    ),
    await withDefaultBom(tx, ids),
    await context.stockOff(tx),
  ];
  return {
    any: ids.length > 0,
    stocked: !stockOff && ids.some((id) => !services.has(id)),
    made: made.size > 0,
  };
}

export interface WorkStepDeclaration {
  readonly sourceType: string;
  readonly partKey: string;
  readonly targetType: string;
  /** A translation key of the application namespace. */
  readonly title: string;
  readonly splitLines?: boolean;
  /**
   * Whether a source that reached its step can have this work yet. A step with it is made at the step when it already
   * can, else at the first later paper below that source that finds it can.
   */
  readonly ready?: (tx: DatabaseConnection, id: string) => Promise<boolean>;
  /** Whether a source with these header values can ever have this work (the route preview asks before saving). */
  readonly may?: (values: Row) => boolean;
  /** Whether these goods give this work at all; without it, any goods do. The rule of `measure`, without quantities. */
  readonly applies?: (facts: ItemFacts) => boolean;
  readonly measure: (
    tx: DatabaseConnection,
    ids: readonly string[],
    context: MeasureContext,
  ) => Promise<ReadonlyMap<string, Measure>>;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

export const measureOf = (lines: readonly MeasureLine[]): Measure => ({
  done: roundTo(
    lines.reduce((sum, line) => sum + line.done, 0),
    6,
  ),
  left: roundTo(
    lines.reduce((sum, line) => sum + line.left, 0),
    6,
  ),
  lines,
});

const line = (
  row: Row,
  qty: number,
  done: number,
  uom: unknown,
): MeasureLine => ({
  lineId: String(row.id ?? row.lineId),
  name: text(row.itemName) ?? text(row.itemCode) ?? text(row.itemId) ?? '',
  qty: roundTo(qty, 6),
  done: roundTo(done, 6),
  left: roundTo(Math.max(qty - done, 0), 6),
  uomId: text(uom),
  itemId: text(row.itemCode) ?? text(row.itemId),
});

async function rowsOf(
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Row[]> {
  if (!ids.length) return [];
  return tx.query
    .selectFrom(table)
    .selectAll()
    .where('documentId', 'in', [...ids])
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

async function headsOf(
  tx: DatabaseConnection,
  table: string,
  ids: readonly string[],
): Promise<Map<string, Row>> {
  if (!ids.length) return new Map();
  const rows = await tx.query
    .selectFrom(table)
    .selectAll()
    .where('id', 'in', [...ids])
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), row]));
}

/** The items of these lines that are not kept in stock: a service is neither delivered nor received. */
async function servicesOf(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<Set<string>> {
  const ids = [
    ...new Set(rows.map((row) => text(row.itemCode)).filter(Boolean)),
  ] as string[];
  if (!ids.length) return new Set();
  const items = await tx.query
    .selectFrom('items')
    .select(['id', 'isStockItem'])
    .where('id', 'in', ids)
    .execute<Row>();
  return new Set(
    items
      .filter((item) => !flag(item.isStockItem))
      .map((item) => String(item.id)),
  );
}

const byDocument = (
  ids: readonly string[],
  lines: readonly (MeasureLine & { documentId: string })[],
): Map<string, Measure> =>
  new Map(
    ids.map((id) => [
      id,
      measureOf(lines.filter((item) => item.documentId === id)),
    ]),
  );

const tagged = (row: Row, item: MeasureLine) => ({
  ...item,
  documentId: String(row.documentId),
});

export const WORK_STEPS: readonly WorkStepDeclaration[] = [
  {
    sourceType: 'salesOrder',
    partKey: 'deliver',
    targetType: 'deliveryNote',
    title: 'workSteps.tasks.deliver',
    splitLines: true,
    may: (values) => !flag(values.skipDeliveryNote),
    applies: (facts) => facts.stocked,
    measure: async (tx, ids, context) => {
      if (await context.stockOff(tx)) return byDocument(ids, []);
      const heads = await headsOf(tx, 'salesOrders', ids);
      const rows = await rowsOf(tx, 'salesOrderItems', ids);
      const services = await servicesOf(tx, rows);
      return byDocument(
        ids,
        rows
          .filter(
            (row) =>
              !flag(heads.get(String(row.documentId))?.skipDeliveryNote) &&
              !services.has(String(row.itemCode)),
          )
          .map((row) =>
            tagged(
              row,
              line(
                row,
                numberOf(row.qty),
                numberOf(row.deliveredQty),
                row.uomId ?? row.uom,
              ),
            ),
          ),
      );
    },
  },
  {
    sourceType: 'salesOrder',
    partKey: 'produce',
    targetType: 'workOrder',
    title: 'workSteps.tasks.produce',
    applies: (facts) => facts.made,
    // The rule of `workItemsOf(…, forRawMaterial)` (work-order-sales.ts), for a whole page of orders in two
    // statements: every line with a default BOM, with what work orders already took.
    measure: async (tx, ids) => {
      const rows = await rowsOf(tx, 'salesOrderItems', ids);
      const withBom = await withDefaultBom(tx, [
        ...new Set(rows.flatMap((row) => text(row.itemCode) ?? [])),
      ]);
      return byDocument(
        ids,
        rows
          .filter(
            (row) =>
              withBom.has(String(row.itemCode)) && numberOf(row.stockQty) > 0,
          )
          .map((row) =>
            tagged(
              row,
              line(
                row,
                numberOf(row.stockQty),
                numberOf(row.workOrderQty),
                row.stockUom,
              ),
            ),
          ),
      );
    },
  },
  {
    sourceType: 'deliveryNote',
    partKey: 'invoice',
    targetType: 'salesInvoice',
    title: 'workSteps.tasks.salesInvoice',
    may: (values) => !flag(values.isReturn),
    measure: async (tx, ids) => {
      const heads = await headsOf(tx, 'deliveryNotes', ids);
      const billable = await billedOfNoteLines(
        tx,
        ids.filter((id) => !flag(heads.get(id)?.isReturn)),
      );
      return byDocument(
        ids,
        billable.map((item) =>
          tagged(
            item.row,
            line(
              item.row,
              item.qty,
              item.invoiced,
              item.row.uomId ?? item.row.uom,
            ),
          ),
        ),
      );
    },
  },
  ...(
    [
      ['buy', 'purchase', 'purchaseOrder', 'workSteps.tasks.purchaseOrder'],
      ['supply', 'supply', 'stockEntry', 'workSteps.tasks.supply'],
    ] as const
  ).map(([partKey, kind, targetType, title]): WorkStepDeclaration => {
    const serves = (purpose: unknown) =>
      kind === 'purchase'
        ? purpose === 'purchase'
        : purpose === 'transfer' || purpose === 'issue';
    return {
      sourceType: 'materialRequest',
      partKey,
      targetType,
      title,
      splitLines: kind === 'purchase',
      may: (values) => serves(values.purpose),
      measure: async (tx, ids) => {
        const heads = await headsOf(tx, 'materialRequests', ids);
        const rows = await rowsOf(tx, 'materialRequestItems', ids);
        return byDocument(
          ids,
          rows
            .filter((row) => serves(heads.get(String(row.documentId))?.purpose))
            .map((row) =>
              tagged(
                row,
                line(
                  row,
                  numberOf(row.stockQty),
                  numberOf(row.orderedQty),
                  row.stockUom,
                ),
              ),
            ),
        );
      },
    };
  }),
  {
    sourceType: 'purchaseOrder',
    partKey: 'receive',
    targetType: 'purchaseReceipt',
    title: 'workSteps.tasks.receive',
    splitLines: true,
    applies: (facts) => facts.stocked,
    measure: async (tx, ids, context) => {
      if (await context.stockOff(tx)) return byDocument(ids, []);
      const rows = await rowsOf(tx, 'purchaseOrderItems', ids);
      const services = await servicesOf(tx, rows);
      return byDocument(
        ids,
        rows
          .filter((row) => !services.has(String(row.itemCode)))
          .map((row) =>
            tagged(
              row,
              line(
                row,
                numberOf(row.qty),
                numberOf(row.receivedQty),
                row.uomId ?? row.uom,
              ),
            ),
          ),
      );
    },
  },
  // An order of services has nothing to receive: what follows it is its invoice (#277).
  {
    sourceType: 'purchaseOrder',
    partKey: 'invoice',
    targetType: 'purchaseInvoice',
    title: 'workSteps.tasks.purchaseInvoice',
    applies: (facts) => facts.any && !facts.stocked,
    measure: async (tx, ids, context) => {
      const rows = await rowsOf(tx, 'purchaseOrderItems', ids);
      const services = await servicesOf(tx, rows);
      // With stock on, an order that brings any goods gets its invoice from the receipt.
      const goods = (await context.stockOff(tx))
        ? new Set<string>()
        : new Set(
            rows
              .filter((row) => !services.has(String(row.itemCode)))
              .map((row) => String(row.documentId)),
          );
      return byDocument(
        ids,
        rows
          .filter((row) => !goods.has(String(row.documentId)))
          .map((row) =>
            tagged(
              row,
              line(
                row,
                numberOf(row.qty),
                numberOf(row.invoicedQty),
                row.uomId ?? row.uom,
              ),
            ),
          ),
      );
    },
  },
  {
    sourceType: 'purchaseReceipt',
    partKey: 'invoice',
    targetType: 'purchaseInvoice',
    title: 'workSteps.tasks.purchaseInvoice',
    may: (values) => !flag(values.isReturn),
    measure: async (tx, ids) => {
      const heads = await headsOf(tx, 'purchaseReceipts', ids);
      const rows = await rowsOf(tx, 'purchaseReceiptItems', ids);
      const returned = await returnedOfReceiptLines(
        tx,
        rows.map((row) => String(row.id)),
        null,
      );
      return byDocument(
        ids,
        rows
          .filter((row) => !flag(heads.get(String(row.documentId))?.isReturn))
          .map((row) => {
            const factor = numberOf(row.conversionFactor) || 1;
            const left = roundTo(
              countedAfterReturns(
                countedQty(row) * factor,
                returnedOf(returned, String(row.id)),
              ) / factor,
              9,
            );
            return tagged(
              row,
              line(row, left, numberOf(row.invoicedQty), row.uomId ?? row.uom),
            );
          }),
      );
    },
  },
  {
    sourceType: 'workOrder',
    partKey: 'issue',
    targetType: 'manufactureTransfer',
    title: 'workSteps.tasks.issueMaterials',
    may: (values) => !flag(values.skipTransfer),
    measure: async (tx, ids) => {
      const heads = await headsOf(tx, 'workOrders', ids);
      const rows = await rowsOf(tx, 'workOrderItems', ids);
      return byDocument(
        ids,
        rows
          .filter(
            (row) =>
              !flag(heads.get(String(row.documentId))?.skipTransfer) &&
              row.includeItemInManufacturing !== false &&
              row.includeItemInManufacturing !== 0,
          )
          .map((row) =>
            tagged(
              row,
              line(
                { ...row, itemCode: row.itemId },
                numberOf(row.requiredStockQty),
                numberOf(row.transferredQty),
                row.stockUomId,
              ),
            ),
          ),
      );
    },
  },
  {
    sourceType: 'workOrder',
    partKey: 'produced',
    targetType: 'manufactureEntry',
    title: 'workSteps.tasks.manufactureEntry',
    // An order with operations is the workshop's from the moment its first operation has its materials: the same work
    // then opens the job cards, and the goods to bring in once they are all done.
    ready: firstOperationSupplied,
    measure: async (tx, ids) => {
      const heads = await headsOf(tx, 'workOrders', ids);
      const goods = await rowsOf(tx, 'workOrderProducts', ids);
      return new Map(
        ids.map((id) => {
          const head = heads.get(id);
          if (!head) return [id, measureOf([])];
          const own = goods.filter((row) => String(row.documentId) === id);
          if (own.length)
            return [
              id,
              measureOf(
                own.map((row) =>
                  line(
                    {
                      id: row.id,
                      itemName: row.itemName,
                      itemCode: row.itemId,
                    },
                    numberOf(row.qty),
                    numberOf(row.producedQty) + numberOf(row.processLossQty),
                    row.uomId,
                  ),
                ),
              ),
            ];
          const made =
            numberOf(head.producedQty) + numberOf(head.processLossQty);
          return [
            id,
            measureOf([
              line(
                {
                  id: head.id,
                  itemName: shortItems(head.itemName),
                  itemCode: head.itemId,
                },
                numberOf(head.qty),
                made,
                head.stockUomId,
              ),
            ]),
          ];
        }),
      );
    },
  },
];

/** Whether the materials of an order's first operation are out: always so without operations or without a transfer. */
async function firstOperationSupplied(
  tx: DatabaseConnection,
  id: string,
): Promise<boolean> {
  const [first] = await tx.query
    .selectFrom('workOrderOperations')
    .select(['operationId'])
    .where('documentId', '=', id)
    .orderBy('sequence')
    .orderBy('sort')
    .limit(1)
    .execute<Row>();
  if (!first) return true;
  if (flag((await headsOf(tx, 'workOrders', [id])).get(id)?.skipTransfer))
    return true;
  const rows = await rowsOf(tx, 'workOrderItems', [id]);
  return rows.every(
    (row) =>
      row.includeItemInManufacturing === false ||
      row.includeItemInManufacturing === 0 ||
      // A material of a later operation is not waited for.
      (text(row.operationId) !== null &&
        row.operationId !== first.operationId) ||
      numberOf(row.transferredQty) >= numberOf(row.requiredStockQty) - 1e-6,
  );
}

/** The fields, on a header or a line, by which a document names a source it was made from without a chain link. */
const REFERENCES: Readonly<Record<string, readonly string[]>> = {
  salesOrder: ['salesOrder', 'salesOrderId'],
  deliveryNote: ['deliveryNote'],
  materialRequest: ['materialRequest'],
  purchaseOrder: ['purchaseOrder'],
  purchaseReceipt: ['purchaseReceipt'],
  workOrder: ['workOrderId'],
};

export interface Ref {
  readonly type: string;
  readonly id: string;
}

/** The names of the fields of `typeKey` that point at a source, on the header and per line table. */
function referenceColumns(registry: DocumentRegistry, typeKey: string) {
  const type = registry.get(typeKey);
  if (!type) return undefined;
  const named = (fields: Readonly<Record<string, unknown>>) =>
    Object.entries(REFERENCES).flatMap(([source, names]) =>
      names.filter((name) => name in fields).map((name) => ({ source, name })),
    );
  return {
    type,
    header: named(type.fields),
    lines: type.lines
      .map((table) => ({ table, columns: named(table.fields) }))
      .filter((entry) => entry.columns.length),
  };
}

const unique = (refs: readonly Ref[]): Ref[] => [
  ...new Map(refs.map((ref) => [docKey(ref.type, ref.id), ref])).values(),
];

/** The sources typed values name, before the document is saved (the work gate of a document without a chain). */
export function sourcesInValues(
  registry: DocumentRegistry,
  typeKey: string,
  values: Row,
  lines: Readonly<Record<string, unknown>> | undefined,
): Ref[] {
  const columns = referenceColumns(registry, typeKey);
  if (!columns) return [];
  const found: Ref[] = [];
  const take = (row: Row, list: { source: string; name: string }[]) => {
    for (const { source, name } of list) {
      const id = text(row[name]);
      if (id) found.push({ type: source, id });
    }
  };
  take(values, columns.header);
  for (const { table, columns: list } of columns.lines) {
    const rows = lines?.[table.key];
    // A line as the create API takes it keeps its fields under `values`.
    if (Array.isArray(rows))
      for (const row of rows as Row[])
        take((row.values as Row | undefined) ?? row, list);
  }
  return unique(found);
}

/** The sources a saved document takes from: its chain sources, the fields that name one, and what it returns. */
export async function sourcesOfDocument(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  typeKey: string,
  id: string,
): Promise<Ref[]> {
  const columns = referenceColumns(registry, typeKey);
  if (!columns) return [];
  const found: Ref[] = (
    await connection.query
      .selectFrom('docChainClosure')
      .select(['ancestorKey'])
      .where('descendantKey', '=', docKey(typeKey, id))
      .where('depth', '=', 1)
      .execute<{ ancestorKey: string }>()
  ).map((row) => {
    const parsed = parseDocKey(String(row.ancestorKey));
    return { type: parsed.type, id: parsed.id };
  });
  const take = (
    rows: readonly Row[],
    list: { source: string; name: string }[],
  ) => {
    for (const row of rows)
      for (const { source, name } of list) {
        const value = text(row[name]);
        if (value) found.push({ type: source, id: value });
      }
  };
  const returns = 'returnAgainst' in columns.type.fields;
  const names = [
    ...columns.header.map((entry) => entry.name),
    ...(returns ? ['returnAgainst'] : []),
  ];
  if (names.length) {
    const head = await connection.query
      .selectFrom(columns.type.collection)
      .select(names)
      .where('id', '=', id)
      .executeTakeFirst<Row>();
    if (head) {
      take([head], columns.header);
      const against = returns ? text(head.returnAgainst) : null;
      if (against) found.push({ type: typeKey, id: against });
    }
  }
  for (const { table, columns: list } of columns.lines) {
    const rows = await connection.query
      .selectFrom(table.collection)
      .select(list.map((entry) => entry.name))
      .where('documentId', '=', id)
      .execute<Row>();
    take(rows, list);
  }
  return unique(found);
}

export interface Downstream {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
}

/** The documents of `targetType` that take from each source, through the chain or a naming field. */
export async function documentsBelow(
  connection: DatabaseConnection,
  registry: DocumentRegistry,
  sourceType: string,
  sourceIds: readonly string[],
  targetType: string,
): Promise<Map<string, Downstream[]>> {
  const columns = referenceColumns(registry, targetType);
  const result = new Map<string, Downstream[]>();
  if (!columns || !sourceIds.length) return result;
  const pairs: { source: string; target: string }[] = (
    await connection.query
      .selectFrom('docChainClosure')
      .select(['ancestorKey', 'descendantKey'])
      .where(
        'ancestorKey',
        'in',
        sourceIds.map((id) => docKey(sourceType, id)),
      )
      .where('depth', '=', 1)
      .execute<{ ancestorKey: string; descendantKey: string }>()
  )
    .map((row) => ({
      source: parseDocKey(String(row.ancestorKey)).id,
      below: parseDocKey(String(row.descendantKey)),
    }))
    .filter((row) => row.below.type === targetType)
    .map((row) => ({ source: row.source, target: row.below.id }));
  for (const { source, name } of columns.header) {
    if (source !== sourceType) continue;
    const rows = await connection.query
      .selectFrom(columns.type.collection)
      .select(['id', name])
      .where(name, 'in', [...sourceIds])
      .execute<Row>();
    for (const row of rows)
      pairs.push({ source: String(row[name]), target: String(row.id) });
  }
  for (const { table, columns: list } of columns.lines)
    for (const { source, name } of list) {
      if (source !== sourceType) continue;
      const rows = await connection.query
        .selectFrom(table.collection)
        .select(['documentId', name])
        .where(name, 'in', [...sourceIds])
        .execute<Row>();
      for (const row of rows)
        pairs.push({
          source: String(row[name]),
          target: String(row.documentId),
        });
    }
  if (!pairs.length) return result;
  const documents = await connection.query
    .selectFrom(columns.type.collection)
    .select(['id', 'number', 'status'])
    .where('id', 'in', [...new Set(pairs.map((pair) => pair.target))])
    .execute<Row>();
  const byId = new Map(documents.map((row) => [String(row.id), row]));
  for (const pair of pairs) {
    const row = byId.get(pair.target);
    if (!row) continue;
    const list = result.get(pair.source) ?? [];
    if (!list.some((item) => item.id === pair.target))
      list.push({
        type: targetType,
        id: pair.target,
        number: text(row.number),
        status: String(row.status),
      });
    result.set(pair.source, list);
  }
  return result;
}
