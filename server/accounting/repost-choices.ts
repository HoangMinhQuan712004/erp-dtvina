import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import type { DocumentRegistry } from '../documents/registry.js';
import { dateText, flag, text } from './records.js';
import { DEFAULT_REPOST_TYPES, repostTypesOf } from './settings.js';

/**
 * The choice lists of the screens of B12 (U11-B12): what the repost form may name and what the merge form may pick. They only
 * read; the rules that refuse a wrong value stay where they were (`repost.ts`, `ledger-merge.ts`).
 */

type Row = Record<string, unknown>;
const manyRows = async (query: PromiseLike<unknown>): Promise<Row[]> =>
  (await query) as Row[];

const PAGE = 20;
const escapeLike = (value: string): string =>
  value.replace(/[\\%_]/gu, (char) => `\\${char}`);
const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

/** The types that post to the ledger: the ones a repost may name (`type.accounting` is what `readVoucher` asks for). */
export function postingTypes(registry: DocumentRegistry): string[] {
  return registry
    .list()
    .filter((type) => type.accounting !== undefined)
    .map((type) => type.key)
    .sort();
}

/** The allowed types as the setting holds them, the default four when it was never set. */
export function allowedRepostTypes(raw: unknown): string[] {
  const keys = repostTypesOf(raw);
  return keys.length ? keys : [...DEFAULT_REPOST_TYPES];
}

export interface VoucherChoice {
  readonly id: string;
  readonly code: string;
  readonly number: string;
  readonly name: string;
  readonly active: true;
  readonly postingDate: string | null;
}

/**
 * The approved vouchers of one type for the "Chứng từ" cell of a repost row (`voucher_no` of Repost Accounting Ledger Items: the
 * documents of the chosen type with `docstatus` 1). `ids` names the values a form carries, wanted or not; `search` matches the
 * number. Newest first.
 */
export async function voucherChoices(
  tx: DatabaseConnection,
  registry: DocumentRegistry,
  input: {
    readonly type: string;
    readonly search?: string | undefined;
    readonly ids?: readonly string[] | undefined;
    readonly limit?: number | undefined;
  },
): Promise<VoucherChoice[]> {
  const type = registry.get(input.type);
  if (!type?.accounting) return [];
  const limit = Math.min(Math.max(input.limit ?? PAGE, 1), 100);
  const knex = await tx.client<Knex>();
  const table =
    (await tx.collections.getPhysical(type.collection))?.tableName ??
    type.collection;
  const date = snake(String(type.accounting.postingDate));
  const query = knex(table).select('id', 'number', date);
  if (input.ids?.length) query.whereIn('id', [...input.ids]);
  else {
    query.where('status', 'approved');
    const search = input.search?.trim();
    if (search)
      query.whereRaw("lower(number) LIKE ? ESCAPE '\\'", [`%${escapeLike(search.toLowerCase())}%`]);
  }
  const rows = await manyRows(
    query.orderBy(date, 'desc').orderBy('id', 'desc').limit(limit),
  );
  return rows.map((row) => ({
    id: String(row.id),
    code: text(row.number) ?? String(row.id),
    number: text(row.number) ?? String(row.id),
    name: '',
    active: true as const,
    postingDate: dateText(row[date]),
  }));
}

export interface MergeAccountChoice {
  readonly id: string;
  readonly code: string;
  readonly number: string | null;
  readonly name: string;
  readonly active: boolean;
  readonly rootType: string | null;
  readonly accountType: string | null;
  readonly isGroup: boolean;
}

/**
 * The accounts a ledger merge may take, as `get_accounts` of the ERPNext form filters them: the same root type, the same group
 * flag and, for a ledger account, the same account type, none of `exclude` (the target and the rows already listed). With no
 * `isGroup` the filter is on the root type alone, which is what the target's own cell needs.
 */
export async function mergeAccountChoices(
  tx: DatabaseConnection,
  input: {
    readonly rootType: string;
    readonly isGroup?: boolean | undefined;
    readonly accountType?: string | undefined;
    readonly exclude?: readonly string[] | undefined;
    readonly search?: string | undefined;
    readonly ids?: readonly string[] | undefined;
    readonly limit?: number | undefined;
  },
): Promise<MergeAccountChoice[]> {
  const limit = Math.min(Math.max(input.limit ?? PAGE, 1), 100);
  let query = tx.query
    .selectFrom('accounts')
    .select([
      'id',
      'name',
      'accountNumber',
      'isGroup',
      'active',
      'rootType',
      'accountType',
    ]);
  if (input.ids?.length) query = query.where('id', 'in', [...input.ids]);
  else {
    query = query.where('rootType', '=', input.rootType).where('active', '=', true);
    if (input.isGroup !== undefined) {
      query = query.where('isGroup', '=', input.isGroup);
      if (!input.isGroup)
        query = input.accountType
          ? query.where('accountType', '=', input.accountType)
          : query.where((eb) =>
              eb.or([eb('accountType', 'is', null), eb('accountType', '=', '')]),
            );
    }
    if (input.exclude?.length)
      query = query.where('id', 'not in', [...input.exclude]);
    const search = input.search?.trim();
    if (search)
      query = query.where((eb) =>
        eb.or([
          eb('name', 'like', `%${escapeLike(search)}%`),
          eb('accountNumber', 'like', `%${escapeLike(search)}%`),
        ]),
      );
  }
  const rows = await query
    .orderBy('accountNumber')
    .orderBy('name')
    .limit(limit)
    .execute<Record<string, unknown>>();
  return rows.map((row) => ({
    id: String(row.id),
    code: text(row.accountNumber) ?? String(row.id),
    number: text(row.accountNumber),
    name: String(row.name),
    active: flag(row.active),
    rootType: text(row.rootType),
    accountType: text(row.accountType),
    isGroup: flag(row.isGroup),
  }));
}
