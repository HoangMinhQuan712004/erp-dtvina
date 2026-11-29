import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Step B18 of the accounting completion plan (docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md, sections 1 and 2): budgets.
 *
 * - `budgets` (budget.json, a document that is approved and cancelled) with `budgetDistributions` (budget_distribution.json, the periods
 *   its amount is cut into). One account for each budget, spread over one or more fiscal years; `budgetAgainst` is `costCenter`,
 *   `project` or `dimension1` to `dimension5` (a dimension in use), and the value sits in the column of the same name. `company`,
 *   `amended_from` and `naming_series` are not made (one company, a wrong budget is revised, the numbering patterns).
 *   The nine columns of the material request and the purchase order (and the three of the cumulative check, whose sum then holds the
 *   actual expense only) are kept as ERPNext has them: those two documents come with the Kho stage.
 * - `postingWarnings`: what a posting said and let through (a budget set to `Warn`), kept with the voucher so a screen can show it
 *   after the step has ended. Nothing in it is a ledger fact: it goes when the voucher is posted again or cancelled.
 * - `companies.exceptionBudgetApproverRole` (company.json `exception_budget_approver_role`).
 * - Indexes on `gl_entries` for the check and the report: the actual expense of an account at one cost centre, project or dimension
 *   over a range of days (`gle_budget_*`, live rows with that value only, so a line without one costs nothing to write).
 *
 * Nothing has a foreign key (the framework's convention). Self-contained: every column is written out, never imported from the
 * declarations. `down` drops what `up` made and nothing else.
 */

const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, { precision: 21, scale: 9 }).nullable();
};

/** The columns every document table has (the framework's), as the foreign currency migration writes them. */
const documentColumns = (c: CollectionDefinitionBuilder): void => {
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
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
};

/** The nine action columns of the budget (the three groups of the actual expense, the purchase order and the material request). */
const ACTIONS: readonly (readonly [column: string, fallback: string | null])[] = [
  ['actionIfAnnualBudgetExceededOnMr', 'stop'],
  ['actionIfAccumulatedMonthlyBudgetExceededOnMr', 'warn'],
  ['actionIfAnnualBudgetExceededOnPo', 'stop'],
  ['actionIfAccumulatedMonthlyBudgetExceededOnPo', 'warn'],
  ['actionIfAnnualBudgetExceeded', 'stop'],
  ['actionIfAccumulatedMonthlyBudgetExceeded', 'warn'],
  ['actionIfAnnualExceededOnCumulativeExpense', null],
  ['actionIfAccumulatedMonthlyExceededOnCumulativeExpense', null],
];

const DIMENSIONS = ['dimension1', 'dimension2', 'dimension3', 'dimension4', 'dimension5'];
/** The ledger columns an actual expense is read by, with the index each gets. */
const LEDGER_COLUMNS: readonly (readonly [index: string, column: string])[] = [
  ['gle_budget_cost_center', 'cost_center'],
  ['gle_budget_project', 'project'],
  ...DIMENSIONS.map((name) => [`gle_budget_${name}`, name] as const),
];

