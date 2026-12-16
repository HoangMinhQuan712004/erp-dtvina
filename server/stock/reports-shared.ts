/* eslint-disable @typescript-eslint/no-unsafe-member-access --
   Raw knex rows, narrowed where they are read (as in `panels.ts`). */
import type { Knex } from 'knex';

import { numberOf } from '../accounting/posting-math.js';
import { dateText } from '../accounting/records.js';
import type { StockContext } from './context.js';

/**
 * What the stock reports (K3: Sổ kho, Tồn kho, the two books, the comparison with the general ledger, the home of Kho) share:
 * the caller's reach over items and warehouses, the warehouse tree, the stock account of a pair, and the one rule that
 * decides whether a ledger row is a receipt or an issue (`.agents/rules/stock.md`, "K3").
 */

export const LEDGER = 'stock_ledger_entries';
export const BINS = 'stock_bins';

/** The most rows one report page carries, and the count after which "N dòng" is written "N+" (performance.md: no count of a whole table). */
export const MAX_PAGE = 200;
export const COUNT_CAP = 10_000;

/** The records of a kind the caller may see: `null` is all of them (an unrestricted scope), a set is only those. */
export interface Reach {
  readonly items: ReadonlySet<string> | null;
  readonly warehouses: ReadonlySet<string> | null;
}

export const EVERYTHING: Reach = { items: null, warehouses: null };

export type Row = Record<string, unknown>;

export const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null;

export const dateOf = (value: unknown): string | null => dateText(value);

export const moneyOf = (value: unknown): number => {
  const parsed = numberOf(value);
  return Math.round(parsed * 1e4) / 1e4;
};

/** `YYYY-MM-DD` of a day shifted by `days` (calendar arithmetic only, no time zone). */
export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string): number =>
  Math.round(
    (new Date(`${to}T00:00:00Z`).getTime() -
      new Date(`${from}T00:00:00Z`).getTime()) /
      86_400_000,
  );

/** A receipt by the sign of its quantity; a row with no quantity (a revaluation) by the sign of its value. */
export const isReceipt = (qty: number, value: number): boolean =>
  qty > 0 || (qty === 0 && value > 0);

/** Applies the reach of the caller to a query on the ledger or the bins (`item_code`, `warehouse`). */
export function restrict(
  query: Knex.QueryBuilder,
  reach: Reach,
  alias = '',
): Knex.QueryBuilder {
  const prefix = alias ? `${alias}.` : '';
  if (reach.items) query.whereIn(`${prefix}item_code`, [...reach.items]);
  if (reach.warehouses)
    query.whereIn(`${prefix}warehouse`, [...reach.warehouses]);
  return query;
}

/** `id` of a warehouse and every warehouse under it (the tree is small; one read). */
export async function warehouseTree(
  knex: Knex,
  root: string,
): Promise<string[]> {
  const rows: Row[] = await knex<Row>('warehouses').select(
    'id',
    'parent_warehouse',
  );
  const children = new Map<string, string[]>();
  for (const row of rows) {
    const parent = text(row.parent_warehouse);
    if (!parent) continue;
    const list = children.get(parent) ?? [];
    list.push(String(row.id));
    children.set(parent, list);
  }
  const out = [root];
  for (let index = 0; index < out.length && out.length < 5000; index += 1)
    out.push(...(children.get(out[index]) ?? []));
  return out;
}

/** `id` of an item group and every group under it. */
export async function itemGroupTree(
  knex: Knex,
  root: string,
): Promise<string[]> {
  const rows: Row[] = await knex<Row>('item_groups').select(
    'id',
    'parent_item_group',
  );
  const children = new Map<string, string[]>();
  for (const row of rows) {
    const parent = text(row.parent_item_group);
    if (!parent) continue;
    const list = children.get(parent) ?? [];
    list.push(String(row.id));
    children.set(parent, list);
  }
  const out = [root];
  for (let index = 0; index < out.length && out.length < 5000; index += 1)
    out.push(...(children.get(out[index]) ?? []));
  return out;
}

export interface StockAccount {
  readonly id: string;
  readonly number: string | null;
  readonly name: string | null;
}

