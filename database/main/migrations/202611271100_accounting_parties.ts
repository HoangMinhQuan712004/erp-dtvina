import { randomUUID } from 'node:crypto';

import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B3a of the accounting plan (docs/design/accounting-plan.md; docs/design/accounting-fields/khai-bao.md: Customer,
 * Customer Credit Limit, Party Account, Customer Group, Supplier, Supplier Group, Payment Term, Payment Terms Template and its
 * row, Company, Price List):
 *
 * - New catalogs of the Kế toán module: `paymentTerms`, `paymentTermsTemplates` with their rows `paymentTermsTemplateDetails`.
 *   The name of a term and of a template is unique (autoname `field:payment_term_name`, `field:template_name`).
 * - New catalogs of the Mua hàng module: `supplierGroups` (a tree, root "Tất cả nhóm nhà cung cấp" made here, as B1 does for the
 *   customer groups) and `suppliers`, with the account rows `supplierGroupAccounts` and `supplierAccounts`.
 * - The customers and the customer groups get the account rows (`customerAccounts`, `customerGroupAccounts`), the credit limit
 *   rows (`customerCreditLimits`, `customerGroupCreditLimits`) and `paymentTerms`; the customers also `releaseDate` and
 *   `isFrozen`. `company` is no column of any row: erp2 has one company, so each of these tables holds at most one row per party.
 * - The price lists get `buying` and `selling` (price_list.json); every list that exists was a selling list, so `selling` is true
 *   and `buying` false.
 * - The company gets `defaultExpenseAccount`; a company whose loaded chart is the Circular 99 template takes the leaf account
 *   numbered 6321, as the loader does.
 * - The old customer columns go: `creditLimit` becomes a credit limit row, and `creditDays` a payment terms template "Công nợ N
 *   ngày" (one row of 100 percent due N days after the invoice date, one template for each N in use) that the customer names in
 *   `paymentTerms` (accounting.md 2.5). The templates made here have no code: the numbering counter issues from 1 on its own.
 *
 * Every column naming another catalog record is indexed and has its `belongsTo('<field>Record')`; every filterable column is
 * indexed (`.agents/rules/documents.md`). `down` restores `creditLimit` from the credit limit rows and `creditDays` from the
 * templates of the shape this migration made (one row, 100 percent, N days after the invoice date, named "Công nợ N ngày"),
 * clears the payment terms those customers and the company named, and drops everything else it made: the other templates, the
 * suppliers and the account rows go with their tables, and a customer with a second kind of template loses its terms.
 *
 * Self-contained: every field is written out here, never imported from the type declarations.
 */

const TEMPLATE_NAME = /^Công nợ (\d+) ngày$/u;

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
}

