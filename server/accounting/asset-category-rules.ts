import type { BooksSwitch } from '../features/books.js';
import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import {
  ASSET_CATEGORY_ACCOUNTS_COLLECTION,
  ASSET_CATEGORY_FINANCE_BOOKS_COLLECTION,
  ASSET_COLLECTION,
  ASSET_SHIFT_FACTOR_COLLECTION,
  DEPRECIATING_ASSET_STATUSES,
  DISPOSED_ASSET_STATUSES,
} from './asset-types.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { numberOf } from './posting-math.js';
import { flag, readAccount, text } from './records.js';

type Row = Record<string, unknown>;

/** The four account columns of a category row (`ACCOUNT_FIELDS`, asset_category.py:11) and the account type each must have. */
export const CATEGORY_ACCOUNT_TYPES: Readonly<Record<string, string>> = {
  fixedAssetAccount: 'fixedAsset',
  accumulatedDepreciationAccount: 'accumulatedDepreciation',
  depreciationExpenseAccount: 'depreciation',
  capitalWorkInProgressAccount: 'capitalWorkInProgress',
};
const ACCOUNT_FIELDS = Object.keys(CATEGORY_ACCOUNT_TYPES);

/**
 * asset_category.py `validate_finance_books` (:61) for the rows of the category's finance books: the count and the frequency are
 * at least 1, the salvage percentage is between 0 and 100, the rate is not negative.
 */
export function checkCategoryBooks(rows: readonly Row[]): void {
  for (const [index, row] of rows.entries()) {
    const line = `lines.financeBooks.${index}`;
    for (const name of [
      'totalNumberOfDepreciations',
      'frequencyOfDepreciation',
    ] as const)
      if (!(numberOf(row[name]) >= 1))
        throw new AccountingError(
          name === 'totalNumberOfDepreciations'
            ? 'ACCOUNTING_ASSET_CATEGORY_BOOK_COUNT'
            : 'ACCOUNTING_ASSET_CATEGORY_BOOK_FREQUENCY',
          `Row ${index + 1}: ${
            name === 'totalNumberOfDepreciations'
              ? 'Total Number of Depreciations'
              : 'Frequency of Depreciation'
          } must be greater than 0.`,
          `${line}.${name}`,
        );
    const salvage = numberOf(row.salvageValuePercentage);
    if (salvage < 0 || salvage > 100)
      throw new AccountingError(
        'ACCOUNTING_ASSET_CATEGORY_BOOK_SALVAGE',
        `Row ${index + 1}: Salvage Value Percentage must be between 0 and 100.`,
        `${line}.salvageValuePercentage`,
      );
    if (numberOf(row.rateOfDepreciation) < 0)
      throw new AccountingError(
        'ACCOUNTING_ASSET_CATEGORY_BOOK_RATE',
        `Row ${index + 1}: Rate of Depreciation cannot be negative.`,
        `${line}.rateOfDepreciation`,
      );
  }
}

const base = (tx: DatabaseConnection, category: string) =>
  tx.query
    .selectFrom(ASSET_COLLECTION)
    .select(['id'])
    .where('assetCategory', '=', category);

/**
 * `validate_non_depreciable_category` (:47): the category is not marked non-depreciable while an approved card of it that is
 * being depreciated has depreciation switched on.
 */
async function checkNonDepreciable(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const found = await base(tx, id)
    .where('calculateDepreciation', '=', true)
    .where('status', '=', 'approved')
    .where('assetStatus', 'in', [...DEPRECIATING_ASSET_STATUSES])
    .limit(1)
    .executeTakeFirst<Row>();
  if (found)
    throw new AccountingError(
      'ACCOUNTING_ASSET_CATEGORY_NON_DEPRECIABLE',
      'Cannot mark the category as Non Depreciable since it has assets being depreciated.',
      'nonDepreciableCategory',
    );
}

/** `has_active_assets` (:263): approved cards not disposed of, or drafts whose purchase is booked (none yet). */
async function hasActiveAssets(
  tx: DatabaseConnection,
  category: string,
): Promise<boolean> {
  const found = await base(tx, category)
    .where('status', 'in', ['draft', 'approved', 'pending'])
    .where('assetStatus', 'not in', [...DISPOSED_ASSET_STATUSES])
    .limit(1)
    .executeTakeFirst<Row>();
  return Boolean(found);
}