/**
 * The stock account of a pair (item, warehouse), the way `gl.ts` looks it up (item, item group when the company keeps item-wise accounts,
 * then the warehouse and its parents, then the company). Everything is loaded once, so a report of thousands of pairs asks nothing more.
 */
export interface AccountMap {
  /** The account a pair posts to, `null` when none is set. */
  of(itemCode: string, warehouse: string): StockAccount | null;
  /** Every account any warehouse or item may post to, for the choice in the screens. */
  all(): StockAccount[];
  /** The warehouses whose own (warehouse-level) account is `account`, for the comparison of the general ledger. */
  warehousesOf(account: string): string[];
}

export async function accountMap(
  knex: Knex,
  context: StockContext,
): Promise<AccountMap> {
  const warehouses: Row[] = await knex<Row>('warehouses').select(
    'id',
    'account',
    'parent_warehouse',
  );
  const byWarehouse = new Map(
    warehouses.map((row) => [
      String(row.id),
      { account: text(row.account), parent: text(row.parent_warehouse) },
    ]),
  );
  const accounts: Row[] = await knex<Row>('accounts').select(
    'id',
    'account_number',
    'name',
  );
  const named = new Map<string, StockAccount>(
    accounts.map((row) => [
      String(row.id),
      {
        id: String(row.id),
        number: text(row.account_number),
        name: text(row.name),
      },
    ]),
  );
  const accountById = (id: string | null): StockAccount | null =>
    id ? (named.get(id) ?? { id, number: null, name: null }) : null;
  const itemOwn = new Map<string, string>();
  const groupOwn = new Map<string, string>();
  const itemGroup = new Map<string, string>();
  if (context.company.itemWiseAccounts) {
    for (const row of await knex<Row>('item_default_rows')
      .whereNotNull('default_inventory_account')
      .select('document_id', 'default_inventory_account'))
      itemOwn.set(
        String(row.document_id),
        String(row.default_inventory_account),
      );
    for (const row of await knex<Row>('item_group_default_rows')
      .whereNotNull('default_inventory_account')
      .select('document_id', 'default_inventory_account'))
      groupOwn.set(
        String(row.document_id),
        String(row.default_inventory_account),
      );
    if (groupOwn.size)
      for (const row of await knex<Row>('items')
        .whereNotNull('item_group')
        .select('id', 'item_group'))
        itemGroup.set(String(row.id), String(row.item_group));
  }
  const ofWarehouse = new Map<string, string | null>();
  const warehouseAccount = (id: string): string | null => {
    if (ofWarehouse.has(id)) return ofWarehouse.get(id) ?? null;
    let current: string | null = id;
    let found: string | null = null;
    for (let depth = 0; current && depth < 12 && !found; depth += 1) {
      const row = byWarehouse.get(current);
      found = row?.account ?? null;
      current = row?.parent ?? null;
    }
    found ??= context.company.defaultInventoryAccount;
    ofWarehouse.set(id, found);
    return found;
  };
  return {
    of(itemCode, warehouse) {
      if (context.company.itemWiseAccounts) {
        const own = itemOwn.get(itemCode);
        if (own) return accountById(own);
        const group = itemGroup.get(itemCode);
        const inherited = group ? groupOwn.get(group) : undefined;
        if (inherited) return accountById(inherited);
      }
      return accountById(warehouseAccount(warehouse));
    },
    all() {
      const used = new Set<string>();
      for (const id of byWarehouse.keys()) {
        const account = warehouseAccount(id);
        if (account) used.add(account);
      }
      for (const id of [...itemOwn.values(), ...groupOwn.values()])
        used.add(id);
      return [...used]
        .map((id) => accountById(id))
        .filter((account): account is StockAccount => account !== null)
        .sort((a, b) => (a.number ?? '').localeCompare(b.number ?? ''));
    },
    warehousesOf(account) {
      return [...byWarehouse.keys()].filter(
        (id) => warehouseAccount(id) === account,
      );
    },
  };
}

