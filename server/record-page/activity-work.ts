import type { DatabaseConnection } from '@nocobase/db';

import { shortItems } from '../manufacturing/work-order-products.js';
import type { AuditGroupVisibility } from '../audit/service.js';
import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import { docKey } from '../documents/registry.js';
import type { DocumentService } from '../documents/service.js';

/**
 * What a document's step did, in facts a sentence is made of (de-bai-binh-luan-nhat-ky.md, owner 2026-12-22):
 * "PGH-2026-00021 giao 1 Bộ Khuôn ép nắp chai 28mm, đủ". The client writes the sentence; nothing here is a word.
 */
export type ActivityTag =
  | 'invoice'
  | 'delivery'
  | 'receipt'
  | 'payment'
  | 'production'
  | 'stock'
  | 'job'
  | 'order'
  | 'document';

export interface ActivityQuantity {
  readonly qty: number;
  readonly uom: string | null;
  readonly item: string;
}

export interface ActivityWork {
  readonly tag: ActivityTag;
  /** The translation key of the type, for a type with no sentence of its own. */
  readonly typeTitle: string;
  readonly amount?: {
    readonly value: number;
    readonly currency: string | null;
  };
  /** The first line, and how many more there are. */
  readonly quantity?: ActivityQuantity;
  readonly more?: number;
  /** What the record shown still waits for on those lines after this step; 0 is all of it. */
  readonly rest?: number;
  readonly direction?: 'receive' | 'pay' | 'internalTransfer';
  /** A stock entry's purpose. */
  readonly purpose?: string;
  readonly operation?: string;
}

const TAGS: Readonly<Record<string, ActivityTag>> = {
  salesInvoice: 'invoice',
  purchaseInvoice: 'invoice',
  deliveryNote: 'delivery',
  purchaseReceipt: 'receipt',
  paymentEntry: 'payment',
  workOrder: 'production',
  stockEntry: 'stock',
  jobCard: 'job',
  salesOrder: 'order',
  purchaseOrder: 'order',
};

/** A document and the trail row that says it took a step. */
export interface WorkStep {
  readonly row: string;
  readonly type: string;
  readonly id: string;
}

/** An approval or cancellation of a document below the record, in the order they happened. */
export interface ChainStep {
  readonly row: string;
  readonly key: string;
  readonly cancelled: boolean;
}

export interface WorkDependencies {
  readonly connection: () => DatabaseConnection;
  readonly registry: () => DocumentRegistry;
  readonly documents: () => DocumentService;
}

const number = (value: unknown): number => Number(value ?? 0) || 0;
const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

const LINE_TYPES = new Set(['deliveryNote', 'purchaseReceipt', 'stockEntry']);
const AMOUNT_TYPES = new Set([
  'salesInvoice',
  'purchaseInvoice',
  'salesOrder',
  'purchaseOrder',
  'quotation',
]);

async function canSeePrice(
  type: DocumentType,
  visible: AuditGroupVisibility,
): Promise<boolean> {
  // The amount of a buying document is a buying price, of anything else a selling price.
  const money = type.key.startsWith('purchase') ? 'cost' : 'price';
  return (
    !type.fieldGroups.some((group) => group.key === money) ||
    (await visible(type.key, money))
  );
}

