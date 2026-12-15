import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentType } from '../documents/registry.js';
import { searchTextOf } from '../documents/search.js';
import { AccountingError } from './errors.js';
import { text } from './records.js';

/**
 * The tax templates a chart makes with it, as ERPNext's `setup_taxes_and_charges` does when a company is set up
 * (setup/setup_wizard/operations/taxes_setup.py 12 to 31, `from_detailed_data` 88 to 118, `make_taxes_and_charges_template` 136
 * to 176, `make_item_tax_template` 179 to 209; the data is the chart's `<key>.taxes.json`, which is laid out like
 * setup/setup_wizard/data/country_wise_tax.json's detailed form, with account numbers where ERPNext names accounts). A template
 * whose title already exists is left alone (taxes_setup.py 143 to 144 and 187 to 188). The templates are written as the data says
 * (ERPNext inserts them with `ignore_validate` for the same reason: the file is checked when it is shipped).
 */

export interface TaxSeedRow {
  readonly accountNumber: string;
  readonly rate: number;
  readonly description: string;
  readonly notApplicable: boolean;
}

export interface TaxSeedTemplate {
  readonly title: string;
  readonly isDefault: boolean;
  /** Item tax templates only: how the VAT shows on the sales and purchase lists (accounting.md 12). */
  readonly vatKind: string | null;
  readonly rows: readonly TaxSeedRow[];
}

