import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The prepared-report switch of a report (`frappe/core/doctype/report/report.json`: `prepared_report` and
 * `disable_prepared_report_automation`). Frappe turns `prepared_report` on for a script report once one run takes longer than 15
 * seconds (`report.py:execute_script_report` and `enable_prepared_report`), and a prepared report is no longer run when it is opened:
 * the person sets the filters and generates one (`query_report.py:330`). `accountingPreparedReports` holds that switch for each
 * financial report: `id` is the report (`balanceSheet`, `profitAndLoss`, `cashFlow`, `grossNet`, or `financialStatement:<template>`),
 * `prepared` the switch, `disableAutomation` the opt-out (read, never written by the app: it is the column a System Manager ticks).
 *
 * Self-contained: every column is written out. `down` drops the table (the switches are not kept).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302960_accounting_prepared_report_flags',
  async up({ builder }) {
    await builder.createCollection('accountingPreparedReports', (c) => {
      c.string('id', { length: 255 }).notNull();
      c.boolean('prepared').notNull().defaultTo(false);
      c.boolean('disableAutomation').notNull().defaultTo(false);
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_accounting_prepared_reports' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('accountingPreparedReports');
  },
});

export default migration;
