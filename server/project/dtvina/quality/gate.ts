import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { AccountingError } from '../../../accounting/errors.js';
import { dateText, text } from '../../../accounting/records.js';
import { INSPECTIONS } from './types.js';

type Row = Record<string, unknown>;

const IN_FORCE = ['approved', 'active', 'completed'];

export interface LatestInspection {
  readonly id: string;
  readonly number: string;
  readonly result: 'pass' | 'fail';
  readonly inspectedOn: string | null;
  /** Failed, and let pass by somebody who runs the production. */
  readonly waived: boolean;
}

/** The newest confirmed inspection of an order: by the day of the check, then by which was written last. */
export async function latestInspection(
  connection: DatabaseConnection,
  workOrderId: string,
): Promise<LatestInspection | null> {
  const row = await connection.query
    .selectFrom(INSPECTIONS)
    .select(['id', 'number', 'result', 'inspectedOn', 'waivedAt'])
    .where('workOrderId', '=', workOrderId)
    .where('status', 'in', IN_FORCE)
    .orderBy('inspectedOn', 'desc')
    .orderBy('createdAt', 'desc')
    .orderBy('number', 'desc')
    .limit(1)
    .executeTakeFirst<Row>();
  return row
    ? {
        id: String(row.id),
        number: text(row.number) ?? '',
        result: row.result === 'fail' ? 'fail' : 'pass',
        inspectedOn: dateText(row.inspectedOn),
        waived: Boolean(row.waivedAt),
      }
    : null;
}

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
  const latest = await latestInspection(tx, workOrderId);
  if (latest?.result !== 'fail' || latest.waived) return;
  throw new AccountingError(
    'ACCOUNTING_DTV_KCS_FAILED',
    `The inspection ${latest.number} failed: inspect again, or let it pass.`,
    undefined,
    { number: latest.number },
  );
}
