import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { stockError } from './errors.js';
import { accountIdOfNumber, flag, text, type Row } from './voucher-common.js';

/**
 * The type of entry (Loại phiếu kho). The four standard types are made by the migration and are never deleted or given another purpose;
 * `isStandard` is the system's and never taken from a client. A type may not be removed while an entry uses it (the foreign key says so; the
 * rule answers first, in words).
 */
export function stockEntryTypeRules(): DocumentRules {
  return {
    beforeCreate: (_context, values) => {
      values.isStandard = false;
      return Promise.resolve();
    },
    beforeUpdate: (_context, { before, values }) => {
      delete values.isStandard;
      if (flag(before.isStandard) && values.purpose !== undefined && values.purpose !== before.purpose)
        throw stockError(
          'ACCOUNTING_STOCK_ENTRY_TYPE_LOCKED',
          'The purpose of a standard type of entry cannot change.',
          'purpose',
        );
      return Promise.resolve();
    },
    beforeRemove: (_context, { before }) => {
      if (flag(before.isStandard))
        throw stockError(
          'ACCOUNTING_STOCK_ENTRY_TYPE_LOCKED',
          'A standard type of entry cannot be deleted.',
          'id',
        );
      return Promise.resolve();
    },
  };
}

/**
 * The types of entry a chart brings with it, each with the account the circular names (kho-plan.md, K2s):
 * - "Nhập thành phẩm" → 154: Nợ TK 155 / Có TK 154 for "giá thành sản phẩm thực tế nhập kho trong kỳ" (TT99, TK 154, 3.x h);
 * - "Xuất huỷ hàng hỏng, hao hụt trong định mức" → 632: Nợ TK 632 / Có TK 152 for the loss within the norm (TT99, TK 152, 3.13 a).
 * TT133 has no entries per transaction (only the "kết cấu" of each account), so its chart brings none; "Xuất dùng nội bộ" is left to the
 * company for either (621/623/627/641/642 depending on the use). Run once the accounts exist; a type that exists keeps what it holds.
 */
const normal = (value: string): string =>
  value.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/[đĐ]/gu, 'd').toLowerCase();

const TT99_TYPES: readonly { id: string; name: string; purpose: string; account: string }[] = [
  { id: 'stock-entry-type-finished', name: 'Nhập thành phẩm', purpose: 'materialReceipt', account: '154' },
  { id: 'stock-entry-type-loss', name: 'Xuất huỷ hàng hỏng, hao hụt trong định mức', purpose: 'materialIssue', account: '632' },
];

export async function ensureStockEntryTypeDefaults(
  tx: DatabaseConnection,
  chartKey: string | null | undefined,
): Promise<string[]> {
  if (chartKey !== 'vn_tt99_2025') return [];
  const made: string[] = [];
  for (const type of TT99_TYPES) {
    const account = await accountIdOfNumber(tx, type.account);
    if (!account) continue;
    const found = await tx.query
      .selectFrom('stockEntryTypes')
      .select(['id', 'expenseAccount'])
      .where('name', '=', type.name)
      .executeTakeFirst<Row>();
    if (found) {
      if (!text(found.expenseAccount))
        await tx.query.updateTable('stockEntryTypes').set({ expenseAccount: account }).where('id', '=', found.id).execute();
      continue;
    }
    const now = new Date();
    await tx.query
      .insertInto('stockEntryTypes')
      .values({
        id: type.id,
        code: type.name,
        name: type.name,
        purpose: type.purpose,
        addToTransit: false,
        isStandard: false,
        // The loss within the norm throws the goods away (K57b).
        isDisposal: type.id === 'stock-entry-type-loss',
        expenseAccount: account,
        active: true,
        searchText: `|${normal(type.name)}|${normal(type.name)}|`,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
    made.push(type.name);
  }
  return made;
}
