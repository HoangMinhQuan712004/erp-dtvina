import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { numberOf, roundTo } from '../accounting/posting-math.js';
import { flag, text } from '../accounting/records.js';
import type { DocumentRules } from '../documents/rules.js';
import { operatingCostOf } from './bom-cost.js';
import { isGraph } from './operation-graph.js';
import { orderedSteps } from './operation-steps.js';
import type { ManufacturingErrorReason } from './error-reasons.js';

type Row = Record<string, unknown>;

const refuse = (
  reason: ManufacturingErrorReason,
  message: string,
  field: string,
): AccountingError => new AccountingError(reason, message, field);

const PLACES = 9;

/** What a BOM operation row holds that a person sets: the cost is made from it, so it is left out of a comparison (bom.py:1322). */
const OPERATION_FIELDS = [
  'sequence',
  'previousSteps',
  'operationId',
  'workstationId',
  'timeInMins',
  'hourRate',
] as const;

/** One operation row as a BOM and a routing hold it (the same child in ERPNext, BOM Operation). */
const operationRow = (row: Row): Row => ({
  sequence: row.sequence ?? null,
  previousSteps: row.previousSteps ?? null,
  operationId: row.operationId ?? null,
  workstationId: row.workstationId ?? null,
  timeInMins: row.timeInMins ?? 0,
  hourRate: row.hourRate ?? 0,
  operatingCost: row.operatingCost ?? 0,
});

/**
 * The operations of a routing, in the order ERPNext copies them: `sequence_id, idx` (bom.py:654-665 `set_operations_from_routing`).
 * Returns the rows a BOM takes; the BOM computes their cost itself.
 */
export async function routingOperations(
  tx: DatabaseConnection,
  routingId: string,
): Promise<Row[]> {
  const rows = await tx.query
    .selectFrom('routingOperations')
    .selectAll()
    .where('documentId', '=', routingId)
    .orderBy('sequence')
    .orderBy('sort')
    .execute<Row>();
  return rows.map(operationRow);
}

/** `validate_routing` (bom.py:1340): a routing that is picked anew must not be disabled. */
export async function assertRoutingUsable(
  tx: DatabaseConnection,
  routingId: string,
): Promise<void> {
  const row = await tx.query
    .selectFrom('routings')
    .select(['active'])
    .where('id', '=', routingId)
    .executeTakeFirst<Row>();
  if (row && !flag(row.active))
    throw refuse(
      'ACCOUNTING_MFG_BOM_ROUTING_OFF',
      'The routing is disabled.',
      'routingId',
    );
}

/**
 * `is_routing_changed_alone` (bom.py:1314): the routing is not what it was, and the operations are as last saved (the person did
 * not touch them), so the new routing's operations replace them.
 */
export function routingChangedAlone(
  beforeRouting: string | null,
  routing: string | null,
  stored: readonly Row[],
  incoming: readonly Row[],
): boolean {
  if (beforeRouting === routing) return false;
  if (stored.length !== incoming.length) return false;
  return stored.every((row, index) =>
    OPERATION_FIELDS.every((name) => {
      const a = row[name] ?? null;
      const b = incoming[index][name] ?? null;
      return name === 'timeInMins' || name === 'hourRate'
        ? numberOf(a) === numberOf(b)
        : text(a) === text(b);
    }),
  );
}

/** The hourly rate of each workstation named by a row, for the rows that have none (routing.py `set_workstation_hour_rates`). */
async function stationRates(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await tx.query
    .selectFrom('workstations')
    .select(['id', 'hourRate'])
    .where('id', 'in', [...new Set(ids)])
    .execute<Row>();
  return new Map(rows.map((row) => [String(row.id), numberOf(row.hourRate)]));
}

/**
 * The rules of a routing: what a save fills in and checks (routing.py `validate`): the sequence of each row (`set_routing_id`: a row
 * without one follows the previous, one that goes back is refused), the hourly rate of a row that has none, and the cost of each.
 */
export function routingRules(): DocumentRules {
  return {
    lines: async ({ tx }, { id, values, lines, replaceLines }) => {
      if (!lines?.operations) return;
      const stored =
        id !== undefined
          ? await tx.query
              .selectFrom('routingOperations')
              .selectAll()
              .where('documentId', '=', id)
              .orderBy('sort')
              .execute<Row>()
          : [];
      const rows = lines.operations.map((row) => ({ ...row }));
      const missing = rows.filter(
        (row, index) =>
          !numberOf(row.hourRate) ||
          // The station changed and the rate is still the old station's (`get_rows_without_workstation_rate`).
          (stored[index] &&
            text(stored[index].workstationId) !== text(row.workstationId) &&
            numberOf(stored[index].hourRate) === numberOf(row.hourRate)),
      );
      const rates = await stationRates(
        tx,
        missing.flatMap((row) => {
          const station = text(row.workstationId);
          return station ? [station] : [];
        }),
      );
      for (const row of missing) {
        const rate = rates.get(text(row.workstationId) ?? '');
        if (rate !== undefined) row.hourRate = rate;
      }
      // Operations joined in branches are numbered by their joins (`operation-graph.ts`); the others as set_routing_id
      // (routing.py:80) numbers them.
      const ordered = [...(await orderedSteps(tx, rows))].map((row) => ({
        ...row,
      }));
      const graph = isGraph(
        ordered.map((row) => ({
          previous: text(row.previousSteps),
        })),
      );
      let sequence = 0;
      ordered.forEach((row, index) => {
        const given = numberOf(row.sequence);
        if (!given) row.sequence = sequence + 1;
        else if (!graph && sequence && given < sequence)
          throw refuse(
            'ACCOUNTING_MFG_ROUTING_SEQUENCE',
            `At row #${index + 1}: the sequence id ${given} cannot be less than previous row sequence id ${sequence}`,
            `lines.operations.${index}.sequence`,
          );
        sequence = numberOf(row.sequence);
        row.operatingCost = roundTo(
          operatingCostOf(numberOf(row.hourRate), numberOf(row.timeInMins)),
          PLACES,
        );
      });
      replaceLines('operations', ordered);
      values.operationCount = ordered.length;
    },
  };
}
