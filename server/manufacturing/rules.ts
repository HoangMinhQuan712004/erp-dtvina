import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import { flag, text } from '../accounting/records.js';
import type { DocumentRules } from '../documents/rules.js';
import type { ManufacturingErrorReason } from './error-reasons.js';
import { HOUR_RATE_PARTS } from './types.js';

type Row = Record<string, unknown>;

/** The hours of the longest month: the normal capacity of a station is hours of a month. */
export const MAX_CAPACITY_HOURS = 744;

const refuse = (
  reason: ManufacturingErrorReason,
  message: string,
  field: string,
): AccountingError => new AccountingError(reason, message, field);

const amount = (value: unknown): number => {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
};

/**
 * The hourly cost of a workstation (workstation.py `set_hour_rate`): the sum of the cost rows when it has any, else the total as typed.
 * Pure: given what the record holds after the write, answers the total to store. A cost is never below zero.
 */
export function hourRateOf(merged: Row): number {
  const total = amount(merged.hourRate);
  if (total < 0)
    throw refuse(
      'ACCOUNTING_MFG_COST_NEGATIVE',
      'A cost of an hour is not below zero.',
      'hourRate',
    );
  let parts = 0;
  for (const name of HOUR_RATE_PARTS) {
    const value = amount(merged[name]);
    if (value < 0)
      throw refuse(
        'ACCOUNTING_MFG_COST_NEGATIVE',
        'A cost of an hour is not below zero.',
        name,
      );
    parts += value;
  }
  return parts > 0 ? parts : total;
}

/** The hours of a month the station runs at its normal capacity: empty, or above zero and within a month. */
export function checkCapacity(value: unknown): void {
  if (value === null || value === undefined || value === '') return;
  const hours = amount(value);
  if (hours <= 0 || hours > MAX_CAPACITY_HOURS)
    throw refuse(
      'ACCOUNTING_MFG_CAPACITY_INVALID',
      `The normal capacity is hours of a month, above 0 and at most ${MAX_CAPACITY_HOURS}.`,
      'normalCapacityHours',
    );
}

async function checkLinks(tx: DatabaseConnection, merged: Row): Promise<void> {
  const warehouse = text(merged.warehouseId);
  if (warehouse) {
    const row = await tx.query
      .selectFrom('warehouses')
      .select(['isGroup'])
      .where('id', '=', warehouse)
      .executeTakeFirst<Row>();
    if (row && flag(row.isGroup))
      throw refuse(
        'ACCOUNTING_MFG_WAREHOUSE_GROUP',
        'A group warehouse holds no goods; choose a warehouse that is not a group.',
        'warehouseId',
      );
  }
  const account = text(merged.operatingComponentAccountId);
  if (account) {
    const row = await tx.query
      .selectFrom('accounts')
      .select(['isGroup'])
      .where('id', '=', account)
      .executeTakeFirst<Row>();
    if (row && flag(row.isGroup))
      throw refuse(
        'ACCOUNTING_MFG_ACCOUNT_GROUP',
        'Choose a ledger account, not a group.',
        'operatingComponentAccountId',
      );
  }
}

/**
 * Workstation (workstation.py `validate`): the hourly cost is the sum of its parts, the normal capacity is hours of a month, and the
 * warehouse and the account are not groups. The parts, the capacity and the account are hidden with Kế toán off by the feature
 * manifest, so a write that names them is refused `FIELD_NOT_ALLOWED` before this runs.
 */
export function workstationRules(): DocumentRules {
  const apply = async (
    tx: DatabaseConnection,
    merged: Row,
    values: Row,
  ): Promise<void> => {
    checkCapacity(merged.normalCapacityHours);
    await checkLinks(tx, merged);
    // The total follows the parts only when the write touched the total or a part.
    if ('hourRate' in values || HOUR_RATE_PARTS.some((name) => name in values))
      values.hourRate = hourRateOf(merged);
  };
  return {
    beforeCreate: async (context, values) =>
      apply(context.tx, { ...values }, values),
    beforeUpdate: async (context, change) =>
      apply(context.tx, { ...change.before, ...change.values }, change.values),
  };
}

/** Operation (operation.json): its default workstation is one that is on. */
export function operationRules(): DocumentRules {
  const check = async (tx: DatabaseConnection, merged: Row): Promise<void> => {
    const station = text(merged.defaultWorkstationId);
    if (!station) return;
    const row = await tx.query
      .selectFrom('workstations')
      .select(['active'])
      .where('id', '=', station)
      .executeTakeFirst<Row>();
    if (row && !flag(row.active))
      throw refuse(
        'ACCOUNTING_MFG_WORKSTATION_OFF',
        'The default workstation is switched off.',
        'defaultWorkstationId',
      );
  };
  return {
    beforeCreate: async (context, values) => check(context.tx, { ...values }),
    beforeUpdate: async (context, change) =>
      'defaultWorkstationId' in change.values
        ? check(context.tx, { ...change.before, ...change.values })
        : undefined,
  };
}
