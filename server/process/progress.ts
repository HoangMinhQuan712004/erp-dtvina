import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { COUNTED_STATUSES } from './declaration.js';

/**
 * The statements of the process that must be few and fixed (build-plan.md, phase 8, "Hiệu năng"). They go through the
 * transaction's knex with the physical names, as numbering does (`.agents/rules/numbering.md`): the query builder's
 * first statement on a collection inside a transaction reads its metadata first. A migration that renames
 * `doc_registry` or `doc_links` must change the names here.
 */
const REGISTRY = 'doc_registry';
const LINKS = 'doc_links';

/** IN lists stay below every dialect's bind limit. */
const BATCH = 500;

export interface LockedEntry {
  readonly key: string;
  readonly type: string;
  readonly recordId: string;
  readonly number: string | null;
  readonly status: string | null;
}

const text = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

/**
 * Locks the registry rows of `keys` until the transaction ends and returns them as they are now. Every change that
 * moves what remains of a document, or its progress, takes this lock on the document first: creating a document
 * below it, cancelling, deleting or approving one, and its own transitions. On PostgreSQL and MySQL it is
 * `SELECT … FOR UPDATE` in key order, so two of them never wait on each other; SQLite runs one writer at a time.
 */
export async function lockEntries(
  tx: DatabaseConnection,
  keys: readonly string[],
): Promise<Map<string, LockedEntry>> {
  const found = new Map<string, LockedEntry>();
  const unique = [...new Set(keys)].sort();
  if (!unique.length) return found;
  const knex = await tx.client<Knex>();
  for (let at = 0; at < unique.length; at += BATCH) {
    const query = knex(REGISTRY)
      .select('key', 'type', 'record_id', 'number', 'status')
      .whereIn('key', unique.slice(at, at + BATCH))
      .orderBy('key');
    if (tx.dialect !== 'sqlite') void query.forUpdate();
    const rows = (await query) as Record<string, unknown>[];
    for (const row of rows) {
      const key = String(row.key);
      found.set(key, {
        key,
        type: String(row.type),
        recordId: String(row.record_id),
        number: text(row.number),
        status: text(row.status),
      });
    }
  }
  return found;
}

/** One group of the documents below a source: by source, type below and source line (null for the document rows). */
export interface BelowRow {
  readonly sourceKey: string;
  readonly type: string;
  readonly sourceLineId: string | null;
  /** Documents (line null) or line links that are not cancelled, whatever their status. */
  readonly effective: number;
  /** Of those, the ones at Đã duyệt or later. */
  readonly counted: number;
  /** Of the effective ones, those past draft: waiting for approval or later. */
  readonly submitted: number;
  /** Sum of the line quantities not cancelled: what is no longer "còn lại". */
  readonly allocated: number;
  /** Sum of the line quantities at Đã duyệt or later: what progress counts. */
  readonly done: number;
}

const decimal = (value: unknown): number => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
};

/**
 * Everything below `sourceKeys` in one grouped statement: per source, type below and source line, how many documents
 * or line links are effective and counted, and the quantities they allocate and have done. It serves both "what
 * remains" (every effective one, drafts included, so two people creating at once cannot overrun) and progress (counted
 * only). `exclude` leaves out one document below, the one being edited.
 */
export async function belowOf(
  tx: DatabaseConnection,
  sourceKeys: readonly string[],
  options: { readonly type?: string; readonly exclude?: string } = {},
): Promise<BelowRow[]> {
  const keys = [...new Set(sourceKeys)];
  if (!keys.length) return [];
  const knex = await tx.client<Knex>();
  const counted = COUNTED_STATUSES.map(() => '?').join(', ');
  const rows: BelowRow[] = [];
  for (let at = 0; at < keys.length; at += BATCH) {
    const query = knex(`${LINKS} as l`)
      .join(`${REGISTRY} as r`, 'r.key', 'l.target_key')
      .select(
        'l.source_key',
        'r.type',
        'l.source_line_id',
        knex.raw('COUNT(*) as effective'),
        knex.raw(
          `SUM(CASE WHEN r.status IN (${counted}) THEN 1 ELSE 0 END) as counted`,
          COUNTED_STATUSES,
        ),
        knex.raw(
          "SUM(CASE WHEN r.status IN ('draft', 'returned') THEN 0 ELSE 1 END) as submitted",
        ),
        knex.raw('SUM(l.quantity) as allocated'),
        knex.raw(
          `SUM(CASE WHEN r.status IN (${counted}) THEN l.quantity ELSE 0 END) as done`,
          COUNTED_STATUSES,
        ),
      )
      .whereIn('l.source_key', keys.slice(at, at + BATCH))
      .whereNot('r.status', 'cancelled')
      .groupBy('l.source_key', 'r.type', 'l.source_line_id');
    if (options.type) void query.where('r.type', options.type);
    if (options.exclude) void query.whereNot('l.target_key', options.exclude);
    for (const row of (await query) as Record<string, unknown>[])
      rows.push({
        sourceKey: String(row.source_key),
        type: String(row.type),
        sourceLineId: text(row.source_line_id),
        effective: decimal(row.effective),
        counted: decimal(row.counted),
        submitted: decimal(row.submitted),
        allocated: decimal(row.allocated),
        done: decimal(row.done),
      });
  }
  return rows;
}

/** The documents a document was created from: one indexed lookup of the closure, depth 1. */
export async function directSources(
  tx: DatabaseConnection,
  key: string,
): Promise<string[]> {
  const rows = await tx.query
    .selectFrom('docChainClosure')
    .select(['ancestorKey'])
    .where('descendantKey', '=', key)
    .where('depth', '=', 1)
    .execute<{ ancestorKey: string }>();
  return rows.map((row) => String(row.ancestorKey));
}

/** Rounds a quantity or a percent so sums of decimals compare as people expect. */
export const round = (value: number, places = 6): number => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};
