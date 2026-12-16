import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { AuditService } from '../audit/service.js';
import type { DocumentRegistry } from '../documents/registry.js';
import { companyToday } from './company-today.js';
import {
  closeGap,
  lockTree,
  moveNode,
  readNode,
  treeSql,
} from '../documents/tree.js';
import { COMPANY_ACCOUNT_FIELDS } from './constants.js';
import { AccountingError } from './errors.js';
import { GL_TABLE, PLE_TABLE } from './ledger-sql.js';
import { forgetCompanyRow, readAccount } from './records.js';

/**
 * `merge_account` of account.py (669 to 799) and what `frappe.rename_doc(merge=1)` does around it: the account `fromId` goes and the
 * account `intoId` takes its place everywhere a record named it (docs/design/accounting-fields/gd2-so-ky-chieu.md 6.2).
 *
 * The order is ERPNext's: the system must be idle (`_ensure_idle_system`), the two accounts must be mergeable
 * (`validate_accounts_can_be_merged`), the balance the target would hold must be allowed (`validate_balance_after_merge`), a group
 * that holds the target hands it to its own parent (`parent_account`), every reference moves, the old account is deleted.
 * erp2's differences: the one company (so no company in the merge properties); the idle test reads the **latest** ledger row
 * (ERPNext's `get_value` returns an arbitrary one); the refusal while a period closing voucher is running is erp2's own, because the
 * days of a closing read the accounts.
 */

export interface AccountColumn {
  readonly table: string;
  readonly column: string;
}

/**
 * The columns that name an account and are not a catalog link of a document type (those come from the registry): the two ledgers, the
 * closing balances, the account rows of an unreconcile (kept as text, not as a link) and the company's default accounts. A test
 * (`tests/server/accounting-ledger-merge.test.ts`) reads every column of the schema and fails when one that names an account is in
 * neither this list nor the registry's.
 */
export const STATIC_ACCOUNT_COLUMNS: readonly AccountColumn[] = [
  { table: GL_TABLE, column: 'account' },
  { table: PLE_TABLE, column: 'account' },
  { table: 'account_closing_balances', column: 'account' },
  { table: 'unreconcile_payment_entries', column: 'account' },
  // The account an auto-reconciliation allocation booked its exchange difference to (Link Account of ERPNext's log allocation).
  { table: 'process_payment_reconciliation_log_allocations', column: 'difference_account' },
  // Where a stock count books what is missing and what is over (Thiết lập kho).
  { table: 'stock_settings', column: 'stock_count_shortage_account' },
  { table: 'stock_settings', column: 'stock_count_surplus_account' },
  ...COMPANY_ACCOUNT_FIELDS.map((name) => ({
    table: 'companies',
    column: snake(name),
  })),
];

function snake(name: string): string {
  return name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);
}

/**
 * Every column that holds an account: the catalog links of every document type and of its lines (an account is a catalog of the
 * registry), and {@link STATIC_ACCOUNT_COLUMNS}. The account catalog's own tree column is moved by the tree code, not here.
 */
export async function accountReferenceColumns(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
): Promise<AccountColumn[]> {
  const found = new Map<string, AccountColumn>();
  const add = (item: AccountColumn): void => {
    found.set(`${item.table}.${item.column}`, item);
  };
  for (const item of STATIC_ACCOUNT_COLUMNS) add(item);
  const physical = async (collection: string): Promise<string> =>
    (await tx.collections.getPhysical(collection))?.tableName ??
    snake(collection);
  for (const type of registry.list()) {
    if (type.key === 'account') continue;
    const sources = [
      { collection: type.collection, fields: type.fields },
      ...type.lines.map((line) => ({
        collection: line.collection,
        fields: line.fields,
      })),
    ];
    for (const source of sources)
      for (const [name, definition] of Object.entries(source.fields))
        if (definition.type === 'catalog' && definition.catalog === 'account')
          add({ table: await physical(source.collection), column: snake(name) });
  }
  return [...found.values()];
}