const migration: MigrationDefinition = defineMigration({
  name: '202611300400_accounting_budget',
  async up({ builder, connection }) {
    await builder.createCollection('budgetDistributions', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.date('startDate').notNull();
      c.date('endDate').notNull();
      c.decimal('amount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.decimal('percent', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.primary('id', { name: 'pk_budget_distributions' });
      c.index(['documentId'], { name: 'ix_budget_distributions_document' });
      // The accumulated budget of a voucher's day: the periods of one budget that began on or before it.
      c.index(['documentId', 'startDate'], { name: 'ix_budget_distributions_start' });
    });
    await builder.createCollection('budgets', (c) => {
      documentColumns(c);
      c.string('budgetAgainst', { length: 16 }).notNull().defaultTo('costCenter');
      c.string('costCenter', { length: 64 }).nullable();
      c.string('project', { length: 64 }).nullable();
      for (const name of DIMENSIONS) c.string(name, { length: 140 }).nullable();
      c.string('account', { length: 64 }).notNull();
      c.decimal('budgetAmount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.string('revisionOf', { length: 64 }).nullable();
      c.boolean('distributeEqually').notNull().defaultTo(true);
      c.string('fromFiscalYear', { length: 64 }).notNull();
      c.string('toFiscalYear', { length: 64 }).notNull();
      c.date('budgetStartDate').nullable();
      c.date('budgetEndDate').nullable();
      c.string('distributionFrequency', { length: 16 }).notNull().defaultTo('monthly');
      money(c, 'budgetDistributionTotal');
      c.boolean('applicableOnMaterialRequest').notNull().defaultTo(false);
      c.boolean('applicableOnPurchaseOrder').notNull().defaultTo(false);
      c.boolean('applicableOnBookingActualExpenses').notNull().defaultTo(false);
      c.boolean('applicableOnCumulativeExpense').notNull().defaultTo(false);
      for (const [column, fallback] of ACTIONS) {
        const definition = c.string(column, { length: 8 }).nullable();
        if (fallback) definition.defaultTo(fallback);
      }
      c.hasMany('distribution', 'budgetDistributions', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      for (const [field, target] of [
        ['account', 'accounts'],
        ['costCenter', 'costCenters'],
        ['project', 'projects'],
        ['fromFiscalYear', 'fiscalYears'],
        ['toFiscalYear', 'fiscalYears'],
      ] as const)
        c.belongsTo(`${field}Record`, target, {
          foreignKey: field,
          targetKey: 'id',
          constraints: false,
        });
      c.primary('id', { name: 'pk_budgets' });
      documentIndexes(c, 'budgets');
      c.index(['budgetAgainst'], { name: 'ix_budgets_budget_against' });
      c.index(['account'], { name: 'ix_budgets_account' });
      c.index(['costCenter'], { name: 'ix_budgets_cost_center' });
      c.index(['project'], { name: 'ix_budgets_project' });
      c.index(['fromFiscalYear'], { name: 'ix_budgets_from_fiscal_year' });
      c.index(['toFiscalYear'], { name: 'ix_budgets_to_fiscal_year' });
      c.index(['budgetAmount'], { name: 'ix_budgets_budget_amount' });
      // The check: the approved budgets of the accounts a voucher touches that cover its day.
      c.index(['account', 'status', 'budgetStartDate'], { name: 'ix_budgets_check' });
    });
    await builder.createCollection('postingWarnings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('voucherType', { length: 64 }).notNull();
      c.string('voucherId', { length: 64 }).notNull();
      c.string('kind', { length: 32 }).notNull();
      c.text('message').notNull();
      c.text('data').nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_posting_warnings' });
      c.index(['voucherType', 'voucherId'], { name: 'ix_posting_warnings_voucher' });
    });
    await builder.alterCollection('companies', (c) => {
      c.string('exceptionBudgetApproverRole', { length: 64 }).nullable();
    });

    const knex = await connection.client<Knex>();
    // PostgreSQL carries `debit` and `credit` in the index (an index-only scan sums them without reading the table: the sum is over
    // every line of one account and one value over a fiscal year, 50.000 on a busy one); SQLite has no `INCLUDE`.
    const carried = connection.dialect === 'postgres' ? ' INCLUDE (debit, credit)' : '';
    for (const [name, column] of LEDGER_COLUMNS)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${name} ON gl_entries (account, ${column}, posting_date)${carried} WHERE is_cancelled = false AND ${column} IS NOT NULL`,
      );
    if (connection.dialect !== 'postgres') return;
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    await knex.raw(
      `CREATE INDEX ix_budgets_search_text_trgm ON ?? USING gin (?? ${ops})`,
      ['budgets', 'search_text'],
    );
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    for (const [name] of [...LEDGER_COLUMNS].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    await builder.alterCollection('companies', (c) => {
      c.dropFields('exceptionBudgetApproverRole');
    });
    for (const table of ['postingWarnings', 'budgets', 'budgetDistributions'])
      await builder.dropCollection(table);
  },
});

export default migration;
