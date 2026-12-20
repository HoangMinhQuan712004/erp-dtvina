/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by text() and numberOf() */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { numberOf, roundTo } from '../accounting/posting-math.js';
import { dateText, flag, text } from '../accounting/records.js';
import { stockError } from './errors.js';

export type Row = Record<string, unknown>;

export { dateText, flag, text, numberOf, roundTo };

/** The stored form of a time of day `HH:mm:ss` in the company's calendar (`Asia/Ho_Chi_Minh`). */
export const timeNow = (now: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(now);

/** A time of a row as `HH:mm:ss`, `00:00:00` when it holds none. */
export const timeText = (value: unknown): string => {
  const raw = text(value);
  if (!raw || !/^\d\d:\d\d(:\d\d)?/u.test(raw)) return '00:00:00';
  return raw.length === 5 ? `${raw}:00` : raw.slice(0, 8);
};

/** The refusal of a cell: `lines.<key>.<index>.<field>`, the index counting from 0 (documents.md, "A rule's refusal names its cell"). */
export const cell = (line: string, index: number, field: string): string =>
  `lines.${line}.${index}.${field}`;

/** An item as a voucher reads it. */
export interface VoucherItem {
  readonly id: string;
  readonly name: string;
  readonly uom: string | null;
  readonly itemGroup: string | null;
  readonly itemGroupName: string | null;
  readonly isStockItem: boolean;
  readonly active: boolean;
  readonly valuationRate: number;
  readonly valuationMethod: string | null;
  /** K1c: kept by batch. */
  readonly hasBatchNo: boolean;
  /** K57b: kept by serial number. */
  readonly hasSerialNo: boolean;
}

export async function readItems(
  tx: DatabaseConnection,
  codes: readonly string[],
): Promise<Map<string, VoucherItem>> {
  const knex = await tx.client<Knex>();
  const found = new Map<string, VoucherItem>();
  const unique = [...new Set(codes)];
  for (let at = 0; at < unique.length; at += 500) {
    const rows = (await knex('items')
      .leftJoin('item_groups', 'item_groups.id', 'items.item_group')
      .whereIn('items.id', unique.slice(at, at + 500))
      .select(
        'items.id as id',
        'items.name as name',
        'items.uom as uom',
        'items.item_group as item_group',
        'item_groups.name as item_group_name',
        'items.is_stock_item as is_stock_item',
        'items.active as active',
        'items.valuation_rate as valuation_rate',
        'items.valuation_method as valuation_method',
        'items.has_batch_no as has_batch_no',
        'items.has_serial_no as has_serial_no',
      ));
    for (const row of rows)
      found.set(String(row.id), {
        id: String(row.id),
        name: String(text(row.name) ?? ''),
        uom: text(row.uom),
        itemGroup: text(row.item_group),
        itemGroupName: text(row.item_group_name),
        isStockItem: flag(row.is_stock_item),
        active: flag(row.active),
        valuationRate: numberOf(row.valuation_rate),
        valuationMethod: text(row.valuation_method),
        hasBatchNo: flag(row.has_batch_no),
        hasSerialNo: flag(row.has_serial_no),
      });
  }
  return found;
}

export interface VoucherWarehouse {
  readonly id: string;
  readonly name: string;
  readonly isGroup: boolean;
  readonly warehouseType: string | null;
  readonly defaultInTransitWarehouse: string | null;
}

export async function readWarehouses(
  tx: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, VoucherWarehouse>> {
  const knex = await tx.client<Knex>();
  const found = new Map<string, VoucherWarehouse>();
  const unique = [...new Set(ids)];
  for (let at = 0; at < unique.length; at += 500) {
    const rows = (await knex('warehouses')
      .whereIn('id', unique.slice(at, at + 500))
      .select('id', 'name', 'is_group', 'warehouse_type', 'default_in_transit_warehouse'));
    for (const row of rows)
      found.set(String(row.id), {
        id: String(row.id),
        name: String(text(row.name) ?? ''),
        isGroup: flag(row.is_group),
        warehouseType: text(row.warehouse_type),
        defaultInTransitWarehouse: text(row.default_in_transit_warehouse),
      });
  }
  return found;
}

/** Whether a warehouse is of the kind `transit` (the one the code knows, `warehouseTypes`). */
export const isTransit = (warehouse: VoucherWarehouse | undefined): boolean =>
  warehouse?.warehouseType === 'transit' || warehouse?.warehouseType === 'Kho đang đi đường';

/**
 * The account facing a stock account (stock_entry_detail.py 147, `validate_expense_account`): never a stock account, and an
 * opening entry takes one of the balance sheet.
 */
export async function assertCounterAccount(
  tx: DatabaseConnection,
  accountId: string,
  options: { readonly opening: boolean; readonly field: string },
): Promise<void> {
  const knex = await tx.client<Knex>();
  const row = (await knex('accounts')
    .where('id', accountId)
    .first('account_type', 'report_type', 'is_group'));
  if (!row)
    throw stockError('ACCOUNTING_STOCK_ENTRY_ACCOUNT', `Account ${accountId} does not exist.`, options.field);
  if (text(row.account_type) === 'stock')
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_ACCOUNT',
      'The account facing the stock account may not be a stock account.',
      options.field,
    );
  if (options.opening && text(row.report_type) !== 'balanceSheet')
    throw stockError(
      'ACCOUNTING_STOCK_ENTRY_ACCOUNT',
      'An opening entry takes an account of the balance sheet.',
      options.field,
    );
}

/** The account of a number of the loaded chart, `null` when the chart has none or it is a group. */
export async function accountIdOfNumber(
  tx: DatabaseConnection,
  accountNumber: string,
): Promise<string | null> {
  const knex = await tx.client<Knex>();
  const row = (await knex('accounts')
    .where({ account_number: accountNumber, is_group: false })
    .first('id'));
  return row ? String(row.id) : null;
}