/** Tests move the idle window (ERPNext skips the check in its tests, `frappe.in_test`): 5 minutes in production, none in tests. */
let idleOverride: number | undefined;
export function setMergeIdleMinutes(minutes: number | undefined): void {
  idleOverride = minutes;
}
const idleMinutes = (): number =>
  idleOverride ?? (process.env.NODE_ENV === 'test' ? 0 : 5);

type Row = Record<string, unknown>;

/** `_ensure_idle_system`: no ledger row was written in the last five minutes; on PostgreSQL writers are blocked while this runs. */
async function ensureIdleSystem(
  tx: DatabaseConnection,
  now: Date,
): Promise<void> {
  const knex = await tx.client<Knex>();
  if (tx.dialect === 'postgres') {
    try {
      await knex.raw(`LOCK TABLE ${GL_TABLE} IN EXCLUSIVE MODE NOWAIT`);
    } catch {
      // `NOWAIT` fails at once when a writer holds the table: the system is in use.
      throw new AccountingError(
        'ACCOUNTING_MERGE_NOT_IDLE',
        'This operation is not allowed while the system is actively being used. Please wait for 5 minutes before retrying.',
      );
    }
  }
  const minutes = idleMinutes();
  if (minutes <= 0) return;
  const row = (await knex(GL_TABLE).max({ last: 'created_at' }).first()) as
    | Row
    | undefined;
  if (!row?.last) return;
  // The column holds a Date (PostgreSQL) or the milliseconds as text (SQLite).
  const raw: unknown = row.last;
  const text = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : '';
  const at =
    raw instanceof Date
      ? raw.getTime()
      : /^\d+(\.\d+)?$/u.test(text)
        ? Number(text)
        : Date.parse(text);
  const last = new Date(at);
  if (Number.isFinite(at) && at > now.getTime() - minutes * 60_000)
    throw new AccountingError(
      'ACCOUNTING_MERGE_NOT_IDLE',
      `The last ledger entry was written at ${last.toISOString()}. This operation is not allowed while the system is actively being used. Please wait for ${minutes} minutes before retrying.`,
      undefined,
      { lastEntryAt: last.toISOString(), minutes },
    );
}

/** `get_balance_on` for a group or ledger account: the debit minus the credit of its own and its descendants' live entries up to today. */
async function balanceOn(
  tx: DatabaseConnection,
  node: { readonly lft: number; readonly rgt: number },
  today: string,
): Promise<number> {
  const knex = await tx.client<Knex>();
  const ids = (await knex('accounts')
    .select('id')
    .where('lft', '>=', node.lft)
    .where('rgt', '<=', node.rgt)) as Row[];
  if (!ids.length) return 0;
  const row = (await knex(GL_TABLE)
    .sum({ debit: 'debit', credit: 'credit' })
    .where('is_cancelled', false)
    .where('posting_date', '<=', today)
    .whereIn(
      'account',
      ids.map((item) => String(item.id)),
    )
    .first()) as Row | undefined;
  return Number(row?.debit ?? 0) - Number(row?.credit ?? 0);
}

export interface MergeContext {
  readonly registry: DocumentRegistry;
  readonly audit: AuditService | undefined;
  readonly now?: () => Date;
}

/**
 * Merges `fromId` into `intoId` inside `tx`. The tree is locked first. Every refusal is an {@link AccountingError}: the mismatches
 * keep `ACCOUNTING_ACCOUNT_MERGE` (the code of the first version of the route), the others are `ACCOUNTING_MERGE_*`.
 */
