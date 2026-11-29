import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B11 of the accounting completion plan (docs/design/accounting-completion-plan.md; docs/design/accounting-fields/
 * gd2-so-ky-chieu.md, sections 2 and 3, 11.1): accounting dimensions, the filters on them, the cost centre allocation, the project
 * catalog, the six columns every voucher table gets, and the two settings.
 *
 * - `accountingDimensions` (catalog: `name` is ERPNext's `label`, the record's name; `active` is `disabled` the other way round)
 *   with `slot` (1 to 5: which of the ledger's `dimension1..5` columns the dimension writes; unique, so a dimension only takes a free
 *   slot and nothing is created when it is added) and `documentType` (the catalog its values are records of). Its child
 *   `accountingDimensionDefaults` is `dimension_defaults` (`accounting_dimension_detail.json`): the default value, the two
 *   mandatory flags, the offsetting account. One company, so there is no `company` column and the table holds at most one row.
 * - `accountingDimensionFilters` with `accountingDimensionFilterAccounts` (`applicable_on_account`) and
 *   `accountingDimensionFilterValues` (`allowed_dimension`). `fieldname` is the ledger column the filter is about (`costCenter`,
 *   `project` or `dimension1..5`).
 * - `costCenterAllocations` (a document that is approved and cancelled, like ERPNext's submittable one) and its child
 *   `costCenterAllocationPercentages`.
 * - `projects`: the identity fields of ERPNext's Project that the accounts use. Not the project module (tasks, timesheets, costing).
 * - `dimension1..5` and `project` on every table of a voucher that posts: both invoices (head, items, taxes), the payment entry
 *   (head, deductions, advance taxes), the journal entry lines and the head of the opening invoice runs. The ledger, the payment
 *   ledger and the closing balances have had them since B4 and B10. `dimension1..5` are `string(140)` and `project` is `string(64)`,
 *   as in the ledger.
 * - `accountSettings.enableAccountingDimensions` (default false: it only decides whether a form shows the dimension cells, never
 *   whether the path posts them) and `disableIncludeDimensions` (default false: whether the ledger report starts with the
 *   dimension columns off).
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every field is written out, never imported from the
 * declarations. `down` drops what `up` made, and exactly the columns `up` added.
 */

const VOUCHER_TABLES = [
  'salesInvoices',
  'salesInvoiceItems',
  'salesInvoiceTaxes',
  'purchaseInvoices',
  'purchaseInvoiceItems',
  'purchaseInvoiceTaxes',
  'paymentEntries',
  'paymentEntryDeductions',
  'advanceTaxesAndCharges',
  'journalEntryAccounts',
  'openingInvoiceRuns',
] as const;

const dimensionColumns = (c: CollectionDefinitionBuilder): void => {
  for (const index of [1, 2, 3, 4, 5])
    c.string(`dimension${index}`, { length: 140 }).nullable();
  c.string('project', { length: 64 }).nullable();
};

/** The columns every catalog table has (the framework's), as the B10 period table writes them. */
const catalogColumns = (c: CollectionDefinitionBuilder): void => {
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
};

const migration: MigrationDefinition = defineMigration({
  name: '202611291200_accounting_dimensions',
  async up({ builder }) {
    // 2.1 and 2.2: the dimension and its defaults.
    await builder.createCollection('accountingDimensionDefaults', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('defaultDimension', { length: 140 }).nullable();
      c.boolean('mandatoryForBs').notNull().defaultTo(false);
      c.boolean('mandatoryForPl').notNull().defaultTo(false);
      c.boolean('automaticallyPostBalancingAccountingEntry')
        .notNull()
        .defaultTo(false);
      c.string('offsettingAccount', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_accounting_dimension_defaults' });
      c.index(['documentId'], {
        name: 'ix_accounting_dimension_defaults_document',
      });
    });
    await builder.createCollection('accountingDimensions', (c) => {
      catalogColumns(c);
      c.integer('slot').notNull();
      c.string('documentType', { length: 64 }).notNull();
      c.hasMany('defaults', 'accountingDimensionDefaults', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_accounting_dimensions' });
      c.index(['createdAt', 'id'], { name: 'ix_accounting_dimensions_created' });
      c.unique(['code'], { name: 'uq_accounting_dimensions_code' });
      c.unique(['name'], { name: 'uq_accounting_dimensions_name' });
      c.unique(['slot'], { name: 'uq_accounting_dimensions_slot' });
      c.unique(['documentType'], {
        name: 'uq_accounting_dimensions_document_type',
      });
      c.index(['active'], { name: 'ix_accounting_dimensions_active' });
      c.index(['ownerId'], { name: 'ix_accounting_dimensions_owner' });
    });

    // 2.3 to 2.5: the filter, its accounts and its values.
    await builder.createCollection('accountingDimensionFilterAccounts', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('account', { length: 64 }).notNull();
      c.boolean('isMandatory').notNull().defaultTo(false);
      c.primary('id', { name: 'pk_accounting_dimension_filter_accounts' });
      c.index(['documentId'], {
        name: 'ix_accounting_dimension_filter_accounts_document',
      });
      // "Which filter holds this account" is asked on every save and on every posting.
      c.index(['account'], {
        name: 'ix_accounting_dimension_filter_accounts_account',
      });
    });
    await builder.createCollection('accountingDimensionFilterValues', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('dimensionValue', { length: 140 }).notNull();
      c.primary('id', { name: 'pk_accounting_dimension_filter_values' });
      c.index(['documentId'], {
        name: 'ix_accounting_dimension_filter_values_document',
      });
    });
    await builder.createCollection('accountingDimensionFilters', (c) => {
      catalogColumns(c);
      c.string('accountingDimension', { length: 64 }).notNull();
      c.string('fieldname', { length: 64 }).nullable();
      c.string('allowOrRestrict', { length: 16 }).notNull().defaultTo('allow');
      c.boolean('applyRestrictionOnValues').notNull().defaultTo(true);
      c.hasMany('accounts', 'accountingDimensionFilterAccounts', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('dimensions', 'accountingDimensionFilterValues', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_accounting_dimension_filters' });
      c.index(['createdAt', 'id'], {
        name: 'ix_accounting_dimension_filters_created',
      });
      c.unique(['code'], { name: 'uq_accounting_dimension_filters_code' });
      c.unique(['name'], { name: 'uq_accounting_dimension_filters_name' });
      c.index(['active'], { name: 'ix_accounting_dimension_filters_active' });
      c.index(['ownerId'], { name: 'ix_accounting_dimension_filters_owner' });
      c.index(['accountingDimension'], {
        name: 'ix_accounting_dimension_filters_dimension',
      });
    });

    // 3.1 and 3.2: the allocation, a document like the journal entry in its framework columns.
    await builder.createCollection('costCenterAllocationPercentages', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('costCenter', { length: 64 }).notNull();
      c.decimal('percentage', { precision: 21, scale: 9 }).nullable();
      c.primary('id', { name: 'pk_cost_center_allocation_percentages' });
      c.index(['documentId'], {
        name: 'ix_cost_center_allocation_percentages_document',
      });
      c.index(['costCenter'], {
        name: 'ix_cost_center_allocation_percentages_cost_center',
      });
    });
    await builder.createCollection('costCenterAllocations', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('number', { length: 64 }).nullable();
      c.string('numberingSeriesId', { length: 64 }).nullable();
      c.string('referenceNo', { length: 100 }).nullable();
      c.string('unitId', { length: 64 }).nullable();
      c.string('status', { length: 32 }).notNull().defaultTo('draft');
      c.text('scopeUsers').nullable();
      c.text('scopeUnits').nullable();
      c.text('viewerUsers').nullable();
      c.text('approverUsers').nullable();
      c.text('workUnits').nullable();
      c.string('paramVersionId', { length: 64 }).nullable();
      c.integer('lifecycleVersion').nullable();
      c.datetimeTz('statusChangedAt').nullable();
      c.string('processDefinition', { length: 100 }).nullable();
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.text('searchText').nullable();
      c.string('mainCostCenter', { length: 64 }).nullable();
      c.date('validFrom').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.hasMany('allocationPercentages', 'costCenterAllocationPercentages', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_cost_center_allocations' });
      c.index(['createdAt', 'id'], { name: 'ix_cost_center_allocations_created' });
      c.index(['status'], { name: 'ix_cost_center_allocations_status' });
      c.index(['number'], { name: 'ix_cost_center_allocations_number' });
      c.index(['ownerId'], { name: 'ix_cost_center_allocations_owner' });
      c.index(['unitId'], { name: 'ix_cost_center_allocations_unit' });
      // The posting path asks "the newest approved allocation of this centre on or before this day" for every ledger line.
      c.index(['mainCostCenter', 'status', 'validFrom'], {
        name: 'ix_cost_center_allocations_main',
      });
    });

    // The project catalog (project.json: the identity fields, none of the project module).
    await builder.createCollection('projects', (c) => {
      catalogColumns(c);
      c.string('status', { length: 32 }).notNull().defaultTo('open');
      c.date('expectedStartDate').nullable();
      c.date('expectedEndDate').nullable();
      c.string('customer', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.text('notes').nullable();
      c.primary('id', { name: 'pk_projects' });
      c.index(['createdAt', 'id'], { name: 'ix_projects_created' });
      c.unique(['code'], { name: 'uq_projects_code' });
      c.unique(['name'], { name: 'uq_projects_name' });
      c.index(['active'], { name: 'ix_projects_active' });
      c.index(['ownerId'], { name: 'ix_projects_owner' });
      c.index(['status'], { name: 'ix_projects_status' });
      c.index(['customer'], { name: 'ix_projects_customer' });
      c.index(['costCenter'], { name: 'ix_projects_cost_center' });
    });

    // 11.1: the six columns on every voucher table.
    for (const table of VOUCHER_TABLES)
      await builder.alterCollection(table, (c) => {
        dimensionColumns(c);
      });

    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('enableAccountingDimensions').notNull().defaultTo(false);
      c.boolean('disableIncludeDimensions').notNull().defaultTo(false);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('enableAccountingDimensions', 'disableIncludeDimensions');
    });
    for (const table of [...VOUCHER_TABLES].reverse())
      await builder.alterCollection(table, (c) => {
        c.dropFields(
          'dimension1',
          'dimension2',
          'dimension3',
          'dimension4',
          'dimension5',
          'project',
        );
      });
    await builder.dropCollection('projects');
    await builder.dropCollection('costCenterAllocations');
    await builder.dropCollection('costCenterAllocationPercentages');
    await builder.dropCollection('accountingDimensionFilters');
    await builder.dropCollection('accountingDimensionFilterValues');
    await builder.dropCollection('accountingDimensionFilterAccounts');
    await builder.dropCollection('accountingDimensions');
    await builder.dropCollection('accountingDimensionDefaults');
  },
});

export default migration;
