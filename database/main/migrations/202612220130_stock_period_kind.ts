import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Loại công ty, đợt 3: the period the average price is worked out over (month, quarter or year) is a column of the company, chosen
 * once and locked with the first close (owner decision 18/12/2026; docs/design/loai-cong-ty-plan.md 3.4). `stockValuationPeriods.periodKind`
 * says what each stored period is (`YYYY-MM`, `YYYY-Qn`, `YYYY`; all fit the `period` column of 7). Defaulted columns only: every company
 * that exists keeps the month and no row is rewritten.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612220130_stock_period_kind',
  async up({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.string('valuationPeriodKind', { length: 8 }).notNull().defaultTo('month');
    });
    await builder.alterCollection('stockValuationPeriods', (c) => {
      c.string('periodKind', { length: 8 }).notNull().defaultTo('month');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('stockValuationPeriods', (c) => {
      c.dropFields('periodKind');
    });
    await builder.alterCollection('companies', (c) => {
      c.dropFields('valuationPeriodKind');
    });
  },
});

export default migration;
