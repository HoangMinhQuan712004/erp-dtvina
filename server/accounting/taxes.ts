import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { DocumentError } from '../documents/values.js';
import type { BooksSwitch } from '../features/books.js';
import { AccountingError, type AccountingErrorReason } from './errors.js';
import {
  flag,
  merged,
  otherRowHas,
  outputVatAccount,
  readAccount,
  readCompanyRow,
  text,
} from './records.js';
import { assertTemplateCategoryFree } from './tax-rules.js';
import { ITEM_TAX_ACCOUNT_TYPES } from './types.js';

/**
 * The rules of the tax templates (docs/design/accounting-fields/khai-bao.md: Sales and Purchase Taxes and Charges Template with
 * their rows, Item Tax Template with its row), ported from ERPNext; each comment names the file and lines it follows. The rows
 * of a template keep every field the row has, but nothing computes them here: the invoice's own taxes and the sums are B6.
 * erp2 has one company, so `company` is no column, and a template's name is its `title` (ERPNext names it "title - company
 * abbreviation", which is unique per company; with one company the title alone is the key).
 */

type TaxKind = 'sales' | 'purchase';

/** What a row made with Kế toán off is called: the account behind it is not named to anyone then. */
const HIDDEN_ACCOUNT_DESCRIPTION = 'Thuế GTGT';

const TABLES: Readonly<Record<TaxKind, string>> = {
  sales: 'salesTaxesAndChargesTemplates',
  purchase: 'purchaseTaxesAndChargesTemplates',
};

async function assertNameFree(
  tx: DatabaseConnection,
  table: string,
  name: string | null,
  exceptId: string | undefined,
  reason: AccountingErrorReason,
): Promise<void> {
  if (!name) return;
  if (await otherRowHas(tx, table, { name }, exceptId))
    throw new AccountingError(
      reason,
      `The name ${name} is already used.`,
      'name',
    );
}

const PREVIOUS_ROW = ['onPreviousRowAmount', 'onPreviousRowTotal'];

/**
 * accounts/services/taxes.py 286 to 309, `validate_taxes_and_charges` (and accounts.js 77 to 128 on the form): a row refers to
 * another only when it is calculated on the previous row's amount or total, and then to an earlier row; a row of type Actual
 * has no rate.
 */
function checkReference(
  row: Record<string, unknown>,
  index: number,
  path: string,
): void {
  const type = text(row.chargeType);
  const reference =
    row.rowId === null || row.rowId === undefined ? null : Number(row.rowId);
  const position = index + 1;
  if (
    (type === 'actual' || type === 'onNetTotal') &&
    reference !== null &&
    reference !== 0
  )
    throw new AccountingError(
      'ACCOUNTING_TAX_ROW_NOT_ALLOWED',
      `Row ${position}: you can refer to a row only if the charge type is On Previous Row Amount or Total.`,
      `${path}.rowId`,
    );
  if (type && PREVIOUS_ROW.includes(type)) {
    if (position === 1)
      throw new AccountingError(
        'ACCOUNTING_TAX_ROW_FIRST',
        'The first row cannot be calculated on the previous row.',
        `${path}.chargeType`,
      );
    if (!reference)
      throw new AccountingError(
        'ACCOUNTING_TAX_ROW_REQUIRED',
        `Row ${position}: specify the row it refers to.`,
        `${path}.rowId`,
      );
    if (reference >= position)
      throw new AccountingError(
        'ACCOUNTING_TAX_ROW_TOO_LATE',
        `Row ${position}: it can refer only to an earlier row.`,
        `${path}.rowId`,
      );
  }
  if (type === 'actual') row.rate = null;
}

/**
 * taxes.py 345 to 370, `validate_inclusive_tax`: a row included in the price is not of type Actual, its reference rows are
 * included too, and a Valuation row is never included.
 */
function checkInclusive(
  rows: readonly Record<string, unknown>[],
  row: Record<string, unknown>,
  index: number,
  path: string,
): void {
  if (!flag(row.includedInPrintRate)) return;
  const type = text(row.chargeType);
  const reference = Number(row.rowId ?? 0);
  const position = index + 1;
  const previous = (message: string) =>
    new AccountingError(
      'ACCOUNTING_TAX_INCLUSIVE_PREVIOUS',
      `To include the tax in row ${position} in the item rate, the taxes in rows ${message} must also be included.`,
      `${path}.includedInPrintRate`,
      { row: position, rows: message },
    );
  if (type === 'actual')
    throw new AccountingError(
      'ACCOUNTING_TAX_INCLUSIVE_ACTUAL',
      `A charge of type Actual in row ${position} cannot be included in the item rate.`,
      `${path}.includedInPrintRate`,
    );
  if (
    type === 'onPreviousRowAmount' &&
    !flag(rows[reference - 1]?.includedInPrintRate)
  )
    throw previous(String(reference));
  if (
    type === 'onPreviousRowTotal' &&
    !rows.slice(0, reference).every((item) => flag(item.includedInPrintRate))
  )
    throw previous(`1 - ${reference}`);
  if (row.category === 'valuation')
    throw new AccountingError(
      'ACCOUNTING_TAX_INCLUSIVE_VALUATION',
      'Valuation type charges cannot be marked as inclusive.',
      `${path}.includedInPrintRate`,
    );
}

