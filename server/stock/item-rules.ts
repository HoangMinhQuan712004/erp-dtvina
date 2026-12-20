/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument --
   The stock core reads the ledger with raw knex (FOR UPDATE, ON CONFLICT, keyset paging, which the typed query builder cannot say); knex rows are
   untyped, so each value is narrowed where it is read (`numberOf`, `dateText`, `String`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { stockError } from './errors.js';
import { stockKindOf } from './methods.js';

/**
 * The stock rules of an item when it is saved (item.py `validate_valuation_method`, `cant_change`, and the regime gate of
 * docs/design/kho-fields/k1-phuong-phap.md 1.2):
 * - no method is written on an item (owner order 20/12/2026): the company's method applies to every item;
 * - once the item has stock rows its "kept in stock" switch never changes.
 */
export async function checkStockItem(
  tx: DatabaseConnection,
  id: string | undefined,
  merged: Readonly<Record<string, unknown>>,
  before?: Readonly<Record<string, unknown>>,
): Promise<void> {
  const method = (merged.valuationMethod as string | null | undefined) ?? null;
  // Owner order 20/12/2026 ("chọn lúc đầu rồi thì không chọn sau nữa, và không cần thấy nữa"): the method is chosen once for the company at
  // setup and every item follows it. No write puts a method on an item, whatever the door (form, import, API); an item that already carries
  // one (it has stock rows, see `202612260200_items_follow_company_method`) keeps it, which is why saving it unchanged is still accepted.
  if (method !== ((before?.valuationMethod as string | null | undefined) ?? null))
    throw stockError(
      'ACCOUNTING_STOCK_METHOD_PER_COMPANY',
      'The valuation method is chosen once for the company at setup; an item takes no method of its own.',
      'valuationMethod',
    );
  // K1c: Specific Identification names a batch on every row, so the item must be kept by batch (k1-phuong-phap.md 3.1).
  if (method === 'Specific Identification' && !merged.hasBatchNo)
    throw stockError(
      'ACCOUNTING_STOCK_BATCH_NOT_TRACKED',
      'Specific Identification prices an issue by its batch: turn on "managed by batch" for the item first.',
      'hasBatchNo',
    );
  // K57b (item.py 462 to 473, 543 to 550): serial numbers and the shelf life need an item that is kept in stock and, for an expiry, in batches.
  if (merged.hasSerialNo) {
    if (merged.isStockItem === false || merged.itemType === 'service')
      throw stockError(
        'ACCOUNTING_STOCK_SERIAL_MANAGED',
        'Serial numbers are for an item kept in stock.',
        'hasSerialNo',
      );
  }
  if (merged.hasExpiryDate) {
    if (!merged.hasBatchNo)
      throw stockError(
        'ACCOUNTING_STOCK_BATCH_NOT_TRACKED',
        'An expiry date belongs to a batch: turn on "managed by batch" for the item first.',
        'hasBatchNo',
      );
    if (!(Number(merged.shelfLifeInDays) > 0))
      throw stockError(
        'ACCOUNTING_STOCK_SHELF_LIFE',
        'An item with an expiry date needs the number of days its goods last.',
        'shelfLifeInDays',
      );
  }
  if (id && before && Boolean(before.hasSerialNo) !== Boolean(merged.hasSerialNo)) {
    const knex = await tx.client<Knex>();
    if (await knex('stock_ledger_entries').where({ item_code: id }).first('id'))
      throw stockError(
        'ACCOUNTING_STOCK_ITEM_LOCKED',
        'An item that has stock entries keeps its serial number setting: the rows already written carry no serial numbers.',
        'hasSerialNo',
      );
  }
  if (!id || !before) return;
  // MH0a: the stock unit is what the ledger counts and what the conversion table converts to (item.py `cant_change`, `stock_uom`).
  if (before.uom && (merged.uom ?? null) !== before.uom) {
    const knex = await tx.client<Knex>();
    if (
      (await knex('stock_ledger_entries').where({ item_code: id }).first('id')) ||
      (await knex('item_uoms').where({ document_id: id }).first('id'))
    )
      throw stockError(
        'ACCOUNTING_STOCK_ITEM_LOCKED',
        'The stock unit of an item that has stock entries or a conversion table does not change.',
        'uom',
      );
  }
  if (Boolean(before.hasBatchNo) !== Boolean(merged.hasBatchNo)) {
    const knex = await tx.client<Knex>();
    if (await knex('stock_ledger_entries').where({ item_code: id }).first('id'))
      throw stockError(
        'ACCOUNTING_STOCK_ITEM_LOCKED',
        'An item that has stock entries keeps its batch setting: the rows already written name no batch.',
        'hasBatchNo',
      );
  }
  const changedStock = Boolean(before.isStockItem) !== Boolean(merged.isStockItem);
  if (!changedStock) return;
  const knex = await tx.client<Knex>();
  const used = await knex('stock_ledger_entries').where({ item_code: id }).first('id');
  if (!used) return;
  throw stockError(
    'ACCOUNTING_STOCK_ITEM_LOCKED',
    'An item that has stock entries is always kept in stock.',
    'isStockItem',
  );
}

/** The kind of stock an item is (152, 153, 155, 156) from the stock account it would be kept in: its own default, its group's, the company's. */
export async function kindOfItem(
  knex: Knex,
  id: string | undefined,
  merged: Readonly<Record<string, unknown>>,
  companyAccount: string | null,
) {
  void id;
  const group = merged.itemGroup as string | undefined;
  let account: string | null = null;
  if (id) {
    const own = (await knex('item_default_rows').where({ document_id: id }).first('default_inventory_account'));
    account = own?.default_inventory_account ?? null;
  }
  if (!account && group) {
    const row = (await knex('item_group_default_rows')
      .where({ document_id: group })
      .first('default_inventory_account'));
    account = row?.default_inventory_account ?? null;
  }
  account ??= companyAccount;
  if (!account) return stockKindOf(null);
  const row = (await knex('accounts').where({ id: account }).first('account_number'));
  return stockKindOf(row?.account_number ?? null);
}