/** The names a page of ledger rows or balances shows, read for just the ids on the page. */
export interface Names {
  readonly items: Map<
    string,
    {
      readonly code: string | null;
      readonly name: string | null;
      readonly uom: string | null;
      readonly uomName: string | null;
      readonly group: string | null;
      readonly valuationMethod: string | null;
    }
  >;
  readonly warehouses: Map<string, string | null>;
}

export async function namesOf(
  knex: Knex,
  items: readonly string[],
  warehouses: readonly string[],
): Promise<Names> {
  // A big list is read whole (one scan of a small table) instead of through an `IN` of thousands of parameters.
  const unique = [...new Set(items)];
  const itemQuery = knex<Row>('items').select(
    'id',
    'code',
    'name',
    'uom',
    'item_group',
    'valuation_method',
  );
  const itemRows: Row[] = unique.length
    ? await (unique.length > 500 ? itemQuery : itemQuery.whereIn('id', unique))
    : [];
  const uomIds = [
    ...new Set(itemRows.map((row) => text(row.uom)).filter(Boolean)),
  ] as string[];
  const uoms = new Map<string, string | null>(
    (uomIds.length
      ? await knex<Row>('uoms').whereIn('id', uomIds).select('id', 'name')
      : []
    ).map((row) => [String(row.id), text(row.name)]),
  );
  const warehouseRows: Row[] = warehouses.length
    ? await knex<Row>('warehouses').select('id', 'name')
    : [];
  return {
    items: new Map(
      itemRows.map((row) => [
        String(row.id),
        {
          code: text(row.code),
          name: text(row.name),
          uom: text(row.uom),
          uomName: text(row.uom) ? (uoms.get(String(row.uom)) ?? null) : null,
          group: text(row.item_group),
          valuationMethod: text(row.valuation_method),
        },
      ]),
    ),
    warehouses: new Map(
      warehouseRows.map((row) => [String(row.id), text(row.name)]),
    ),
  };
}

/**
 * The last live row of each pair (item, warehouse) on or before `day`: its running quantity and value. Today's answer is the bin;
 * an earlier day is read from the ledger, by one index probe per pair on PostgreSQL and by a window on the other dialects.
 */
export async function balancesAt(
  knex: Knex,
  day: string,
  filter: {
    readonly reach: Reach;
    readonly items?: readonly string[] | undefined;
    readonly warehouses?: readonly string[] | undefined;
  },
): Promise<
  { itemCode: string; warehouse: string; qty: number; value: number }[]
> {
  const where = (query: Knex.QueryBuilder, alias: string) => {
    restrict(query, filter.reach, alias);
    if (filter.items) query.whereIn(`${alias}.item_code`, [...filter.items]);
    if (filter.warehouses)
      query.whereIn(`${alias}.warehouse`, [...filter.warehouses]);
    return query;
  };
  let rows: Row[];
  if (/^(pg|postgres)/u.test(String(knex.client.config.client))) {
    const bins = where(knex(`${BINS} as b`), 'b').select(
      'b.item_code',
      'b.warehouse',
    );
    rows = await knex
      .select('p.item_code', 'p.warehouse', 'l.qty', 'l.value')
      .from(bins.as('p'))
      .joinRaw(
        `cross join lateral (select s.qty_after_transaction as qty, s.stock_value as value from ${LEDGER} s where s.item_code = p.item_code and s.warehouse = p.warehouse and s.is_cancelled = false and s.posting_date <= ? order by s.posting_datetime desc, s.seq desc limit 1) l`,
        [day],
      );
  } else {
    const inner = where(knex(`${LEDGER} as s`), 's')
      .where('s.is_cancelled', false)
      .where('s.posting_date', '<=', day)
      .select(
        's.item_code',
        's.warehouse',
        's.qty_after_transaction as qty',
        's.stock_value as value',
        knex.raw(
          'row_number() over (partition by s.item_code, s.warehouse order by s.posting_datetime desc, s.seq desc) as rn',
        ),
      );
    rows = await knex
      .select('item_code', 'warehouse', 'qty', 'value')
      .from(inner.as('x'))
      .where('rn', 1);
  }
  return rows.map((row) => ({
    itemCode: String(row.item_code),
    warehouse: String(row.warehouse),
    qty: moneyOf(row.qty),
    value: moneyOf(row.value),
  }));
}
