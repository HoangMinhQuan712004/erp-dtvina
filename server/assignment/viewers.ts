import type { DatabaseConnection } from '@nocobase/db';

import { toTokens } from '../documents/registry.js';

/**
 * Who may open a document because of work given to them, the one place that decides it (data-scope.md, "Luật tự động"; docs/design/assign-to.md).
 * `viewerUsers` is the people its assigned work items are with and the people with an open ToDo on it (Frappe shares a document with
 * whoever it is assigned to, `assign_to._add` `add_docshare`; this column is the share here). Each change of either list
 * rebuilds it from both, so one never erases the other.
 */
export async function viewerTokens(
  tx: DatabaseConnection,
  typeKey: string,
  id: string,
): Promise<string> {
  const work = await tx.query
    .selectFrom('work_items')
    .select(['assigneeId'])
    .where('sourceType', '=', typeKey)
    .where('sourceId', '=', id)
    .where('status', '=', 'assigned')
    .execute<{ assigneeId: string | null }>();
  const todos = await tx.query
    .selectFrom('todos')
    .select(['allocatedTo'])
    .where('referenceType', '=', typeKey)
    .where('referenceName', '=', id)
    .where('status', '=', 'open')
    .execute<{ allocatedTo: string }>();
  return toTokens([
    ...work.flatMap((row) => (row.assigneeId ? [String(row.assigneeId)] : [])),
    ...todos.map((row) => String(row.allocatedTo)),
  ]);
}
