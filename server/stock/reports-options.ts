import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { readStockContext } from './context.js';
import { accountMap, text, type Reach, type Row } from './reports-shared.js';

/**
 * The choices of the filters of the stock reports (K3): the items and warehouses the caller may open, the item groups and the stock
 * accounts, in the shape the pickers read (`CatalogOption`). Twenty at a time, searched by code or name.
 */
export interface ReportOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly active: boolean;
  readonly number?: string | null;
}

const PAGE = 20;

export async function reportOptions(
  connection: DatabaseConnection,
  kind: 'item' | 'warehouse' | 'itemGroup' | 'account',
  input: {
    readonly search?: string | undefined;
    readonly ids?: readonly string[] | undefined;
    readonly reach: Reach;
  },
): Promise<ReportOption[]> {
  const knex = await connection.client<Knex>();
  const needle = input.search?.trim().toLocaleLowerCase('vi') ?? '';
  if (kind === 'account') {
    const accounts = (
      await accountMap(knex, await readStockContext(connection))
    ).all();
    return accounts
      .filter((account) =>
        input.ids?.length
          ? input.ids.includes(account.id)
          : !needle ||
            `${account.number ?? ''} ${account.name ?? ''}`
              .toLocaleLowerCase('vi')
              .includes(needle),
      )
      .slice(0, PAGE)
      .map((account) => ({
        id: account.id,
        code: account.number ?? '',
        name: account.name ?? '',
        active: true,
        number: account.number,
      }));
  }
  const table =
    kind === 'item'
      ? 'items'
      : kind === 'warehouse'
        ? 'warehouses'
        : 'item_groups';
  const query = knex(table).select(
    'id',
    'name',
    ...(kind === 'item' ? ['code'] : []),
  );
  const scope =
    kind === 'item'
      ? input.reach.items
      : kind === 'warehouse'
        ? input.reach.warehouses
        : null;
  if (scope) query.whereIn('id', [...scope]);
  if (input.ids?.length) query.whereIn('id', [...input.ids]);
  else {
    if (needle) {
      const like = `%${needle.replace(/[%_\\]/gu, '\\$&')}%`;
      query.where((builder) => {
        builder.whereRaw("lower(name) like ? escape '\\'", [like]);
        if (kind === 'item')
          builder.orWhereRaw("lower(code) like ? escape '\\'", [like]);
      });
    }
    query.orderBy('name').limit(PAGE);
  }
  return ((await query) as Row[]).map((row) => ({
    id: String(row.id),
    code: text(row.code) ?? '',
    name: text(row.name) ?? '',
    active: true,
  }));
}