/** A line table of a party: its key is `documentId`, with an index on each catalog column led by it (documents.md). */
const PARTY_LINES = [
  ['customerAccounts', 'customer_accounts', 'account'],
  ['customerGroupAccounts', 'customer_group_accounts', 'account'],
  ['supplierAccounts', 'supplier_accounts', 'account'],
  ['supplierGroupAccounts', 'supplier_group_accounts', 'account'],
  ['customerCreditLimits', 'customer_credit_limits', 'credit'],
  ['customerGroupCreditLimits', 'customer_group_credit_limits', 'credit'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611271100_accounting_parties',
  async up({ builder, connection, query }) {
    // ---------------------------------------------------------------------------------------------- payment terms
    await builder.createCollection('paymentTermsTemplateDetails', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('paymentTerm', { length: 64 }).nullable();
      c.text('description').nullable();
      c.decimal('invoicePortion', { precision: 9, scale: 4 }).notNull();
      c.string('dueDateBasedOn', { length: 40 }).notNull();
      c.integer('creditDays').nullable();
      c.integer('creditMonths').nullable();
      c.string('modeOfPayment', { length: 64 }).nullable();
      c.string('discountType', { length: 16 }).nullable();
      c.decimal('discount', { precision: 18, scale: 4 }).nullable();
      c.string('discountValidityBasedOn', { length: 40 }).nullable();
      c.integer('discountValidity').nullable();
      c.primary('id', { name: 'pk_payment_terms_template_details' });
      c.index(['documentId'], {
        name: 'ix_payment_terms_template_details_document',
      });
      c.index(['paymentTerm', 'documentId'], {
        name: 'ix_payment_terms_template_details_term',
      });
      c.index(['dueDateBasedOn', 'documentId'], {
        name: 'ix_payment_terms_template_details_due_based',
      });
      c.index(['discountType', 'documentId'], {
        name: 'ix_payment_terms_template_details_discount_type',
      });
      c.index(['discountValidityBasedOn', 'documentId'], {
        name: 'ix_payment_terms_template_details_validity_based',
      });
    });
    await builder.createCollection('paymentTerms', (c) => {
      catalogColumns(c);
      c.decimal('invoicePortion', { precision: 9, scale: 4 }).nullable();
      c.string('modeOfPayment', { length: 64 }).nullable();
      c.string('dueDateBasedOn', { length: 40 }).nullable();
      c.integer('creditDays').nullable();
      c.integer('creditMonths').nullable();
      c.text('description').nullable();
      c.string('discountType', { length: 16 }).nullable();
      c.decimal('discount', { precision: 18, scale: 4 }).nullable();
      c.string('discountValidityBasedOn', { length: 40 }).nullable();
      c.integer('discountValidity').nullable();
      catalogIndexes(c, 'payment_terms');
      c.unique(['name'], { name: 'uq_payment_terms_name' });
      c.index(['dueDateBasedOn'], { name: 'ix_payment_terms_due_based' });
      c.index(['discountType'], { name: 'ix_payment_terms_discount_type' });
      c.index(['discountValidityBasedOn'], {
        name: 'ix_payment_terms_validity_based',
      });
    });
    await builder.createCollection('paymentTermsTemplates', (c) => {
      catalogColumns(c);
      c.boolean('allocatePaymentBasedOnPaymentTerms')
        .notNull()
        .defaultTo(false);
      c.hasMany('terms', 'paymentTermsTemplateDetails', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'payment_terms_templates');
      c.unique(['name'], { name: 'uq_payment_terms_templates_name' });
    });

    // ---------------------------------------------------------------------------------------------- party line tables
    for (const [collection, table, kind] of PARTY_LINES)
      await builder.createCollection(collection, (c) => {
        c.string('id', { length: 64 }).notNull();
        c.string('documentId', { length: 64 }).notNull();
        c.integer('sort').nullable();
        if (kind === 'account') {
          c.string('account', { length: 64 }).nullable();
          c.string('advanceAccount', { length: 64 }).nullable();
        } else {
          c.decimal('creditLimit', { precision: 18, scale: 2 }).nullable();
          c.decimal('overdueBillingThreshold', {
            precision: 18,
            scale: 2,
          }).nullable();
        }
        c.primary('id', { name: `pk_${table}` });
        c.index(['documentId'], { name: `ix_${table}_document` });
        if (kind === 'account') {
          c.index(['account', 'documentId'], { name: `ix_${table}_account` });
          c.index(['advanceAccount', 'documentId'], {
            name: `ix_${table}_advance_account`,
          });
        }
      });

    // ---------------------------------------------------------------------------------------------- supplier group, supplier
    await builder.createCollection('supplierGroups', (c) => {
      catalogColumns(c);
      c.boolean('isGroup').notNull().defaultTo(false);
      c.string('parentSupplierGroup', { length: 64 }).nullable();
      c.integer('lft').notNull().defaultTo(0);
      c.integer('rgt').notNull().defaultTo(0);
      c.string('oldParent', { length: 64 }).nullable();
      c.string('paymentTerms', { length: 64 }).nullable();
      c.belongsTo('parentSupplierGroupRecord', 'supplierGroups', {
        foreignKey: 'parentSupplierGroup',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('paymentTermsRecord', 'paymentTermsTemplates', {
        foreignKey: 'paymentTerms',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('accounts', 'supplierGroupAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'supplier_groups');
      c.index(['parentSupplierGroup'], { name: 'ix_supplier_groups_parent' });
      c.index(['isGroup'], { name: 'ix_supplier_groups_is_group' });
      c.index(['lft', 'rgt'], { name: 'ix_supplier_groups_lft_rgt' });
      c.index(['paymentTerms'], { name: 'ix_supplier_groups_payment_terms' });
    });
    await builder.createCollection('suppliers', (c) => {
      catalogColumns(c);
      c.string('supplierType', { length: 32 }).notNull();
      c.string('supplierGroup', { length: 64 }).nullable();
      c.string('taxId', { length: 32 }).nullable();
      c.string('defaultPriceList', { length: 64 }).nullable();
      c.string('paymentTerms', { length: 64 }).nullable();
      c.boolean('onHold').notNull().defaultTo(false);
      c.string('holdType', { length: 16 }).nullable();
      c.date('releaseDate').nullable();
      c.boolean('isFrozen').notNull().defaultTo(false);
      for (const [field, target] of [
        ['supplierGroup', 'supplierGroups'],
        ['defaultPriceList', 'priceLists'],
        ['paymentTerms', 'paymentTermsTemplates'],
      ] as const)
        c.belongsTo(`${field}Record`, target, {
          foreignKey: field,
          targetKey: 'id',
          constraints: false,
        });
      c.hasMany('accounts', 'supplierAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'suppliers');
      c.index(['supplierType'], { name: 'ix_suppliers_type' });
      c.index(['supplierGroup'], { name: 'ix_suppliers_group' });
      c.index(['defaultPriceList'], { name: 'ix_suppliers_price_list' });
      c.index(['paymentTerms'], { name: 'ix_suppliers_payment_terms' });
      c.index(['onHold'], { name: 'ix_suppliers_on_hold' });
      c.index(['holdType'], { name: 'ix_suppliers_hold_type' });
      c.index(['isFrozen'], { name: 'ix_suppliers_is_frozen' });
    });
    // The one root of the supplier groups, as B1 made one for each tree it turned on.
    const now = new Date();
    await query
      .insertInto('supplierGroups')
      .values({
        id: randomUUID(),
        code: null,
        active: true,
        ownerId: null,
        createdById: null,
        updatedById: null,
        searchText: '||tat ca nhom nha cung cap|',
        createdAt: now,
        updatedAt: now,
        name: 'Tất cả nhóm nhà cung cấp',
        isGroup: true,
        parentSupplierGroup: null,
        paymentTerms: null,
        lft: 1,
        rgt: 2,
        oldParent: null,
      })
      .execute();

    // ---------------------------------------------------------------------------------------------- customers, groups, price lists, company
    await builder.alterCollection('customerGroups', (c) => {
      c.string('paymentTerms', { length: 64 }).nullable();
      c.belongsTo('paymentTermsRecord', 'paymentTermsTemplates', {
        foreignKey: 'paymentTerms',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('accounts', 'customerGroupAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('creditLimits', 'customerGroupCreditLimits', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.index(['paymentTerms'], { name: 'ix_customer_groups_payment_terms' });
    });
    await builder.alterCollection('customers', (c) => {
      c.string('paymentTerms', { length: 64 }).nullable();
      c.date('releaseDate').nullable();
      c.boolean('isFrozen').notNull().defaultTo(false);
      c.belongsTo('paymentTermsRecord', 'paymentTermsTemplates', {
        foreignKey: 'paymentTerms',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('accounts', 'customerAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('creditLimits', 'customerCreditLimits', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.index(['paymentTerms'], { name: 'ix_customers_payment_terms' });
      c.index(['isFrozen'], { name: 'ix_customers_is_frozen' });
    });
    await builder.alterCollection('priceLists', (c) => {
      c.boolean('buying').notNull().defaultTo(false);
      c.boolean('selling').notNull().defaultTo(true);
      c.index(['buying'], { name: 'ix_price_lists_buying' });
      c.index(['selling'], { name: 'ix_price_lists_selling' });
    });
    await builder.alterCollection('companies', (c) => {
      c.string('defaultExpenseAccount', { length: 64 }).nullable();
    });
    const company = await query
      .selectFrom('companies')
      .select(['chartOfAccounts'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ chartOfAccounts: string | null }>();
    if (company?.chartOfAccounts === 'vn_tt99_2025') {
      const cost = await query
        .selectFrom('accounts')
        .select(['id'])
        .where('accountNumber', '=', '6321')
        .where('isGroup', '=', false)
        .executeTakeFirst<{ id: string }>();
      if (cost)
        await query
          .updateTable('companies')
          .set({ defaultExpenseAccount: cost.id })
          .where('id', '=', 'main')
          .execute();
    }

    // ---------------------------------------------------------------------------------------------- move the old customer columns
    const customers = await query
      .selectFrom('customers')
      .select(['id', 'creditLimit', 'creditDays'])
      .execute<{
        id: string;
        creditLimit: string | number | null;
        creditDays: number | null;
      }>();
    const templates = new Map<number, string>();
    for (const customer of customers) {
      if (customer.creditLimit !== null && customer.creditLimit !== undefined)
        await query
          .insertInto('customerCreditLimits')
          .values({
            id: randomUUID(),
            documentId: customer.id,
            sort: 0,
            creditLimit: customer.creditLimit,
            overdueBillingThreshold: null,
          })
          .execute();
      if (customer.creditDays === null || customer.creditDays === undefined)
        continue;
      const days = Number(customer.creditDays);
      let template = templates.get(days);
      if (!template) {
        template = randomUUID();
        templates.set(days, template);
        const name = `Công nợ ${days} ngày`;
        await query
          .insertInto('paymentTermsTemplates')
          .values({
            id: template,
            code: null,
            active: true,
            ownerId: null,
            createdById: null,
            updatedById: null,
            searchText: `||${searchable(name)}|`,
            createdAt: now,
            updatedAt: now,
            name,
            allocatePaymentBasedOnPaymentTerms: false,
          })
          .execute();
        await query
          .insertInto('paymentTermsTemplateDetails')
          .values({
            id: randomUUID(),
            documentId: template,
            sort: 0,
            paymentTerm: null,
            description: null,
            invoicePortion: 100,
            dueDateBasedOn: 'daysAfterInvoiceDate',
            creditDays: days,
            creditMonths: 0,
            modeOfPayment: null,
            discountType: 'percentage',
            discount: null,
            discountValidityBasedOn: 'daysAfterInvoiceDate',
            discountValidity: null,
          })
          .execute();
      }
      await query
        .updateTable('customers')
        .set({ paymentTerms: template })
        .where('id', '=', customer.id)
        .execute();
    }
    await builder.alterCollection('customers', (c) => {
      c.dropFields('creditLimit', 'creditDays');
    });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const table of [
      'payment_terms',
      'payment_terms_templates',
      'supplier_groups',
      'suppliers',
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
      `CREATE INDEX ix_suppliers_tax_id_trgm ON ?? USING gin (lower(??) ${ops})`,
      ['suppliers', 'tax_id'],
    );
  },

  async down({ builder, query }) {
    // The old columns back, filled from the rows and templates this migration shaped.
    await builder.alterCollection('customers', (c) => {
      c.decimal('creditLimit', { precision: 18, scale: 2 }).nullable();
      c.integer('creditDays').nullable();
    });
    const limits = await query
      .selectFrom('customerCreditLimits')
      .select(['documentId', 'creditLimit'])
      .orderBy('sort')
      .execute<{ documentId: string; creditLimit: string | number | null }>();
    for (const limit of limits)
      await query
        .updateTable('customers')
        .set({ creditLimit: limit.creditLimit })
        .where('id', '=', limit.documentId)
        .execute();
    const named = await query
      .selectFrom('paymentTermsTemplates')
      .select(['id', 'name'])
      .execute<{ id: string; name: string }>();
    for (const template of named) {
      const match = TEMPLATE_NAME.exec(template.name);
      if (!match) continue;
      const rows = await query
        .selectFrom('paymentTermsTemplateDetails')
        .select(['dueDateBasedOn', 'creditDays', 'invoicePortion'])
        .where('documentId', '=', template.id)
        .execute<{
          dueDateBasedOn: string;
          creditDays: number | null;
          invoicePortion: string | number;
        }>();
      const [only] = rows;
      // Only a template of the shape the migration made: one row, 100 percent, N days after the invoice date.
      if (
        rows.length !== 1 ||
        !only ||
        only.dueDateBasedOn !== 'daysAfterInvoiceDate' ||
        Number(only.invoicePortion) !== 100 ||
        Number(only.creditDays) !== Number(match[1])
      )
        continue;
      await query
        .updateTable('customers')
        .set({ creditDays: Number(match[1]) })
        .where('paymentTerms', '=', template.id)
        .execute();
      await query
        .updateTable('customers')
        .set({ paymentTerms: null })
        .where('paymentTerms', '=', template.id)
        .execute();
      await query
        .updateTable('companies')
        .set({ paymentTerms: null })
        .where('paymentTerms', '=', template.id)
        .execute();
    }
    await builder.alterCollection('companies', (c) => {
      c.dropFields('defaultExpenseAccount');
    });
    await builder.alterCollection('priceLists', (c) => {
      c.dropFields('buying', 'selling');
    });
    await builder.alterCollection('customers', (c) => {
      c.dropFields(
        'accounts',
        'creditLimits',
        'paymentTermsRecord',
        'paymentTerms',
        'releaseDate',
        'isFrozen',
      );
    });
    await builder.alterCollection('customerGroups', (c) => {
      c.dropFields(
        'accounts',
        'creditLimits',
        'paymentTermsRecord',
        'paymentTerms',
      );
    });
    await builder.dropCollection('suppliers');
    await builder.dropCollection('supplierGroups');
    for (const [collection] of [...PARTY_LINES].reverse())
      await builder.dropCollection(collection);
    await builder.dropCollection('paymentTermsTemplates');
    await builder.dropCollection('paymentTerms');
    await builder.dropCollection('paymentTermsTemplateDetails');
  },
});
export default migration;
