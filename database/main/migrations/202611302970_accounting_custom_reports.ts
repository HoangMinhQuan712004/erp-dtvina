import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * ERPNext's "Save" of a report (`query_report.js` around line 2344, `query_report.py:save_report`) makes a Custom Report: a Report record
 * named by the person, pointing at the report it was saved from (`reference_report`) and keeping its filters (`json`). It belongs to the
 * site, not to the person who saved it; saving under a name that exists updates it. The other reports of the same base are listed in
 * "Related Reports". `accountingCustomReports` is that record: `reportKey` is the report it was saved from (`accounting.reports.<screen>`),
 * `name` the unique report name, `filters` the query of the screen (what the URL carries after the page and the sort are left out).
 *
 * The per-person "Bộ lọc đã lưu" that erp2 kept in `userTableSettings` under the table ids `accounting.reports.*.views` goes: Frappe keeps
 * no filters per person for a script report (`user_settings` is for list and report views only). The `views` key of those rows is deleted;
 * the other column settings of the table stay. Self-contained: every column is written out. `down` drops the table; the views dropped here
 * are not kept (the owner's order of 2026-11-30, "data test không ấy mà").
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302970_accounting_custom_reports',
  async up({ builder, query }) {
    await builder.createCollection('accountingCustomReports', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('reportKey', { length: 128 }).notNull();
      c.string('name', { length: 140 }).notNull();
      c.text('filters').notNull();
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_accounting_custom_reports' });
      c.unique(['name'], { name: 'uq_accounting_custom_reports_name' });
      c.index(['reportKey'], { name: 'ix_accounting_custom_reports_key' });
    });
    // The per-person saved filters of the report screens: only the `views` key of their settings goes.
    const rows = await query
      .selectFrom('userTableSettings')
      .select(['userId', 'tableId', 'config'])
      .where('tableId', 'like', 'accounting.reports.%.views')
      .execute<{ userId: string; tableId: string; config: unknown }>();
    for (const row of rows) {
      const config = (
        typeof row.config === 'string' ? JSON.parse(row.config) : row.config
      ) as Record<string, unknown> | null;
      const { views: _views, ...rest } = config ?? {};
      void _views;
      const kept = Object.keys(rest).length === 0;
      if (kept)
        await query
          .deleteFrom('userTableSettings')
          .where('userId', '=', row.userId)
          .where('tableId', '=', row.tableId)
          .execute();
      else
        await query
          .updateTable('userTableSettings')
          .set({ config: rest })
          .where('userId', '=', row.userId)
          .where('tableId', '=', row.tableId)
          .execute();
    }
  },
  async down({ builder }) {
    await builder.dropCollection('accountingCustomReports');
  },
});

export default migration;