/**
 * The rows of a sales or purchase template: every check of `valdiate_taxes_and_charges_template` (sales_taxes_and_charges_template.py
 * 73 to 77). The account head is a ledger account (taxes.py 311 to 327; its company is vacuous), the cost centre starts as the
 * company's (the field's default `:Company`), the description follows the account's name and the rate the account's tax rate
 * (accounts.js 130 to 170, `set_missing_values` 47 to 50).
 */
async function checkRows(
  tx: DatabaseConnection,
  kind: TaxKind,
  rows: Record<string, unknown>[],
): Promise<void> {
  const company = await readCompanyRow(tx);
  for (const [index, row] of rows.entries()) {
    const path = `lines.taxes.${index}`;
    const position = index + 1;
    checkReference(row, index, path);
    const head = text(row.accountHead);
    const account = head ? await readAccount(tx, head) : undefined;
    // A missing account is the framework's REF_NOT_FOUND, raised after the rules.
    if (account) {
      if (account.isGroup)
        throw new AccountingError(
          'ACCOUNTING_TAX_ACCOUNT_GROUP',
          `Row ${position}: ${account.name} is a group account; choose a single account.`,
          `${path}.accountHead`,
        );
      if (!text(row.description)) row.description = account.name;
      const accountRate = await tx.query
        .selectFrom('accounts')
        .select(['taxRate'])
        .where('id', '=', account.id)
        .executeTakeFirst<{ taxRate: string | number | null }>();
      if (
        row.chargeType === 'onNetTotal' &&
        !Number(row.rate ?? 0) &&
        accountRate?.taxRate !== null &&
        accountRate?.taxRate !== undefined
      )
        row.rate = Number(accountRate.taxRate);
    }
    if (!text(row.costCenter)) row.costCenter = text(company.costCenter);
    checkInclusive(rows, row, index, path);
    // purchase_taxes_and_charges_template.py 37 and taxes.py 372 to 390: with no allowed account heads, a Valuation row cannot
    // be Deduct.
    if (
      kind === 'purchase' &&
      row.category === 'valuation' &&
      row.addDeductTax === 'deduct'
    )
      throw new AccountingError(
        'ACCOUNTING_TAX_DEDUCT_VALUATION',
        `Row ${position}: Add or Deduct cannot be Deduct when Consider Tax or Charge for is Valuation.`,
        `${path}.addDeductTax`,
      );
  }
}

/** sales_taxes_and_charges_template.py 57 to 66: the one default of the company, the others lose the flag. */
async function takeDefault(
  tx: DatabaseConnection,
  kind: TaxKind,
  exceptId: string | undefined,
): Promise<void> {
  let query = tx.query
    .updateTable(TABLES[kind])
    .set({ isDefault: false })
    .where('isDefault', '=', true);
  if (exceptId) query = query.where('id', '!=', exceptId);
  await query.execute();
}

/**
 * sales_taxes_and_charges_template.py 39 to 105 and purchase_taxes_and_charges_template.py 35 to 37: the name is the key, a
 * default template is the only one (57 to 66) and is not disabled (80 to 82), and the rows are checked. A template with a tax
 * category is the only one of its category (`validate_for_tax_category`, B12, tax-rules.ts).
 */
