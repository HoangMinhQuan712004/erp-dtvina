/**
 * What changed between the round a document was sent back and the round it was sent again (approval.md, "Trả lại có
 * đánh dấu"): header fields and, line by line by id, the fields of its line tables. Only the fields the type declares.
 */
import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentType } from '../documents/registry.js';

type Values = Record<string, unknown>;

export interface DocumentSnapshot {
  readonly header: Values;
  /** Per line table: the lines in their order, each with its id. */
  readonly lines: Readonly<Record<string, readonly Values[]>>;
}

export interface FieldChange {
  readonly field: string;
  readonly from: unknown;
  readonly to: unknown;
}

export interface LineChange {
  readonly table: string;
  readonly lineId: string;
  /** The line's id in the round that was returned: saving a document gives its lines new ids. */
  readonly previousLineId?: string;
  /** The line's place, 1-based: in the new document, or in the old one when it was removed. */
  readonly position: number;
  readonly kind: 'added' | 'removed' | 'changed';
  readonly fields: readonly FieldChange[];
}

export interface DocumentChanges {
  readonly fields: readonly FieldChange[];
  readonly lines: readonly LineChange[];
  /** Old line id → new line id, so a mark put on a line follows it. */
  readonly matched: Readonly<Record<string, string>>;
}

/** Columns the system keeps, never something the submitter changed. */
const SKIPPED = new Set([
  'id',
  'documentId',
  'sort',
  'createdAt',
  'updatedAt',
  'statusChangedAt',
  'status',
  'lifecycleVersion',
  'definitionVersion',
  'approverUsers',
  'viewerUsers',
  'workUnits',
]);

const plain = (value: unknown): unknown => {
  if (value === undefined || value === '') return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return Number(value);
  return value;
};

const pick = (row: Values, names: readonly string[]): Values =>
  Object.fromEntries(
    names
      .filter((name) => !SKIPPED.has(name) && name in row)
      .map((name) => [name, plain(row[name])]),
  );

export async function snapshotOf(
  tx: DatabaseConnection,
  type: DocumentType,
  id: string,
): Promise<DocumentSnapshot> {
  const head = await tx.query
    .selectFrom(type.collection)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Values>();
  const lines: Record<string, Values[]> = {};
  for (const table of type.lines) {
    const rows = await tx.query
      .selectFrom(table.collection)
      .selectAll()
      .where('documentId', '=', id)
      .orderBy('sort')
      .orderBy('id')
      .execute<Values>();
    lines[table.key] = rows.map((row) => ({
      id: String(row.id),
      ...pick(row, Object.keys(table.fields)),
    }));
  }
  return { header: pick(head ?? {}, Object.keys(type.fields)), lines };
}

/** `'10.000000'` and `10` are the same quantity. */
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a === 'number' || typeof b === 'number')
    return Number(a) === Number(b);
  return JSON.stringify(a) === JSON.stringify(b);
};

const diff = (before: Values, after: Values): FieldChange[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((name) => name !== 'id')
    .map((field) => ({
      field,
      from: before[field] ?? null,
      to: after[field] ?? null,
    }))
    .filter((change) => !same(change.from, change.to));

/**
 * A rate that only followed the discount is not something the sender typed: the price column shows the list price, which
 * did not move, so the old discounted rate under it would read as a changed price. The discount's own change says it.
 */
const typed = (
  changes: FieldChange[],
  before: Values,
  after: Values,
): FieldChange[] =>
  Number(after.priceListRate) > 0 &&
  same(before.priceListRate ?? null, after.priceListRate ?? null) &&
  changes.some((change) => change.field === 'discountPercentage')
    ? changes.filter(
        (change) => change.field !== 'rate' && change.field !== 'netRate',
      )
    : changes;

/** What a line is, whatever id a save gave it: its item, else its description or account. */
const identity = (row: Values): string =>
  JSON.stringify([
    row.itemCode ?? row.itemId ?? row.account ?? row.description ?? null,
    row.uomId ?? row.uom ?? null,
  ]);

/** Pairs old and new lines: by id, else the n-th line of an item with the n-th of the same item. */
function pair(
  old: readonly Values[],
  now: readonly Values[],
): Map<Values, Values> {
  const pairs = new Map<Values, Values>();
  const byId = new Map(old.map((row) => [String(row.id), row]));
  const taken = new Set<Values>();
  for (const row of now) {
    const same = byId.get(String(row.id));
    if (same) {
      pairs.set(row, same);
      taken.add(same);
    }
  }
  const left = new Map<string, Values[]>();
  for (const row of old)
    if (!taken.has(row))
      left.set(identity(row), [...(left.get(identity(row)) ?? []), row]);
  for (const row of now) {
    if (pairs.has(row)) continue;
    const earlier = left.get(identity(row))?.shift();
    if (earlier) pairs.set(row, earlier);
  }
  return pairs;
}

export function changesOf(
  before: DocumentSnapshot,
  after: DocumentSnapshot,
): DocumentChanges {
  const lines: LineChange[] = [];
  const matched: Record<string, string> = {};
  for (const table of new Set([
    ...Object.keys(before.lines),
    ...Object.keys(after.lines),
  ])) {
    const old = before.lines[table] ?? [];
    const now = after.lines[table] ?? [];
    const pairs = pair(old, now);
    const kept = new Set(pairs.values());
    now.forEach((row, index) => {
      const earlier = pairs.get(row);
      if (earlier) matched[String(earlier.id)] = String(row.id);
      const fields = typed(diff(earlier ?? {}, row), earlier ?? {}, row);
      if (!earlier || fields.length)
        lines.push({
          table,
          lineId: String(row.id),
          ...(earlier ? { previousLineId: String(earlier.id) } : {}),
          position: index + 1,
          kind: earlier ? 'changed' : 'added',
          fields,
        });
    });
    old.forEach((row, index) => {
      if (!kept.has(row))
        lines.push({
          table,
          lineId: String(row.id),
          position: index + 1,
          kind: 'removed',
          fields: diff(row, {}),
        });
    });
  }
  return { fields: diff(before.header, after.header), lines, matched };
}
