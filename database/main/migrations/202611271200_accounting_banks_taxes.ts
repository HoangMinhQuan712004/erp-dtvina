import { randomUUID } from 'node:crypto';

import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B3b of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/khai-bao.md: Bank, Bank Account,
 * Mode of Payment and its account row, Sales and Purchase Taxes and Charges Template with their rows, Item Tax Template with its
 * row, Item, Item Default, Item Tax, Item Group):
 *
 * - New catalogs of the Kế toán module: `banks`, `modeOfPayments` (rows `modeOfPaymentAccounts`), `bankAccounts`,
 *   `salesTaxesAndChargesTemplates` (rows `salesTaxesAndCharges`), `purchaseTaxesAndChargesTemplates` (rows
 *   `purchaseTaxesAndCharges`) and `itemTaxTemplates` (rows `itemTaxTemplateDetails`). The name of a bank, a mode of payment and
 *   a template is unique (their autonames), a bank account's is unique within its bank.
 * - The items get `isPurchaseItem` and `isSalesItem` (both start on) and the rows `itemDefaultRows` and `itemTaxRows`; the item
 *   groups get `itemGroupDefaultRows` and `itemGroupTaxRows`. `company` is no column of any row: erp2 has one company.
 * - The payment terms and the rows of a payment terms template named a mode of payment by a text (B3a); they now name a record of
 *   `modeOfPayments`. Each distinct text becomes a mode of payment of that name (no type, in use, no code: the numbering counter
 *   issues from 1 on its own) and the column holds its id. `down` puts the names back and takes the catalogs away.
 *
 * Every column naming another catalog record is indexed and has its `belongsTo('<field>Record')`; every filterable column is
 * indexed, and each line table has an index on its foreign key and on each column that names a record or holds a choice, led by
 * that column (`.agents/rules/documents.md`).
 *
 * Self-contained: every field is written out here, never imported from the type declarations.
 */

/** A text as the catalog search stores it: no accents, "đ" as "d", lower case (server/documents/search.ts). */
const searchable = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/Đ/gu, 'd')
    .toLowerCase();

/** The columns every catalog table has, in the order of the earlier migrations. */
function catalogColumns(c: CollectionDefinitionBuilder): void {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).notNull();
}