/**
 * The rules of the category (asset_category.py `validate`, :39), run in the order of ERPNext: the non-depreciable flag, the finance
 * books, the account types, the account currency and details, the accounts as a whole, and a change of an account that a card uses.
 * One company, so the table holds one row (`validate_duplicate_rows`, :148, is the second row) and `company_name` is not a column.
 */
export function assetCategoryRules(booksSwitch?: BooksSwitch): DocumentRules {
  return {
    lines: async (context, change) => {
      const { tx } = context;
      // Kế toán off: the category is a name; its books and accounts are hidden and nothing of them is checked
      // (docs/design/tai-san-khong-ke-toan.md, 4.6). A write that names them was refused before this rule ran.
      if (await booksSwitch?.booksOff(tx)) return;
      const values = { ...(change.before ?? {}), ...change.values };
      const id = change.id;
      if (flag(values.nonDepreciableCategory) && id)
        await checkNonDepreciable(tx, id);
      // The rows the write sends; an edit of the header alone keeps the stored ones.
      const stored = async (table: string): Promise<Row[]> =>
        id
          ? tx.query
              .selectFrom(table)
              .selectAll()
              .where('documentId', '=', id)
              .orderBy('sort')
              .execute<Row>()
          : [];
      const books = change.lines?.financeBooks ?? (await stored(ASSET_CATEGORY_FINANCE_BOOKS_COLLECTION));
      checkCategoryBooks(books);
      const accounts = change.lines?.accounts ?? (await stored(ASSET_CATEGORY_ACCOUNTS_COLLECTION));
      if (accounts.length === 0)
        throw new AccountingError(
          'ACCOUNTING_ASSET_CATEGORY_ACCOUNTS_REQUIRED',
          'The accounts table of the category needs a row.',
          'lines.accounts',
        );
      await checkAccounts(tx, accounts, values, id);
      if (id && change.lines?.accounts)
        await checkAccountChange(tx, id, accounts);
    },
  };
}

/** `validate_account_types` and `validate_account_details` (:96, :125), `validate_account_currency` (:78), then `validate_accounts` (:140). */
async function checkAccounts(
  tx: DatabaseConnection,
  accounts: readonly Row[],
  values: Row,
  id: string | undefined,
): Promise<void> {
  if (accounts.length > 1)
    throw new AccountingError(
      'ACCOUNTING_ASSET_CATEGORY_ACCOUNT_DUPLICATE',
      'Cannot set multiple account rows for the same company.',
      'lines.accounts.1',
    );
  const company = await readCompany(tx);
  for (const [index, row] of accounts.entries()) {
    for (const name of ACCOUNT_FIELDS) {
      const accountId = text(row[name]);
      if (!accountId) continue;
      const account = await readAccount(tx, accountId);
      const line = `lines.accounts.${index}.${name}`;
      if (!account)
        throw new AccountingError(
          'ACCOUNTING_ASSET_CATEGORY_ACCOUNT_INVALID',
          `Row #${index + 1}: Account ${accountId} does not exist.`,
          line,
        );
      const wanted = CATEGORY_ACCOUNT_TYPES[name];
      if (account.accountType !== wanted)
        throw new AccountingError(
          'ACCOUNTING_ASSET_CATEGORY_ACCOUNT_TYPE',
          `Row #${index + 1}: Account Type of ${account.name} should be ${wanted}. Please update the Account Type or select a different account.`,
          line,
          { account: account.name, accountType: wanted },
        );
      if (account.isGroup || !account.active)
        throw new AccountingError(
          'ACCOUNTING_ASSET_CATEGORY_ACCOUNT_INVALID',
          `Row #${index + 1}: Account ${account.name} is ${account.isGroup ? 'a group account' : 'disabled'}.`,
          line,
          { account: account.name },
        );
      if (account.accountCurrency && account.accountCurrency !== company.defaultCurrency)
        throw new AccountingError(
          'ACCOUNTING_ASSET_CATEGORY_ACCOUNT_CURRENCY',
          `Row #${index + 1}: Currency of ${account.name} does not match company currency.`,
          line,
          { account: account.name },
        );
    }
  }
  // validate_cwip_accounts (:153): CWIP on needs the account in the row or on the company.
  if (flag(values.enableCwipAccounting)) {
    const row = accounts[0];
    if (!text(row?.capitalWorkInProgressAccount) && !company.capitalWorkInProgressAccount)
      throw new AccountingError(
        'ACCOUNTING_ASSET_CATEGORY_CWIP_ACCOUNT',
        'To enable Capital Work in Progress Accounting, select the Capital Work in Progress Account in the accounts table, or set the default one in the company.',
        'lines.accounts.0.capitalWorkInProgressAccount',
      );
  }
  // validate_depreciation_accounts (:172): only while approved cards of the category are being depreciated.
  if (id) {
    const depreciating = await base(tx, id)
      .where('calculateDepreciation', '=', true)
      .where('status', '=', 'approved')
      .where('assetStatus', 'in', [...DEPRECIATING_ASSET_STATUSES])
      .limit(1)
      .executeTakeFirst<Row>();
    if (depreciating) {
      const row = accounts[0];
      for (const [name, fallback] of [
        ['accumulatedDepreciationAccount', company.accumulatedDepreciationAccount],
        ['depreciationExpenseAccount', company.depreciationExpenseAccount],
      ] as const)
        if (!text(row?.[name]) && !fallback)
          throw new AccountingError(
            'ACCOUNTING_ASSET_CATEGORY_DEPRECIATION_ACCOUNTS',
            `Since there are active depreciable assets under this category, ${name} is required: set it in the row or in the company.`,
            `lines.accounts.0.${name}`,
          );
    }
  }
}

