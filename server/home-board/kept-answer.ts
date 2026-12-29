/**
 * The home page's answers, kept by person until something they are made of changes (.agents/rules/performance.md). Making
 * one reads several lists of every module, about a second on real data; asking whether anything changed is one statement.
 *
 * The stamp is read from the database before the kept answer is used, so it is right with any number of server
 * processes. It holds what every write of a person or of the app leaves behind: the newest audit row of the two
 * categories writes go to (every document, catalog record, role, assignment and setting is audited, in the write's own
 * transaction), and the tables that change without one: stock bins (reposting), work items, todos, approvals, record
 * marks, the organisation's version, when the roles were last written and who holds them. The company's day is part of the key, and
 * an answer is made again after {@link LIFETIME_MS} whatever the stamp says (due times pass without a write).
 */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { BoardModule } from './readers.js';

const LIFETIME_MS = 5 * 60_000;
const LIMIT = 500;

const kept = new Map<
  string,
  {
    readonly stamp: string;
    readonly at: number;
    readonly value: Promise<unknown>;
  }
>();

const STAMP = `
  select
    (select max(occurred_at) from audit_events where category = 'data') as a,
    (select max(occurred_at) from audit_events where category = 'admin') as b,
    (select count(*) from stock_bins) as c, (select max(updated_at) from stock_bins) as d,
    (select count(*) from work_items) as e, (select max(updated_at) from work_items) as f,
    (select count(*) from approval_tasks) as g, (select max(decided_at) from approval_tasks) as h,
    (select max(updated_at) from document_revisions) as i,
    (select max(version) from org_state) as j,
    (select max(updated_at) from authorization_permission_sets) as k, -- Project edition: dtvina, a revision is a random id
    (select count(*) from authorization_permission_set_assignments) as l,
    (select max(updated_at) from authorization_permission_set_assignments) as m,
    (select count(*) from todos) as n, (select max(updated_at) from todos) as o,
    (select max(ended_at) from approval_runs) as p,
    (select count(*) from approval_delegations) as q
`;

export async function homeStamp(
  connection: DatabaseConnection,
): Promise<string> {
  const knex = await connection.client<Knex>();
  const result: unknown = await knex.raw(STAMP);
  // SQLite answers the rows, PostgreSQL a result that holds them.
  const rows = Array.isArray(result)
    ? result
    : (result as { rows: unknown[] }).rows;
  return JSON.stringify(rows[0]);
}

/** `key` names the person and everything they asked with; the answer of `compute` is shared until the stamp changes. */
export async function keptAnswer<T>(
  connection: DatabaseConnection,
  key: string,
  compute: () => Promise<T>,
): Promise<T> {
  const stamp = await homeStamp(connection);
  const found = kept.get(key);
  if (found && found.stamp === stamp && Date.now() - found.at < LIFETIME_MS)
    return found.value as Promise<T>;
  const value = compute();
  kept.delete(key);
  kept.set(key, { stamp, at: Date.now(), value });
  if (kept.size > LIMIT) kept.delete(kept.keys().next().value!);
  // A failure is not kept.
  value.catch(() => {
    if (kept.get(key)?.value === value) kept.delete(key);
  });
  return value;
}

/**
 * The audit types whose records each module's board never reads: after writes of those alone, the module's part of the
 * home page is not worked out again. A type left out of a list only costs that module one more sum; a type in a list it
 * does read would show an old figure, so a board that starts reading one takes it out here
 * (`tests/server/home-board-parts.test.ts`).
 */
export const NOT_READ: Readonly<Record<BoardModule, readonly string[]>> = {
  sales: [
    'jobCard',
    'materialRequest',
    'purchaseOrder',
    'purchaseInvoice',
    'bom',
    'operation',
    'workstation',
    'routing',
    'asset',
    'assetMovement',
    'location',
  ],
  purchasing: [
    'jobCard',
    'quotation',
    'bom',
    'operation',
    'workstation',
    'routing',
    'asset',
    'assetMovement',
    'location',
    'manufactureEntry',
    'manufactureTransfer',
    'deliveryNote',
    'salesInvoice',
  ],
  stock: [
    'jobCard',
    'quotation',
    'paymentEntry',
    'purchaseInvoice',
    'asset',
    'assetMovement',
    'location',
    'operation',
    'workstation',
    'routing',
  ],
  manufacturing: [
    'quotation',
    'paymentEntry',
    'salesInvoice',
    'purchaseInvoice',
    'asset',
    'assetMovement',
    'location',
  ],
  assets: [
    'quotation',
    'salesOrder',
    'deliveryNote',
    'salesInvoice',
    'jobCard',
    'workOrder',
    'bom',
    'manufactureEntry',
    'manufactureTransfer',
    'stockEntry',
    'stockReconciliation',
    'materialRequest',
    'purchaseOrder',
    'paymentEntry',
  ],
};

/** What a write of a record leaves in the stamp: its audit row, its work items and its revision. */
const OF_A_RECORD = new Set(['a', 'e', 'f', 'i']);

const parts = new Map<
  string,
  { stamp: string; readonly at: number; readonly value: Promise<unknown> }
>();

/** Whether everything written since `before` is a record of a type this module does not read. */
async function unread(
  connection: DatabaseConnection,
  before: string,
  now: string,
  module: BoardModule,
): Promise<boolean> {
  const was = JSON.parse(before) as Record<string, unknown>;
  const is = JSON.parse(now) as Record<string, unknown>;
  if (
    !was.a ||
    Object.keys(is).some(
      (name) => !OF_A_RECORD.has(name) && is[name] !== was[name],
    )
  )
    return false;
  const knex = await connection.client<Knex>();
  const written = (await knex('audit_events')
    .distinct('module')
    .where('category', 'data')
    .andWhere('occurred_at', '>', was.a as string)) as {
    module: string | null;
  }[];
  const skip = new Set(NOT_READ[module].map((type) => `doc.${type}`));
  return (
    written.length > 0 && written.every((row) => skip.has(row.module ?? ''))
  );
}

/** One module's part of a person's home page, kept until something that module reads changes. */
export async function keptPart<T>(
  connection: DatabaseConnection,
  stamp: string,
  key: string,
  module: BoardModule,
  compute: () => Promise<T>,
): Promise<T> {
  const found = parts.get(key);
  if (
    found &&
    Date.now() - found.at < LIFETIME_MS &&
    (found.stamp === stamp ||
      (await unread(connection, found.stamp, stamp, module)))
  ) {
    found.stamp = stamp;
    return found.value as Promise<T>;
  }
  const value = compute();
  parts.delete(key);
  parts.set(key, { stamp, at: Date.now(), value });
  if (parts.size > LIMIT) parts.delete(parts.keys().next().value!);
  value.catch(() => {
    if (parts.get(key)?.value === value) parts.delete(key);
  });
  return value;
}