/** What each step did, by trail row. One read per type and per line table of the page, whatever its size. */
export async function describeWork(
  deps: WorkDependencies,
  steps: readonly WorkStep[],
  visible: AuditGroupVisibility,
): Promise<Map<string, ActivityWork>> {
  const result = new Map<string, ActivityWork>();
  const byType = new Map<string, WorkStep[]>();
  for (const step of steps)
    byType.set(step.type, [...(byType.get(step.type) ?? []), step]);
  const connection = deps.connection();
  for (const [key, own] of byType) {
    const type = deps.registry().get(key);
    if (!type || type.kind !== 'document') continue;
    const ids = [...new Set(own.map((step) => step.id))];
    const heads = new Map(
      (
        await connection.query
          .selectFrom(type.collection)
          .selectAll()
          .where('id', 'in', ids)
          .execute<Record<string, unknown>>()
      ).map((row) => [String(row.id), row]),
    );
    const items = type.lines.find((line) => line.key === 'items');
    const lines = new Map<string, Record<string, unknown>[]>();
    if (items && LINE_TYPES.has(key))
      for (const row of await connection.query
        .selectFrom(items.collection)
        .selectAll()
        .where('documentId', 'in', ids)
        .orderBy('sort')
        .orderBy('id')
        .execute<Record<string, unknown>>()) {
        const at = String(row.documentId);
        lines.set(at, [...(lines.get(at) ?? []), row]);
      }
    const names = await deps.documents().catalogNames(key, [
      ...heads.values(),
      ...(items
        ? [{ lines: { [items.key]: [...lines.values()].flat() } }]
        : []),
    ]);
    const price = await canSeePrice(type, visible);
    for (const step of own) {
      const head = heads.get(step.id);
      if (!head) continue;
      const tag = TAGS[key] ?? 'document';
      let work: ActivityWork = { tag, typeTitle: type.title };
      const rows = lines.get(step.id) ?? [];
      const first = rows[0];
      if (first && (tag === 'delivery' || tag === 'receipt' || tag === 'stock'))
        work = {
          ...work,
          quantity: {
            qty: Math.abs(number(first.qty)),
            uom: names[(text(first.uom) ?? '')] ?? null,
            item:
              text(first.itemName) ?? names[(text(first.itemCode) ?? '')] ?? '',
          },
          ...(rows.length > 1 ? { more: rows.length - 1 } : {}),
        };
      if (tag === 'production')
        work = {
          ...work,
          quantity: {
            qty: number(head.qty),
            uom: names[(text(head.uomId) ?? '')] ?? null,
            item:
              shortItems(head.itemName) ??
              names[(text(head.itemId) ?? '')] ??
              '',
          },
        };
      if (tag === 'stock') work = { ...work, purpose: String(head.purpose) };
      if (tag === 'job') {
        const operation = names[(text(head.operationId) ?? '')];
        if (operation) work = { ...work, operation };
      }
      if (tag === 'payment') {
        const direction = String(head.paymentType) as ActivityWork['direction'];
        const paid = direction === 'receive' ? 'receivedAmount' : 'paidAmount';
        work = {
          ...work,
          direction,
          ...(price
            ? {
                amount: {
                  value: number(head[paid]),
                  currency: text(
                    direction === 'receive'
                      ? head.paidToAccountCurrency
                      : head.paidFromAccountCurrency,
                  ),
                },
              }
            : {}),
        };
      }
      if (price && AMOUNT_TYPES.has(key))
        work = {
          ...work,
          amount: {
            value: number(head.roundedTotal) || number(head.grandTotal),
            currency: text(head.currency),
          },
        };
      result.set(step.row, work);
    }
  }
  return result;
}

/**
 * What the record still waits for on the lines a step below it delivered or received, counted up to that step: all
 * steps (not only the page's) in order, one read of the chain's links.
 */
export async function remainingAfter(
  deps: WorkDependencies,
  record: {
    readonly type: string;
    readonly id: string;
    readonly lines?: Readonly<Record<string, unknown>>;
  },
  steps: readonly ChainStep[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  const rows = record.lines?.items;
  if (!Array.isArray(rows) || !steps.length) return result;
  const ordered = new Map(
    (rows as Record<string, unknown>[]).map((row) => [
      String(row.id),
      number(row.qty),
    ]),
  );
  const links = await deps
    .connection()
    .query.selectFrom('docLinks')
    .select(['targetKey', 'sourceLineId', 'quantity'])
    .where('sourceKey', '=', docKey(record.type, record.id))
    .where('sourceLineId', 'is not', null)
    .execute<{
      targetKey: string;
      sourceLineId: string;
      quantity: number | string;
    }>();
  const done = new Map<string, Map<string, number>>();
  for (const step of steps) {
    const own = links.filter((link) => link.targetKey === step.key);
    const kind = step.key.slice(0, step.key.indexOf(':'));
    if (!own.length || (kind !== 'deliveryNote' && kind !== 'purchaseReceipt'))
      continue;
    const sum = done.get(kind) ?? new Map<string, number>();
    done.set(kind, sum);
    for (const link of own) {
      const line = String(link.sourceLineId);
      sum.set(
        line,
        (sum.get(line) ?? 0) +
          (step.cancelled ? -1 : 1) * number(link.quantity),
      );
    }
    if (step.cancelled) continue;
    const touched = [...new Set(own.map((link) => String(link.sourceLineId)))];
    if (touched.some((line) => !ordered.has(line))) continue;
    const rest = touched.reduce(
      (total, line) =>
        total + Math.max((ordered.get(line) ?? 0) - (sum.get(line) ?? 0), 0),
      0,
    );
    result.set(step.row, Math.round(rest * 1e6) / 1e6);
  }
  return result;
}
