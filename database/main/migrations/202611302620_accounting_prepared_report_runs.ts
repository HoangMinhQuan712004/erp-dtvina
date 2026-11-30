import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `accountingReportRuns` becomes ERPNext's Prepared Report list (`frappe/core/doctype/prepared_report`: a report name, its filters, a
 * status, the error, who queued it and when, the stored result), the owner's order of 2026-11-30 ("cứ xoá đi, data test không ấy
 * mà"). What ERPNext does not have goes: the three columns of locking and checking a filed result.
 *
 * - `resultHash` (the SHA-256 of the stored result, checked on every read);
 * - `locked` (a run that was "chốt" was never deleted or purged);
 * - `manual` (the hand entries of a filed VAT return).
 *
 * The rows stay, and so does everything else: the report, template, parameters, status, progress, result file, row count, who and
 * when, the error. Self-contained: the columns are written out. `down` makes the three columns again as they were (`locked` false on
 * every row, the other two empty): the values dropped here are not kept.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302620_accounting_prepared_report_runs',
  async up({ builder }) {
    await builder.alterCollection('accountingReportRuns', (c) => {
      c.dropFields('resultHash', 'locked', 'manual');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountingReportRuns', (c) => {
      c.string('resultHash', { length: 64 }).nullable();
      c.boolean('locked').notNull().defaultTo(false);
      c.json('manual').nullable();
    });
  },
});

export default migration;