/** `validate_account_change_for_existing_assets` (:237): an account that was set is not changed while the category has active cards. */
async function checkAccountChange(
  tx: DatabaseConnection,
  id: string,
  accounts: readonly Row[],
): Promise<void> {
  const previous = await tx.query
    .selectFrom(ASSET_CATEGORY_ACCOUNTS_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .executeTakeFirst<Row>();
  if (!previous) return;
  const current = accounts[0] ?? {};
  const changed = ACCOUNT_FIELDS.filter(
    (name) => text(previous[name]) && text(current[name]) !== text(previous[name]),
  );
  if (changed.length && (await hasActiveAssets(tx, id)))
    throw new AccountingError(
      'ACCOUNTING_ASSET_CATEGORY_ACCOUNT_IN_USE',
      `Cannot change ${changed.join(', ')} since the category has active assets.`,
      `lines.accounts.0.${changed[0]}`,
      { fields: changed },
    );
}

/** asset_shift_factor.py `validate`: the factor is above 0 and one shift is the default. */
export function assetShiftFactorRules(): DocumentRules {
  const check = async (
    tx: DatabaseConnection,
    id: string | undefined,
    values: Row,
  ): Promise<void> => {
    if (!(numberOf(values.shiftFactor) > 0))
      throw new AccountingError(
        'ACCOUNTING_ASSET_SHIFT_FACTOR_VALUE',
        'Shift Factor must be greater than zero.',
        'shiftFactor',
      );
    if (!flag(values.isDefault)) return;
    let query = tx.query
      .selectFrom(ASSET_SHIFT_FACTOR_COLLECTION)
      .select(['name'])
      .where('isDefault', '=', true);
    if (id) query = query.where('id', '!=', id);
    const other = await query.executeTakeFirst<Row>();
    if (other)
      throw new AccountingError(
        'ACCOUNTING_ASSET_SHIFT_FACTOR_DEFAULT',
        `Asset Shift Factor ${String(other.name)} is set as default currently. Please change it first.`,
        'isDefault',
        { name: String(other.name) },
      );
  };
  return {
    beforeCreate: (context, values) => check(context.tx, undefined, values),
    beforeUpdate: (context, change) =>
      check(context.tx, change.id, { ...change.before, ...change.values }),
  };
}
