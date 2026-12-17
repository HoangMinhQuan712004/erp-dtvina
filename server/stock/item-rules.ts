/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument --
   The stock core reads the ledger with raw knex (FOR UPDATE, ON CONFLICT, keyset paging, which the typed query builder cannot say); knex rows are
   untyped, so each value is narrowed where it is read (`numberOf`, `dateText`, `String`). */
import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import { stockError } from './errors.js';
import { readStockContext } from './context.js';
import { assertMethodAllowed, stockKindOf } from './methods.js';

/**
 * The stock rules of an item when it is saved (item.py `validate_valuation_method`, `cant_change`, and the regime gate of
 * docs/design/kho-fields/k1-phuong-phap.md 1.2):
 * - a method the regime does not allow for the kind of the item (from its stock account) is refused, and a method that is allowed but
 *   not computed yet is refused as "not supported" (only Moving Average and FIFO are kept);
 * - once the item has stock rows its method and its "kept in stock" switch cannot change here: the method changes only from the first day
 *   of a fiscal year, by the command of `method-change.ts` (4.9), which writes the column itself.
 */
export async function checkStockItem(
  tx: DatabaseConnection,
  id: string | undefined,
  merged: Readonly<Record<string, unknown>>,
  before?: Readonly<Record<string, unknown>>,
): Promise<void> {
  const method = (merged.valuationMethod as string | null | undefined) ?? null;
  if (method) {
    const context = await readStockContext(tx);
    const knex = await tx.client<Knex>();
    const kind = await kindOfItem(knex, id, merged, context.company.defaultInventoryAccount);
    assertMethodAllowed(method, {
      framework: context.company.framework,
      kind,
      inventoryMethod: context.company.inventoryMethod,
      field: 'valuationMethod',
    });
  }
  // K1c: Specific Identification names a batch on every row, so the item must be kept by batch (k1-phuong-phap.md 3.1).
  if (method === 'Specific Identification' && !merged.hasBatchNo)
    throw stockError(
      'ACCOUNTING_STOCK_BATCH_NOT_TRACKED',
      'Specific Identification prices an issue by its batch: turn on "managed by batch" for the item first.',
      'hasBatchNo',
    );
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
  const changedMethod = (before.valuationMethod ?? null) !== (merged.valuationMethod ?? null);
  const changedStock = Boolean(before.isStockItem) !== Boolean(merged.isStockItem);
  if (!changedMethod && !changedStock) return;
  const knex = await tx.client<Knex>();
  const used = await knex('stock_ledger_entries').where({ item_code: id }).first('id');
  if (!used) return;
  if (changedMethod)
    throw stockError(
      'ACCOUNTING_STOCK_METHOD_LOCKED',
      'The valuation method of an item that has stock entries changes only from the first day of a fiscal year, by the change-of-method command.',
      'valuationMethod',
    );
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
