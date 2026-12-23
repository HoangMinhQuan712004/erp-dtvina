import type { DatabaseConnection } from '@nocobase/db';

import { roundTo } from '../accounting/posting-math.js';
import type { DocumentRegistry } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { Delay, DelayDocument } from './delay.js';
import {
  figuresOf,
  isSupply,
  partsFor,
  usableParts,
  type PartKind,
  type UsableFigures,
  type UsablePart,
} from './usable.js';

/**
 * The figure and its parts as a person may read them: a document they may not open keeps its kind, type, day and quantity and loses
 * its id, number, supplier or customer and what it makes. There is no money in any of it.
 */

export interface PartView {
  readonly kind: PartKind;
  readonly qty: number;
  readonly date: string | null;
  /** `null` for stock on hand. */
  readonly document: {
    readonly type: string;
    readonly id: string | null;
    readonly number: string | null;
    readonly partner: string | null;
    /** What a work order makes. */
    readonly subject: string | null;
  } | null;
  /** Due after `needBy`: not counted in `figures.usable`. */
  readonly late: boolean;
}

export interface ItemUsable {
  readonly item: string;
  readonly uomId: string | null;
  readonly figures: UsableFigures;
  readonly parts: readonly PartView[];
}

/** The `type:id` of these documents the person may open: one read per type and 200 ids. */
async function visible(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
  refs: readonly { type: string | null; id: string | null }[],
): Promise<Set<string>> {
  const byType = new Map<string, Set<string>>();
  for (const { type, id } of refs) {
    if (!type || !id) continue;
    const ids = byType.get(type) ?? new Set<string>();
    ids.add(id);
    byType.set(type, ids);
  }
  const out = new Set<string>();
  for (const [key, ids] of byType) {
    const type = registry.get(key);
    if (!type) continue;
    const found = await documents.viewableNumbers(caller, type, [...ids]);
    for (const id of found.keys()) out.add(`${key}:${id}`);
  }
  return out;
}

/** One row a document, day and warehouse: two lines of one order read as one. */
function merged(parts: readonly UsablePart[]): UsablePart[] {
  const out = new Map<string, UsablePart>();
  for (const part of parts) {
    const key = `${part.kind}|${part.documentId ?? ''}|${part.date ?? ''}`;
    const held = out.get(key);
    out.set(
      key,
      held ? { ...held, qty: roundTo(held.qty + part.qty, 9) } : part,
    );
  }
  return [...out.values()];
}

const ORDER: readonly PartKind[] = [
  'onHand',
  'promised',
  'reserved',
  'purchase',
  'billed',
  'transit',
  'making',
  'requested',
];

export async function usableView(
  tx: DatabaseConnection,
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
  input: {
    readonly items: readonly string[];
    readonly warehouse: string | null;
    readonly needBy: string | null;
    readonly exclude: ReadonlySet<string>;
  },
): Promise<Record<string, ItemUsable>> {
  const stocked = input.items.length
    ? await tx.query
        .selectFrom('items')
        .select(['id', 'uom'])
        .where('id', 'in', [...input.items])
        .where('isStockItem', '=', true)
        .execute<{ id: string; uom: string | null }>()
    : [];
  if (!stocked.length) return {};
  const all = await usableParts(
    tx,
    stocked.map((item) => item.id),
  );
  const picked = stocked.map((item) => ({
    ...item,
    parts: merged(
      partsFor(all, {
        item: item.id,
        warehouse: input.warehouse,
        exclude: input.exclude,
      }),
    ).sort(
      (a, b) =>
        ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
        (a.date ?? '').localeCompare(b.date ?? ''),
    ),
  }));
  const may = await visible(
    documents,
    registry,
    caller,
    picked.flatMap(({ parts }) =>
      parts.map((part) => ({ type: part.documentType, id: part.documentId })),
    ),
  );
  const view = (part: UsablePart): PartView => {
    const open = may.has(`${part.documentType}:${part.documentId}`);
    return {
      kind: part.kind,
      qty: part.qty,
      date: part.date,
      document: part.documentType
        ? {
            type: part.documentType,
            id: open ? part.documentId : null,
            number: open ? part.number : null,
            partner: open ? part.partner : null,
            subject: open ? part.subject : null,
          }
        : null,
      late: !!(
        isSupply(part.kind) &&
        input.needBy &&
        part.date &&
        part.date > input.needBy
      ),
    };
  };
  return Object.fromEntries(
    picked.map(({ id, uom, parts }): [string, ItemUsable] => [
      id,
      {
        item: id,
        uomId: uom,
        figures: figuresOf(parts, input.needBy),
        parts: parts.map(view),
      },
    ]),
  );
}

/** A reason with the documents the person may not open named by their type only. */
export async function delayView(
  documents: DocumentService,
  registry: DocumentRegistry,
  caller: DocumentCaller,
  delay: Delay | null,
): Promise<Delay | null> {
  if (!delay) return null;
  const may = await visible(
    documents,
    registry,
    caller,
    [delay.document, delay.workOrder].filter(
      (ref): ref is DelayDocument => !!ref,
    ),
  );
  const shown = (ref: DelayDocument): DelayDocument =>
    may.has(`${ref.type}:${ref.id}`)
      ? ref
      : { type: ref.type, id: null, number: null, partner: null };
  return {
    ...delay,
    document: shown(delay.document),
    workOrder: delay.workOrder ? shown(delay.workOrder) : null,
  };
}
