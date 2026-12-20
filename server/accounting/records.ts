import type { DatabaseConnection } from '@nocobase/db';

import {
  requestTelemetryStore,
  memoizePerRequest,
} from '../telemetry/request-store.js';
import { COMPANY_ACCOUNT_FIELDS } from './constants.js';

/** A boolean column as the three dialects return it. */
export const flag = (value: unknown): boolean =>
  value === true || value === 1 || value === '1' || value === 't';

/**
 * A `date` column as `YYYY-MM-DD`: SQLite answers the text, PostgreSQL a `Date` at midnight of the server's day (UTC or
 * local, which agree when the server runs in UTC and are told apart by the hour otherwise).
 */
export function dateText(value: unknown): string | null {
  if (typeof value === 'string') return value.slice(0, 10) || null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const utc = value.getUTCHours() === 0 && value.getUTCMinutes() === 0;
    const pad = (n: number) => String(n).padStart(2, '0');
    return utc
      ? `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`
      : `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return null;
}

/** A column read as text: a string or a number as it is, anything else the fallback. */
export const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'bigint'
      ? String(value)
      : fallback;

export const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

/** The columns of an account the rules read. */
export interface AccountRow {
  readonly id: string;
  readonly name: string;
  readonly accountNumber: string | null;
  readonly parentAccount: string | null;
  readonly isGroup: boolean;
  readonly active: boolean;
  readonly rootType: string | null;
  readonly reportType: string | null;
  readonly accountType: string | null;
  readonly accountCurrency: string | null;
  readonly freezeAccount: string | null;
  readonly balanceMustBe: string | null;
}

const ACCOUNT_COLUMNS = [
  'id',
  'name',
  'accountNumber',
  'parentAccount',
  'isGroup',
  'active',
  'rootType',
  'reportType',
  'accountType',
  'accountCurrency',
  'freezeAccount',
  'balanceMustBe',
] as const;

const accountOf = (row: Record<string, unknown>): AccountRow => ({
  id: String(row.id),
  name: String(row.name),
  accountNumber: text(row.accountNumber),
  parentAccount: text(row.parentAccount),
  isGroup: flag(row.isGroup),
  active: flag(row.active),
  rootType: text(row.rootType),
  reportType: text(row.reportType),
  accountType: text(row.accountType),
  accountCurrency: text(row.accountCurrency),
  freezeAccount: text(row.freezeAccount),
  balanceMustBe: text(row.balanceMustBe),
});

export async function readAccount(
  tx: DatabaseConnection,
  id: string,
): Promise<AccountRow | undefined> {
  const row = await tx.query
    .selectFrom('accounts')
    .select([...ACCOUNT_COLUMNS])
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
  return row ? accountOf(row) : undefined;
}

/** An account by its number, apart from `exceptId`. */
export async function accountNumbered(
  tx: DatabaseConnection,
  accountNumber: string,
  exceptId?: string,
): Promise<AccountRow | undefined> {
  let query = tx.query
    .selectFrom('accounts')
    .select([...ACCOUNT_COLUMNS])
    .where('accountNumber', '=', accountNumber);
  if (exceptId) query = query.where('id', '!=', exceptId);
  const row = await query.executeTakeFirst<Record<string, unknown>>();
  return row ? accountOf(row) : undefined;
}

const COMPANY_MEMO_KEY = 'erp2.accounting.companyRow';

/**
 * The company's row: the one company (`id` `main`), as the columns hold it. Read once per request (a submit read it
 * six times), so every check in one request sees the same row; outside a request (a job) every call reads. A write to
 * the row calls {@link forgetCompanyRow}.
 */
export function readCompanyRow(
  tx: DatabaseConnection,
): Promise<Record<string, unknown>> {
  return memoizePerRequest(COMPANY_MEMO_KEY, async () => {
    const row = await tx.query
      .selectFrom('companies')
      .selectAll()
      .where('id', '=', 'main')
      .executeTakeFirst<Record<string, unknown>>();
    if (!row) throw new Error('The company row is missing.');
    return row;
  }).then((row) => ({ ...row }));
}

/**
 * Drops the request's remembered company row; called after a write to the row, and again if that write's transaction
 * rolls back (a read between the two saw the unsaved row).
 */
export function forgetCompanyRow(tx: DatabaseConnection): void {
  const drop = (): void => {
    requestTelemetryStore.getStore()?.memo?.delete(COMPANY_MEMO_KEY);
  };
  drop();
  tx.afterRollback(drop);
}

/** The record as it will be once the write's `values` are applied to what was stored. */
export const merged = (
  before: Record<string, unknown> | undefined,
  values: Record<string, unknown>,
): Record<string, unknown> => ({ ...(before ?? {}), ...values });

/** One row of `table` by id, with the columns named. */
export async function rowOf(
  tx: DatabaseConnection,
  table: string,
  id: string,
  columns: readonly string[],
): Promise<Record<string, unknown> | undefined> {
  return tx.query
    .selectFrom(table)
    .select([...columns])
    .where('id', '=', id)
    .executeTakeFirst<Record<string, unknown>>();
}

/** Whether another row of `table` has these column values (`exceptId` is the record being saved). */
export async function otherRowHas(
  tx: DatabaseConnection,
  table: string,
  where: Readonly<Record<string, string>>,
  exceptId: string | undefined,
): Promise<boolean> {
  let query = tx.query.selectFrom(table).select(['id']);
  for (const [column, value] of Object.entries(where))
    query = query.where(column, '=', value);
  if (exceptId) query = query.where('id', '!=', exceptId);
  return Boolean(await query.executeTakeFirst<Record<string, unknown>>());
}

/** The company columns that hold this account, when any (account.py 334 to 354, `validate_default_accounts_in_company`). */
export async function companyFieldsNaming(
  tx: DatabaseConnection,
  accountId: string,
): Promise<string[]> {
  const company = await readCompanyRow(tx);
  return COMPANY_ACCOUNT_FIELDS.filter((field) => company[field] === accountId);
}

/** The account the VAT of a sale is owed on: 33311, else 3331 (TT99 and TT133 charts), the first single account found. */
export async function outputVatAccount(
  tx: DatabaseConnection,
): Promise<string | null> {
  for (const number of ['33311', '3331']) {
    const row = await tx.query
      .selectFrom('accounts')
      .select(['id'])
      .where('accountNumber', '=', number)
      .where('isGroup', '=', false)
      .limit(1)
      .executeTakeFirst<{ id: string }>();
    if (row) return row.id;
  }
  return null;
}
