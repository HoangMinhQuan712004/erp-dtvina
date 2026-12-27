/**
 * The home page's answers, kept by person until something they are made of changes (.agents/rules/performance.md). Making
 * one reads several lists of every module, about a second on real data; asking whether anything changed is one statement.
 *
 * The stamp is read from the database before the kept answer is used, so it is right with any number of server
 * processes. It holds what every write of a person or of the app leaves behind: the newest audit row of the two
 * categories writes go to (every document, catalog record, role, assignment and setting is audited, in the write's own
 * transaction), and the tables that change without one: stock bins (reposting), work items, todos, approvals, record
 * marks, the organisation's version, the roles' revisions and who holds them. The company's day is part of the key, and
 * an answer is made again after {@link LIFETIME_MS} whatever the stamp says (due times pass without a write).
 */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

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
    (select sum(revision) from authorization_permission_sets) as k,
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
