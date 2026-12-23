/**
 * What the work list shows about each item's source beside the item itself (.agents/rules/assignment.md, "API cho màn
 * Công việc"): the other party, the goods, how much is done and left, the draft already started and the amount. Read in
 * batches per source type, and only what the caller may see of that source.
 */
import type { DatabaseManager } from '@nocobase/db';

import type { DocumentRegistry, DocumentType } from '../documents/registry.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import type { AssignmentService, WorkItem } from './service.js';
import { documentsBelow, type Downstream } from './steps.js';

/** A document still being made: opened again instead of creating a second one. */
export const DRAFT_STATUSES: readonly string[] = [
  'draft',
  'returned',
  'review',
];
const PARTY_FIELDS = ['customerName', 'supplierName'] as const;
const AMOUNT_FIELD = 'grandTotal';

export interface SourceSummary {
  readonly party: string | null;
  /** The first line with something left, and how many more there are. */
  readonly goods: { readonly name: string; readonly more: number } | null;
  /** What the next work order makes: the item and quantity of the first line left. */
  readonly next: { readonly itemId: string; readonly qty: number } | null;
  readonly done: number | null;
  readonly left: number | null;
  /** The name of the unit of `done` and `left` when every line counts in the same one. */
  readonly uom: string | null;
  readonly drafts: readonly Downstream[];
  /** Absent when the caller may not see the price of the source. */
  readonly amount: number | null;
}

export async function describeSources(
  deps: {
    readonly database: DatabaseManager;
    readonly registry: DocumentRegistry;
    readonly documents: DocumentService;
    readonly work: AssignmentService;
  },
  caller: DocumentCaller,
  items: readonly WorkItem[],
): Promise<ReadonlyMap<string, SourceSummary>> {
  const result = new Map<string, SourceSummary>();
  const connection = deps.database.connection();
  const byType = new Map<string, WorkItem[]>();
  for (const item of items)
    byType.set(item.sourceType, [...(byType.get(item.sourceType) ?? []), item]);
  for (const [typeKey, group] of byType) {
    const type = deps.registry.get(typeKey);
    if (!type) continue;
    const visible = await deps.documents.viewable(
      caller,
      typeKey,
      group.map((item) => item.sourceId),
    );
    if (!visible.size) continue;
    const ids = [...visible];
    const amountShown = await seesAmount(deps.documents, caller, type);
    const columns = [...PARTY_FIELDS, AMOUNT_FIELD].filter(
      (field) => field in type.fields,
    );
    const heads = columns.length
      ? await connection.query
          .selectFrom(type.collection)
          .select(['id', ...columns])
          .where('id', 'in', ids)
          .execute<Record<string, unknown>>()
      : [];
    const head = new Map(heads.map((row) => [String(row.id), row]));
    const mine = group.filter((item) => visible.has(item.sourceId));
    for (const step of new Set(mine.map((item) => item.stepId))) {
      const own = mine.filter((item) => item.stepId === step);
      const measures = await deps.work.measure(
        step,
        own.map((item) => item.sourceId),
      );
      const targetType = own[0].targetType;
      const below = await documentsBelow(
        connection,
        deps.registry,
        typeKey,
        own.map((item) => item.sourceId),
        targetType,
      );
      const drafting = [...below.values()]
        .flat()
        .filter((doc) => DRAFT_STATUSES.includes(doc.status));
      const openable = await deps.documents.viewable(
        caller,
        targetType,
        drafting.map((doc) => doc.id),
      );
      const names = await unitNames(
        connection,
        [...measures.values()].flatMap((value) =>
          value.lines.map((line) => line.uomId),
        ),
      );
      for (const item of own) {
        const whole = measures.get(item.sourceId);
        const measure = whole && deps.work.restrict(whole, item.lineIds);
        const open = measure?.lines.filter((line) => line.left > 0) ?? [];
        const units = new Set(open.map((line) => line.uomId));
        const row = head.get(item.sourceId);
        const party = PARTY_FIELDS.map((field) => row?.[field]).find(
          (value) => typeof value === 'string' && value,
        ) as string | undefined;
        const amount = row?.[AMOUNT_FIELD];
        result.set(item.id, {
          party: party ?? null,
          goods: open.length
            ? { name: open[0].name, more: open.length - 1 }
            : null,
          next: open[0]?.itemId
            ? { itemId: open[0].itemId, qty: open[0].left }
            : null,
          done: measure?.done ?? null,
          left: measure?.left ?? null,
          uom: units.size === 1 ? (names([...units][0]) ?? null) : null,
          drafts: (below.get(item.sourceId) ?? []).filter(
            (doc) =>
              DRAFT_STATUSES.includes(doc.status) && openable.has(doc.id),
          ),
          amount:
            amountShown && amount !== null && amount !== undefined
              ? Number(amount)
              : null,
        });
      }
    }
  }
  return result;
}

/** A unit of measure's name by its id; a value that is no id is already the name. */
async function unitNames(
  connection: ReturnType<DatabaseManager['connection']>,
  values: readonly (string | null)[],
): Promise<(value: string | null) => string | null> {
  const ids = [...new Set(values.filter((value): value is string => !!value))];
  const rows = ids.length
    ? await connection.query
        .selectFrom('uoms')
        .select(['id', 'name'])
        .where('id', 'in', ids)
        .execute<Record<string, unknown>>()
    : [];
  const names = new Map(rows.map((row) => [String(row.id), String(row.name)]));
  return (value) => (value ? (names.get(value) ?? value) : null);
}

/** Whether the caller's roles let them see the amount of a type: its field group, when it has one, is not hidden. */
export async function seesAmount(
  documents: DocumentService,
  caller: DocumentCaller,
  type: DocumentType,
): Promise<boolean> {
  const group = type.groupOf.get(AMOUNT_FIELD);
  if (!group) return true;
  return (await documents.groupLevels(caller, type)).get(group) !== 'hidden';
}