export function taxTemplateRules(
  kind: TaxKind,
  books?: BooksSwitch,
): DocumentRules {
  const reason = 'ACCOUNTING_TAX_TEMPLATE_NAME_TAKEN';
  return {
    beforeCreate: async ({ tx }, values) => {
      await assertNameFree(
        tx,
        TABLES[kind],
        text(values.name),
        undefined,
        reason,
      );
      await assertTemplateCategoryFree(tx, kind, values, undefined);
      if (flag(values.isDefault)) await takeDefault(tx, kind, undefined);
    },
    beforeUpdate: async ({ tx }, { id, before, values }) => {
      if ('name' in values)
        await assertNameFree(tx, TABLES[kind], text(values.name), id, reason);
      await assertTemplateCategoryFree(tx, kind, merged(before, values), id);
      if (flag(merged(before, values).isDefault) && 'isDefault' in values)
        await takeDefault(tx, kind, id);
    },
    lines: async ({ tx }, { lines }) => {
      if (!lines?.taxes) return;
      // With Kế toán off nobody chooses an account: a purchase row takes the company's deductible VAT account, a sales row the
      // output VAT account (33311, else 3331).
      if (await books?.booksOff(tx)) {
        const account =
          kind === 'purchase'
            ? text((await readCompanyRow(tx)).importVatDeductibleAccount)
            : await outputVatAccount(tx);
        for (const row of lines.taxes) {
          if (text(row.accountHead)) continue;
          row.accountHead = account;
          if (!text(row.description))
            row.description = HIDDEN_ACCOUNT_DESCRIPTION;
        }
      }
      await checkRows(tx, kind, lines.taxes);
    },
    // A disabled template must not be the default (validate_disabled, 80 to 82).
    beforeActive: async ({ tx }, { id, before, active }) => {
      // Turning a template back on is a save that must keep one template of each tax category (`validate_for_tax_category`).
      if (active)
        await assertTemplateCategoryFree(
          tx,
          kind,
          { ...before, active: true },
          id,
        );
      if (!active && flag(before.isDefault))
        throw new AccountingError(
          'ACCOUNTING_TAX_TEMPLATE_DEFAULT_DISABLED',
          'A disabled template must not be the default template.',
        );
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- item tax templates

const ITEM_TAX_TYPES: readonly string[] = ITEM_TAX_ACCOUNT_TYPES;

/**
 * item_tax_template.py 29 to 83: a row marked not applicable has a rate of 0 (33 to 37), and each row's account is a ledger
 * account of an allowed type (Tax, Chargeable, Income Account, Expense Account, Expenses Included In Valuation) that no other row
 * of the template names (44 to 83). The table is required (the doctype's `reqd`). `vatKind` is the one field of erp2's own.
 */
export function itemTaxTemplateRules(books?: BooksSwitch): DocumentRules {
  const reason = 'ACCOUNTING_ITEM_TAX_NAME_TAKEN';
  return {
    beforeCreate: async ({ tx }, values) => {
      await assertNameFree(
        tx,
        'itemTaxTemplates',
        text(values.name),
        undefined,
        reason,
      );
    },
    beforeUpdate: async ({ tx }, { id, values }) => {
      if ('name' in values)
        await assertNameFree(
          tx,
          'itemTaxTemplates',
          text(values.name),
          id,
          reason,
        );
    },
    lines: async ({ tx }, { before, lines }) => {
      const rows = lines?.taxes;
      if ((!before && !rows?.length) || (rows && !rows.length))
        throw new AccountingError(
          'ACCOUNTING_ITEM_TAX_NO_ROWS',
          'A template needs at least one tax rate.',
          'lines.taxes',
        );
      if (!rows) return;
      // With Kế toán off a new row is on the company's deductible VAT account, so a template holds one rate.
      const booksOff = (await books?.booksOff(tx)) ?? false;
      const fallback = booksOff
        ? text((await readCompanyRow(tx)).importVatDeductibleAccount)
        : null;
      const seen = new Set<string>();
      for (const [index, row] of rows.entries()) {
        if (flag(row.notApplicable)) row.taxRate = 0;
        const path = `lines.taxes.${index}.taxType`;
        if (booksOff && !text(row.taxType)) row.taxType = fallback;
        const id = text(row.taxType);
        const account = id ? await readAccount(tx, id) : undefined;
        if (!account) continue;
        if (account.isGroup)
          throw new AccountingError(
            'ACCOUNTING_ITEM_TAX_ACCOUNT_GROUP',
            `Item Tax Row ${index + 1}: Account ${account.name} is a group account.`,
            path,
          );
        if (!ITEM_TAX_TYPES.includes(account.accountType ?? ''))
          throw new AccountingError(
            'ACCOUNTING_ITEM_TAX_ACCOUNT_TYPE',
            `Item Tax Row ${index + 1} must have an account of type Tax, Chargeable, Income Account, Expense Account or Expenses Included In Valuation.`,
            path,
          );
        if (seen.has(account.id) && booksOff)
          throw new DocumentError(
            'PURCHASING_ITEM_TAX_ONE_RATE',
            'A tax template takes one tax rate here.',
            'lines.taxes',
          );
        if (seen.has(account.id))
          throw new AccountingError(
            'ACCOUNTING_ITEM_TAX_ACCOUNT_TWICE',
            `${account.name} is entered twice in the item tax rates.`,
            path,
          );
        seen.add(account.id);
      }
    },
  };
}