function catalogIndexes(c: CollectionDefinitionBuilder, table: string): void {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.unique(['code'], { name: `uq_${table}_code` });
  c.index(['active'], { name: `ix_${table}_active` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['name'], { name: `ix_${table}_name` });
  c.unique(['name'], { name: `uq_${table}_name` });
}

/** The line table's own columns, with the primary key and the index on its foreign key. */
function lineBase(c: CollectionDefinitionBuilder, table: string): void {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
}

/** Indexes `<column>` led by itself with the foreign key second, for each column named. */
function lineIndexes(
  c: CollectionDefinitionBuilder,
  table: string,
  names: readonly (readonly [column: string, suffix: string])[],
): void {
  for (const [column, suffix] of names)
    c.index([column, 'documentId'], { name: `ix_${table}_${suffix}` });
}

/** What a line of a sales or purchase template holds (sales_taxes_and_charges.json, purchase_taxes_and_charges.json). */
function taxLineColumns(
  c: CollectionDefinitionBuilder,
  purchase: boolean,
): void {
  if (purchase) {
    c.string('category', { length: 32 }).notNull().defaultTo('total');
    c.string('addDeductTax', { length: 16 }).notNull().defaultTo('add');
  }
  c.string('chargeType', { length: 32 }).notNull();
  c.integer('rowId').nullable();
  c.string('accountHead', { length: 64 }).notNull();
  c.string('costCenter', { length: 64 }).nullable();
  c.text('description').notNull();
  c.boolean('includedInPrintRate').notNull().defaultTo(false);
  c.decimal('rate', { precision: 9, scale: 4 }).nullable();
  c.decimal('taxAmount', { precision: 18, scale: 2 }).nullable();
  c.decimal('taxAmountAfterDiscountAmount', {
    precision: 18,
    scale: 2,
  }).nullable();
  c.decimal('total', { precision: 18, scale: 2 }).nullable();
  c.boolean('includedInPaidAmount').notNull().defaultTo(false);
  c.decimal('netAmount', { precision: 18, scale: 2 }).nullable();
  c.boolean('setByItemTaxTemplate').notNull().defaultTo(false);
  c.boolean('dontRecomputeTax').notNull().defaultTo(false);
}

const ITEM_DEFAULT_COLUMNS = [
  ['defaultPriceList', 'price_list'],
  ['defaultDiscountAccount', 'discount_account'],
  ['buyingCostCenter', 'buying_cost_center'],
  ['defaultSupplier', 'supplier'],
  ['expenseAccount', 'expense_account'],
  ['sellingCostCenter', 'selling_cost_center'],
  ['incomeAccount', 'income_account'],
] as const;

const ITEM_LINES = [
  ['itemDefaultRows', 'item_default_rows', 'defaults'],
  ['itemGroupDefaultRows', 'item_group_default_rows', 'defaults'],
  ['itemTaxRows', 'item_tax_rows', 'taxes'],
  ['itemGroupTaxRows', 'item_group_tax_rows', 'taxes'],
] as const;

/** The two tables that named a mode of payment by a text. */
const MODE_TABLES = [
  ['paymentTerms', 'payment_terms'],
  ['paymentTermsTemplateDetails', 'payment_terms_template_details'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611271200_accounting_banks_taxes',
  async up({ builder, connection, query }) {
    // ---------------------------------------------------------------------------------------------- banks, modes of payment
    await builder.createCollection('banks', (c) => {
      catalogColumns(c);
      c.string('swiftNumber', { length: 64 }).nullable();
      c.string('website', { length: 255 }).nullable();
      catalogIndexes(c, 'banks');
    });
    await builder.createCollection('modeOfPaymentAccounts', (c) => {
      lineBase(c, 'mode_of_payment_accounts');
      c.string('defaultAccount', { length: 64 }).nullable();
      lineIndexes(c, 'mode_of_payment_accounts', [['defaultAccount', 'account']]);
    });
    await builder.createCollection('modeOfPayments', (c) => {
      catalogColumns(c);
      c.string('modeType', { length: 32 }).nullable();
      c.hasMany('accounts', 'modeOfPaymentAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'mode_of_payments');
      c.index(['modeType'], { name: 'ix_mode_of_payments_mode_type' });
    });
    await builder.createCollection('bankAccounts', (c) => {
      catalogColumns(c);
      c.string('bank', { length: 64 }).notNull();
      c.string('companyAccount', { length: 64 }).nullable();
      c.boolean('isDefaultAccount').notNull().defaultTo(false);
      c.boolean('isCompanyAccount').notNull().defaultTo(false);
      c.string('partyType', { length: 16 }).nullable();
      c.string('party', { length: 64 }).nullable();
      c.string('iban', { length: 64 }).nullable();
      c.string('bankAccountNo', { length: 64 }).nullable();
      c.string('branchCode', { length: 64 }).nullable();
      c.boolean('isCreditCard').notNull().defaultTo(false);
      c.belongsTo('bankRecord', 'banks', {
        foreignKey: 'bank',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('companyAccountRecord', 'accounts', {
        foreignKey: 'companyAccount',
        targetKey: 'id',
        constraints: false,
      });
      // The name alone is not unique: the record is "name - bank" (bank_account.py 42).
      c.primary('id', { name: 'pk_bank_accounts' });
      c.index(['createdAt', 'id'], { name: 'ix_bank_accounts_created' });
      c.unique(['code'], { name: 'uq_bank_accounts_code' });
      c.index(['active'], { name: 'ix_bank_accounts_active' });
      c.index(['ownerId'], { name: 'ix_bank_accounts_owner' });
      c.index(['name'], { name: 'ix_bank_accounts_name' });
      c.unique(['name', 'bank'], { name: 'uq_bank_accounts_name_bank' });
      c.index(['bank'], { name: 'ix_bank_accounts_bank' });
      c.index(['companyAccount'], { name: 'ix_bank_accounts_company_account' });
      c.index(['isDefaultAccount'], { name: 'ix_bank_accounts_is_default' });
      c.index(['isCompanyAccount'], { name: 'ix_bank_accounts_is_company' });
      c.index(['partyType'], { name: 'ix_bank_accounts_party_type' });
      c.index(['party'], { name: 'ix_bank_accounts_party' });
      c.index(['isCreditCard'], { name: 'ix_bank_accounts_is_credit_card' });
    });

    // ---------------------------------------------------------------------------------------------- tax templates
    for (const [kind, table, lines, lineTable, purchase] of [
      [
        'salesTaxesAndChargesTemplates',
        'sales_taxes_and_charges_templates',
        'salesTaxesAndCharges',
        'sales_taxes_and_charges',
        false,
      ],
      [
        'purchaseTaxesAndChargesTemplates',
        'purchase_taxes_and_charges_templates',
        'purchaseTaxesAndCharges',
        'purchase_taxes_and_charges',
        true,
      ],
    ] as const) {
      await builder.createCollection(lines, (c) => {
        lineBase(c, lineTable);
        taxLineColumns(c, purchase);
        lineIndexes(c, lineTable, [
          ['chargeType', 'charge_type'],
          ['accountHead', 'account_head'],
          ['costCenter', 'cost_center'],
          ...(purchase
            ? ([
                ['category', 'category'],
                ['addDeductTax', 'add_deduct'],
              ] as const)
            : []),
        ]);
      });
      await builder.createCollection(kind, (c) => {
        catalogColumns(c);
        c.boolean('isDefault').notNull().defaultTo(false);
        c.hasMany('taxes', lines, {
          foreignKey: 'documentId',
          sourceKey: 'id',
          constraints: false,
        });
        catalogIndexes(c, table);
        c.index(['isDefault'], { name: `ix_${table}_is_default` });
      });
    }
    await builder.createCollection('itemTaxTemplateDetails', (c) => {
      lineBase(c, 'item_tax_template_details');
      c.string('taxType', { length: 64 }).notNull();
      c.decimal('taxRate', { precision: 9, scale: 4 }).nullable();
      c.boolean('notApplicable').notNull().defaultTo(false);
      lineIndexes(c, 'item_tax_template_details', [['taxType', 'tax_type']]);
    });
    await builder.createCollection('itemTaxTemplates', (c) => {
      catalogColumns(c);
      c.string('vatKind', { length: 16 }).notNull().defaultTo('byRate');
      c.hasMany('taxes', 'itemTaxTemplateDetails', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'item_tax_templates');
      c.index(['vatKind'], { name: 'ix_item_tax_templates_vat_kind' });
    });

    // ---------------------------------------------------------------------------------------------- items and item groups
    for (const [collection, table, kind] of ITEM_LINES)
      await builder.createCollection(collection, (c) => {
        lineBase(c, table);
        if (kind === 'defaults') {
          for (const [column] of ITEM_DEFAULT_COLUMNS)
            c.string(column, { length: 64 }).nullable();
          lineIndexes(
            c,
            table,
            ITEM_DEFAULT_COLUMNS.map(([column, suffix]) => [column, suffix]),
          );
        } else {
          c.string('itemTaxTemplate', { length: 64 }).notNull();
          c.date('validFrom').nullable();
          c.decimal('maximumNetRate', { precision: 18, scale: 2 }).nullable();
          c.decimal('minimumNetRate', { precision: 18, scale: 2 }).nullable();
          lineIndexes(c, table, [['itemTaxTemplate', 'template']]);
        }
      });
    await builder.alterCollection('items', (c) => {
      c.boolean('isPurchaseItem').notNull().defaultTo(true);
      c.boolean('isSalesItem').notNull().defaultTo(true);
      c.hasMany('itemDefaults', 'itemDefaultRows', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('taxes', 'itemTaxRows', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.index(['isPurchaseItem'], { name: 'ix_items_is_purchase_item' });
      c.index(['isSalesItem'], { name: 'ix_items_is_sales_item' });
    });
    await builder.alterCollection('itemGroups', (c) => {
      c.hasMany('itemGroupDefaults', 'itemGroupDefaultRows', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('taxes', 'itemGroupTaxRows', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });

    // ---------------------------------------------------------------------------------------------- the mode of payment of a term
    const names = new Set<string>();
    for (const [table] of MODE_TABLES) {
      const rows = await query
        .selectFrom(table)
        .select(['modeOfPayment'])
        .where('modeOfPayment', 'is not', null)
        .execute<{ modeOfPayment: string }>();
      for (const row of rows) {
        if (row.modeOfPayment.trim()) names.add(row.modeOfPayment);
        else
          await query
            .updateTable(table)
            .set({ modeOfPayment: null })
            .where('modeOfPayment', '=', row.modeOfPayment)
            .execute();
      }
    }
    const now = new Date();
    for (const name of names) {
      const id = randomUUID();
      await query
        .insertInto('modeOfPayments')
        .values({
          id,
          code: null,
          active: true,
          ownerId: null,
          createdById: null,
          updatedById: null,
          searchText: `||${searchable(name)}|`,
          createdAt: now,
          updatedAt: now,
          name,
          modeType: null,
        })
        .execute();
      for (const [table] of MODE_TABLES)
        await query
          .updateTable(table)
          .set({ modeOfPayment: id })
          .where('modeOfPayment', '=', name)
          .execute();
    }
    // Text that held nothing but blanks is no mode of payment.
    for (const [table] of MODE_TABLES)
      await query
        .updateTable(table)
        .set({ modeOfPayment: null })
        .where('modeOfPayment', '=', '')
        .execute();
    await builder.alterCollection('paymentTerms', (c) => {
      c.belongsTo('modeOfPaymentRecord', 'modeOfPayments', {
        foreignKey: 'modeOfPayment',
        targetKey: 'id',
        constraints: false,
      });
    });
    await builder.alterCollection('paymentTermsTemplateDetails', (c) => {
      c.index(['modeOfPayment', 'documentId'], {
        name: 'ix_payment_terms_template_details_mode_of_payment',
      });
    });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const table of [
      'banks',
      'mode_of_payments',
      'bank_accounts',
      'sales_taxes_and_charges_templates',
      'purchase_taxes_and_charges_templates',
      'item_tax_templates',
    ]) {
      await knex.raw(
        `CREATE INDEX ix_${table}_name_trgm ON ?? USING gin (lower(??) ${ops})`,
        [table, 'name'],
      );
      await knex.raw(
        `CREATE INDEX ix_${table}_search_text ON ?? USING gin (search_text ${ops})`,
        [table],
      );
    }
    await knex.raw(
      `CREATE INDEX ix_bank_accounts_party_trgm ON ?? USING gin (lower(??) ${ops})`,
      ['bank_accounts', 'party'],
    );
  },

  async down({ builder, query }) {
    // The names back in the two tables, from the modes of payment this migration kept or made.
    const modes = await query
      .selectFrom('modeOfPayments')
      .select(['id', 'name'])
      .execute<{ id: string; name: string }>();
    await builder.alterCollection('paymentTerms', (c) => {
      // `belongsTo` creates the index of its foreign key itself, under this name; `dropFields` leaves it.
      c.dropIndex('idx_payment_terms_mode_of_payment');
      c.dropFields('modeOfPaymentRecord');
    });
    await builder.alterCollection('paymentTermsTemplateDetails', (c) => {
      c.dropIndex('ix_payment_terms_template_details_mode_of_payment');
    });
    for (const mode of modes)
      for (const [table] of MODE_TABLES)
        await query
          .updateTable(table)
          .set({ modeOfPayment: mode.name.slice(0, 64) })
          .where('modeOfPayment', '=', mode.id)
          .execute();
    await builder.alterCollection('itemGroups', (c) => {
      c.dropFields('itemGroupDefaults', 'taxes');
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields('itemDefaults', 'taxes', 'isPurchaseItem', 'isSalesItem');
    });
    for (const [collection] of [...ITEM_LINES].reverse())
      await builder.dropCollection(collection);
    await builder.dropCollection('itemTaxTemplates');
    await builder.dropCollection('itemTaxTemplateDetails');
    await builder.dropCollection('purchaseTaxesAndChargesTemplates');
    await builder.dropCollection('purchaseTaxesAndCharges');
    await builder.dropCollection('salesTaxesAndChargesTemplates');
    await builder.dropCollection('salesTaxesAndCharges');
    await builder.dropCollection('bankAccounts');
    await builder.dropCollection('modeOfPayments');
    await builder.dropCollection('modeOfPaymentAccounts');
    await builder.dropCollection('banks');
  },
});
export default migration;
