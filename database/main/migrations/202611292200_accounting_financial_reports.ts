import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Step B16 part 1 of the accounting completion plan (docs/design/accounting-completion-plan.md; docs/design/accounting-fields/
 * gd2-bao-cao.md section 10 step 1 and gd2-nhac-no-lap-lai-bao-cao.md section 6): the tables the financial statements and the report
 * template engine stand on.
 *
 * - `accountCategories` (ERPNext `account_category`; `name` is its `account_category_name`, `rootType` its `root_type`, `description`).
 * - `accounts.accountCategory`: the name of the category an account belongs to (ERPNext stores the name, so does this).
 * - `financialReportTemplates` (`financial_report_template`; ERPNext's `disabled` is `active` the other way round) with the two cells
 *   the TT99 statements need (`columnLayout`, `compareDefault`) and `negativeStyle`; `financialReportRows` (`financial_report_row`).
 * - `accountingReportRuns` (`accounting_report_run`, gd2-bao-cao.md 5.7). `resultFile` is the gzipped JSON of the result written
 *   as base64 text inside the row: there is no folder the processes share, and a result is a few hundred kilobytes at most.
 *   `manual` holds the entries by hand of a return (the VAT return of part 2), empty for every other report.
 *
 * Nothing has a foreign key (the framework's convention); every column a list or the sweep filters on is indexed. Self-contained:
 * every field is written out, never imported from the declarations. `down` drops what `up` made, step by step in reverse.
 */

/** The columns every catalog table has (the framework's), as the dunning migration writes them. */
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
  name: '202611292200_accounting_financial_reports',
  async up({ builder }) {
    await builder.createCollection('accountCategories', (c) => {
      catalogColumns(c);
      c.text('description').nullable();
      c.string('rootType', { length: 16 }).nullable();
      c.primary('id', { name: 'pk_account_categories' });
      c.index(['createdAt', 'id'], { name: 'ix_account_categories_created' });
      c.unique(['code'], { name: 'uq_account_categories_code' });
      c.unique(['name'], { name: 'uq_account_categories_name' });
      c.index(['rootType'], { name: 'ix_account_categories_root_type' });
    });
    await builder.alterCollection('accounts', (c) => {
      c.string('accountCategory', { length: 255 }).nullable();
      c.index(['accountCategory'], { name: 'ix_accounts_account_category' });
    });
    await builder.createCollection('financialReportRows', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('referenceCode', { length: 140 }).nullable();
      c.string('displayName', { length: 255 }).nullable();
      c.integer('indentationLevel').notNull().defaultTo(0);
      c.string('dataSource', { length: 24 }).nullable();
      c.string('balanceType', { length: 24 }).nullable();
      c.boolean('boldText').notNull().defaultTo(false);
      c.boolean('italicText').notNull().defaultTo(false);
      c.boolean('hiddenCalculation').notNull().defaultTo(false);
      c.boolean('hideWhenEmpty').notNull().defaultTo(false);
      c.boolean('reverseSign').notNull().defaultTo(false);
      c.text('calculationFormula').nullable();
      c.boolean('includeInCharts').notNull().defaultTo(false);
      c.string('color', { length: 32 }).nullable();
      c.string('fieldtype', { length: 16 }).nullable();
      c.boolean('advancedFiltering').notNull().defaultTo(false);
      c.primary('id', { name: 'pk_financial_report_rows' });
      c.index(['documentId'], { name: 'ix_financial_report_rows_document' });
    });
    await builder.createCollection('financialReportTemplates', (c) => {
      catalogColumns(c);
      c.string('reportType', { length: 32 }).notNull();
      c.string('columnLayout', { length: 16 }).notNull().defaultTo('period');
      c.string('compareDefault', { length: 24 }).nullable();
      c.string('negativeStyle', { length: 16 }).notNull().defaultTo('minus');
      c.hasMany('rows', 'financialReportRows', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_financial_report_templates' });
      c.index(['createdAt', 'id'], {
        name: 'ix_financial_report_templates_created',
      });
      c.unique(['code'], { name: 'uq_financial_report_templates_code' });
      c.unique(['name'], { name: 'uq_financial_report_templates_name' });
      c.index(['reportType'], { name: 'ix_financial_report_templates_type' });
    });
    await builder.createCollection('accountingReportRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('report', { length: 64 }).notNull();
      c.string('template', { length: 64 }).nullable();
      c.json('parameters').notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('queued');
      c.integer('progress').notNull().defaultTo(0);
      c.text('resultFile').nullable();
      c.string('resultHash', { length: 64 }).nullable();
      c.integer('rowCount').nullable();
      c.boolean('locked').notNull().defaultTo(false);
      c.json('manual').nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('startedAt').nullable();
      c.datetimeTz('finishedAt').nullable();
      c.text('error').nullable();
      c.primary('id', { name: 'pk_accounting_report_runs' });
      c.index(['report', 'createdAt', 'id'], {
        name: 'ix_accounting_report_runs_report',
      });
      c.index(['createdById', 'createdAt', 'id'], {
        name: 'ix_accounting_report_runs_user',
      });
      c.index(['status', 'createdAt'], {
        name: 'ix_accounting_report_runs_status',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('accountingReportRuns');
    await builder.dropCollection('financialReportTemplates');
    await builder.dropCollection('financialReportRows');
    await builder.alterCollection('accounts', (c) => {
      c.dropFields('accountCategory');
    });
    await builder.dropCollection('accountCategories');
  },
});

export default migration;