export async function mergeAccountIn(
  tx: DatabaseConnection,
  context: MergeContext,
  fromId: string,
  intoId: string,
): Promise<{ id: string; moved: number }> {
  const merge = (message: string) =>
    new AccountingError('ACCOUNTING_ACCOUNT_MERGE', message, 'into');
  const type = context.registry.get('account');
  if (!type) throw new Error('The account type is not registered.');
  const sql = await treeSql(tx, type);
  await lockTree(sql);
  const now = context.now?.() ?? new Date();
  await ensureIdleSystem(tx, now);
  if (fromId === intoId) throw merge('An account cannot be merged into itself.');
  const old = await readAccount(tx, fromId);
  const next = await readAccount(tx, intoId);
  if (!old || !next) throw merge('The account does not exist.');
  if (!old.parentAccount)
    throw new AccountingError(
      'ACCOUNTING_ACCOUNT_ROOT_NOT_EDITABLE',
      'A root account cannot be merged.',
      'from',
    );
  if (
    old.isGroup !== next.isGroup ||
    old.rootType !== next.rootType ||
    (old.accountCurrency ?? '') !== (next.accountCurrency ?? '') ||
    (!old.isGroup && (old.accountType ?? '') !== (next.accountType ?? ''))
  )
    throw merge(
      'Merging is only possible if both accounts have the same group flag, root type, currency and, for ledger accounts, account type.',
    );
  const knex: Knex = await tx.client<Knex>();
  const running: unknown = await knex('period_closing_vouchers')
    .where({ status: 'approved', gle_processing_status: 'inProgress' })
    .first('id');
  if (running)
    throw new AccountingError(
      'ACCOUNTING_MERGE_CLOSING_RUNNING',
      'A period closing voucher is still being processed: wait for it to end before merging accounts.',
    );
  const oldNode = (await readNode(sql, fromId))!;
  const nextNode = (await readNode(sql, intoId))!;
  // `validate_balance_after_merge`: what the target would hold must agree with its `balance_must_be`.
  if (next.balanceMustBe) {
    const today = companyToday(now);
    const balance =
      oldNode.lft <= nextNode.lft && nextNode.rgt <= oldNode.rgt
        ? await balanceOn(tx, oldNode, today)
        : nextNode.lft <= oldNode.lft && oldNode.rgt <= nextNode.rgt
          ? await balanceOn(tx, nextNode, today)
          : (await balanceOn(tx, oldNode, today)) +
            (await balanceOn(tx, nextNode, today));
    if (
      (balance > 0 && next.balanceMustBe === 'credit') ||
      (balance < 0 && next.balanceMustBe === 'debit')
    )
      throw new AccountingError(
        'ACCOUNTING_MERGE_BALANCE',
        `Cannot merge into ${next.name}. Its balance after the merge would be in ${balance > 0 ? 'debit' : 'credit'}, but its Balance must be is ${next.balanceMustBe}.`,
        'into',
        { balance, balanceMustBe: next.balanceMustBe },
      );
  }
  // A group that holds the target hands it to its own parent first, so the branch can move under the target.
  if (old.isGroup && nextNode.lft > oldNode.lft && nextNode.rgt < oldNode.rgt) {
    await moveNode(sql, nextNode, old.parentAccount);
    await tx.query
      .updateTable('accounts')
      .set({ parentAccount: old.parentAccount, oldParent: old.parentAccount })
      .where('id', '=', intoId)
      .execute();
  }
  const children = (
    await tx.query
      .selectFrom('accounts')
      .select(['id'])
      .where('parentAccount', '=', fromId)
      .execute<{ id: string }>()
  ).map((row) => row.id);
  for (const child of children) {
    await moveNode(sql, (await readNode(sql, child))!, intoId);
    await tx.query
      .updateTable('accounts')
      .set({ parentAccount: intoId, oldParent: intoId })
      .where('id', '=', child)
      .execute();
  }
  // `rename_doc(merge=1)`: every column that names the old account now names the new one.
  let moved = 0;
  for (const { table, column } of await accountReferenceColumns(
    tx,
    context.registry,
  )) {
    if (!(await knex.schema.hasColumn(table, column))) continue;
    moved += Number(
      await knex(table).where(column, fromId).update({ [column]: intoId }),
    );
  }
  // The company's account fields may have moved: the request's remembered company row is out of date.
  forgetCompanyRow(tx);
  const gone = (await readNode(sql, fromId))!;
  await tx.query.deleteFrom('accounts').where('id', '=', fromId).execute();
  await closeGap(sql, gone);
  await context.audit?.record(tx, {
    category: 'admin',
    action: 'accounting.accountMerge',
    objectType: 'account',
    objectId: intoId,
    objectLabel: next.name,
    changes: { fields: { merged: { from: old.name, to: next.name } } },
  });
  return { id: intoId, moved };
}
