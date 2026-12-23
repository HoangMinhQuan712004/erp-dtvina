import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { numberOf } from '../accounting/posting-math.js';
import { text } from '../accounting/records.js';
import { isGraph, normalizeSteps, type StepProblemCode } from './operation-graph.js';

type Row = Record<string, unknown>;

const REASONS = {
  cycle: 'ACCOUNTING_MFG_OPERATION_CYCLE',
  unknown: 'ACCOUNTING_MFG_OPERATION_UNKNOWN',
  self: 'ACCOUNTING_MFG_OPERATION_SELF',
  duplicate: 'ACCOUNTING_MFG_OPERATION_TWICE',
} as const satisfies Record<StepProblemCode, string>;

const stepOf = (row: Row, index: number) => ({
  sequence: numberOf(row.sequence) || index + 1,
  previous: text(row.previousSteps),
});

/**
 * The operations of a BOM or a routing that are joined in branches: checked (no loop, nothing joined to itself or to what
 * is not there), put in topological order and numbered 1..n. Rows that say nothing about what comes before are returned
 * as they are. `table` is the field the problem is reported at (`lines.operations.<n>.previousSteps`).
 */
export async function orderedSteps(
  tx: DatabaseConnection,
  rows: readonly Row[],
): Promise<readonly Row[]> {
  const steps = rows.map(stepOf);
  if (!isGraph(steps)) return rows;
  const done = normalizeSteps(steps);
  if ('problem' in done) {
    const { code, index, other } = done.problem;
    const ids = [index, other]
      .map((row) => (row === undefined ? null : text(rows[row]?.operationId)))
      .filter((id): id is string => !!id);
    const names = new Map(
      ids.length
        ? (
            await tx.query
              .selectFrom('operations')
              .select(['id', 'name'])
              .where('id', 'in', ids)
              .execute<Row>()
          ).map((row) => [String(row.id), String(row.name)])
        : [],
    );
    const nameAt = (row: number | undefined): string =>
      row === undefined
        ? ''
        : (names.get(text(rows[row]?.operationId) ?? '') ?? `#${row + 1}`);
    throw new AccountingError(
      REASONS[code],
      `The operations cannot be joined this way: ${code} at ${nameAt(index)} ${nameAt(other)}.`,
      `lines.operations.${index}.previousSteps`,
      { operation: nameAt(index), other: nameAt(other) },
    );
  }
  return done.order.map((old, position) => ({
    ...rows[old],
    sequence: position + 1,
    previousSteps: done.previous[position],
  }));
}