export interface TaxSeed {
  readonly sales: readonly TaxSeedTemplate[];
  readonly purchase: readonly TaxSeedTemplate[];
  readonly item: readonly TaxSeedTemplate[];
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

function parseTemplates(
  list: unknown,
  rowsKey: 'account_head' | 'tax_type',
  where: string,
): TaxSeedTemplate[] {
  if (list === undefined) return [];
  if (!Array.isArray(list))
    throw new AccountingError(
      'ACCOUNTING_CHART_FILE',
      `The taxes file: ${where} must be a list.`,
    );
  return list.map((entry, index) => {
    const template = asRecord(entry);
    const title = text(template.title);
    const taxes = Array.isArray(template.taxes) ? template.taxes : [];
    if (!title || !taxes.length)
      throw new AccountingError(
        'ACCOUNTING_CHART_FILE',
        `The taxes file: ${where}[${index}] needs a title and rows.`,
      );
    return {
      title,
      isDefault: Boolean(template.is_default),
      vatKind: text(template.vat_kind),
      rows: taxes.map((item) => {
        const row = asRecord(item);
        const number = text(row[rowsKey]);
        if (!number)
          throw new AccountingError(
            'ACCOUNTING_CHART_FILE',
            `The taxes file: ${where}[${index}] has a row with no account number.`,
          );
        return {
          accountNumber: number,
          rate: Number(row.rate ?? row.tax_rate ?? 0),
          description: text(row.description) ?? title,
          notApplicable: Boolean(row.not_applicable),
        };
      }),
    };
  });
}

/** The taxes file of a chart: sales, purchase and item tax templates, each a list (any may be left out). */
export function parseTaxSeed(raw: unknown): TaxSeed {
  const file = asRecord(raw);
  return {
    sales: parseTemplates(
      file.sales_tax_templates,
      'account_head',
      'sales_tax_templates',
    ),
    purchase: parseTemplates(
      file.purchase_tax_templates,
      'account_head',
      'purchase_tax_templates',
    ),
    item: parseTemplates(
      file.item_tax_templates,
      'tax_type',
      'item_tax_templates',
    ),
  };
}

export interface TaxSetupContext {
  readonly userId: string;
  readonly types: Readonly<Record<'sales' | 'purchase' | 'item', DocumentType>>;
  /** The chart's ledger accounts by number (a group is left out). */
  readonly accounts: ReadonlyMap<string, string>;
  /** The company's cost centre, which a row of a template starts with. */
  readonly costCenter: string;
}

export interface TaxSetupResult {
  /** The titles of the templates made, by kind. */
  readonly created: readonly string[];
  /** The titles left alone: one with that name already exists, or an account number is not in the chart. */
  readonly skipped: readonly string[];
}

const KINDS = {
  sales: {
    table: 'salesTaxesAndChargesTemplates',
    lines: 'salesTaxesAndCharges',
  },
  purchase: {
    table: 'purchaseTaxesAndChargesTemplates',
    lines: 'purchaseTaxesAndCharges',
  },
  item: { table: 'itemTaxTemplates', lines: 'itemTaxTemplateDetails' },
} as const;

/**
 * Makes the templates of `seed` in the open transaction. A template is "On Net Total" with the rate of its row (taxes_setup.py
 * 147 to 168): the category "Total" and "Add" for a purchase row (`tax_row_defaults`), the company's cost centre, and the
 * description the file gives.
 */
export async function createTaxTemplates(
  tx: DatabaseConnection,
  seed: TaxSeed,
  context: TaxSetupContext,
): Promise<TaxSetupResult> {
  const created: string[] = [];
  const skipped: string[] = [];
  const now = new Date();
  for (const kind of ['sales', 'purchase', 'item'] as const) {
    const { table, lines } = KINDS[kind];
    for (const template of seed[kind]) {
      const exists = await tx.query
        .selectFrom(table)
        .select(['id'])
        .where('name', '=', template.title)
        .executeTakeFirst<Record<string, unknown>>();
      const heads = template.rows.map((row) =>
        context.accounts.get(row.accountNumber),
      );
      if (exists || heads.some((head) => !head)) {
        skipped.push(template.title);
        continue;
      }
      const id = randomUUID();
      const header: Record<string, unknown> = {
        id,
        code: template.title,
        active: true,
        ownerId: context.userId,
        createdById: context.userId,
        updatedById: context.userId,
        createdAt: now,
        updatedAt: now,
        name: template.title,
        ...(kind === 'item'
          ? { vatKind: template.vatKind ?? 'byRate' }
          : { isDefault: template.isDefault }),
      };
      header.searchText = searchTextOf(context.types[kind], header);
      await tx.query.insertInto(table).values([header]).execute();
      const rows = template.rows.map((row, index) => {
        const head = heads[index]!;
        const common = { id: randomUUID(), documentId: id, sort: index };
        if (kind === 'item')
          return {
            ...common,
            taxType: head,
            taxRate: row.notApplicable ? 0 : row.rate,
            notApplicable: row.notApplicable,
          };
        return {
          ...common,
          ...(kind === 'purchase'
            ? { category: 'total', addDeductTax: 'add' }
            : {}),
          chargeType: 'onNetTotal',
          rowId: null,
          accountHead: head,
          costCenter: context.costCenter,
          description: row.description,
          includedInPrintRate: false,
          rate: row.rate,
          taxAmount: null,
          taxAmountAfterDiscountAmount: null,
          total: null,
          includedInPaidAmount: false,
          netAmount: null,
          setByItemTaxTemplate: false,
          dontRecomputeTax: false,
        };
      });
      await tx.query.insertInto(lines).values(rows).execute();
      created.push(template.title);
    }
  }
  return { created, skipped };
}

/**
 * Takes away what names an account or a cost centre, before a chart replaces them (the loader deletes both): the tax templates
 * and the item tax rows that name them, the accounts of the modes of payment and of the parties, and the accounts and cost
 * centres on the bank accounts and on the item and item group defaults. ERPNext's loader does not need this because the
 * accounts it removes are removed with `frappe.delete_doc`, which refuses while anything links to them; erp2's loader replaces
 * the chart when the company has no entry, so the rows that depended on it go with it.
 */
export async function releaseAccountReferences(
  tx: DatabaseConnection,
): Promise<void> {
  const wipe = async (table: string) =>
    tx.query.deleteFrom(table).allowAllRows().execute();
  for (const table of [
    'itemTaxRows',
    'itemGroupTaxRows',
    'salesTaxesAndCharges',
    'salesTaxesAndChargesTemplates',
    'purchaseTaxesAndCharges',
    'purchaseTaxesAndChargesTemplates',
    'itemTaxTemplateDetails',
    'itemTaxTemplates',
    'modeOfPaymentAccounts',
    'customerAccounts',
    'customerGroupAccounts',
    'supplierAccounts',
    'supplierGroupAccounts',
  ])
    await wipe(table);
  await tx.query
    .updateTable('bankAccounts')
    .set({ companyAccount: null })
    .allowAllRows()
    .execute();
  for (const table of ['itemDefaultRows', 'itemGroupDefaultRows'])
    await tx.query
      .updateTable(table)
      .set({
        defaultDiscountAccount: null,
        expenseAccount: null,
        incomeAccount: null,
        buyingCostCenter: null,
        sellingCostCenter: null,
        // K1a: the stock account of an item or of a group; the masters file of the new chart sets them again.
        defaultInventoryAccount: null,
      })
      .allowAllRows()
      .execute();
  // K1a: the stock account of a warehouse names an account of the chart that goes.
  await tx.query
    .updateTable('warehouses')
    .set({ account: null })
    .allowAllRows()
    .execute();
}
