import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { AccountingError } from '../../../accounting/errors.js';
import { dateText, text } from '../../../accounting/records.js';
import { INSPECTIONS } from './types.js';

type Row = Record<string, unknown>;

/** The states of a paper that counts. */
export const IN_FORCE = ['approved', 'active', 'completed'];

export interface LatestInspection {
  readonly id: string;
  readonly number: string;
  /** Null for an inspection of the order as a whole. */
  readonly operationId: string | null;
  readonly result: 'pass' | 'fail';
  readonly inspectedOn: string | null;
  /** Failed, and let pass by somebody who runs the production. */
  readonly waived: boolean;
}

/** As many values as one statement takes on either database without a thought. */
const MOST = 500;

/**
 * The newest confirmed inspection of each operation of an order, and of the order as a whole, the newest first: by the day of the
 * check, then by which was confirmed last. By order, for those that have any.
 */
export async function latestInspectionsOf(
  connection: DatabaseConnection,
  workOrderIds: readonly string[],
): Promise<Map<string, LatestInspection[]>> {
  const found = new Map<string, LatestInspection[]>();
  for (let from = 0; from < workOrderIds.length; from += MOST) {
    const orders = new Map<string, Row[]>();
    for (const row of await inspectionsOf(
      connection,
      workOrderIds.slice(from, from + MOST),
    )) {
      const id = String(row.workOrderId);
      orders.set(id, [...(orders.get(id) ?? []), row]);
    }
    for (const [id, rows] of orders) found.set(id, newestOf(rows));
  }
  return found;
}

export const latestInspections = async (
  connection: DatabaseConnection,
  workOrderId: string,
): Promise<LatestInspection[]> =>
  (await latestInspectionsOf(connection, [workOrderId])).get(workOrderId) ?? [];

const inspectionsOf = (
  connection: DatabaseConnection,
  workOrderIds: readonly string[],
): Promise<Row[]> =>
  connection.query
    .selectFrom(INSPECTIONS)
    .select([
      'id',
      'workOrderId',
      'number',
      'operationId',
      'result',
      'inspectedOn',
      'waivedAt',
    ])
    .where('workOrderId', 'in', [...workOrderIds])
    .where('status', 'in', IN_FORCE)
    .orderBy('inspectedOn', 'desc')
    .orderBy('statusChangedAt', 'desc')
    .orderBy('createdAt', 'desc')
    .orderBy('number', 'desc')
    .execute<Row>();

/** The first of each operation of rows that come newest first. */
function newestOf(rows: readonly Row[]): LatestInspection[] {
  const newest = new Map<string | null, LatestInspection>();
  for (const row of rows) {
    const operationId = text(row.operationId);
    if (newest.has(operationId)) continue;
    newest.set(operationId, {
      id: String(row.id),
      number: text(row.number) ?? '',
      operationId,
      result: row.result === 'fail' ? 'fail' : 'pass',
      inspectedOn: dateText(row.inspectedOn),
      waived: Boolean(row.waivedAt),
    });
  }
  return [...newest.values()];
}

/** It keeps the finished goods of its order out: one operation that failed is enough, whatever the others did. */
export const holds = ({ result, waived }: LatestInspection): boolean =>
  result === 'fail' && !waived;

/** An inspection and an entry of the same order wait for each other, so the entry never misses a failure confirmed beside it. */
export async function lockOrder(
  tx: DatabaseConnection,
  workOrderId: string,
): Promise<void> {
  const knex = await tx.client<Knex>();
  await knex('work_orders').where('id', workOrderId).forUpdate().first('id');
}

/** Before finished goods come in. An order nobody inspected passes. */
export async function checkEntry(
  tx: DatabaseConnection,
  entryId: string,
): Promise<void> {
  const entry = await tx.query
    .selectFrom('manufactureEntries')
    .select(['workOrderId'])
    .where('id', '=', entryId)
    .executeTakeFirst<Row>();
  const workOrderId = text(entry?.workOrderId);
  if (!workOrderId) return;
  await lockOrder(tx, workOrderId);
  const failed = (await latestInspections(tx, workOrderId)).find(holds);
  if (!failed) return;
  throw new AccountingError(
    'ACCOUNTING_DTV_KCS_FAILED',
    `The inspection ${failed.number} failed: inspect the same operation again, or let it pass.`,
    undefined,
    { number: failed.number },
  );
}
