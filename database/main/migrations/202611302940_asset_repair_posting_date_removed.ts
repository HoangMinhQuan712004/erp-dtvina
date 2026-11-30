import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * An asset repair has no posting date of its own (the owner's order of 2026-11-30, F105 of the audit): `asset_repair.json` has none,
 * and `asset_repair.py:337` dates the entries `completion_date`. The column `postingDate` was a copy of the day the completion date
 * falls on, kept so the ledger had a date field; the ledger now reads `completionDate` itself. Test data, so the column goes with its
 * index and nothing is kept. Self-contained. `down` makes the column and its index again (date, null) and fills it from the
 * completion date.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302940_asset_repair_posting_date_removed',
  async up({ builder }) {
    await builder.alterCollection('assetRepairs', (c) => {
      c.dropFields('postingDate');
    });
  },
  async down({ builder, query }) {
    await builder.alterCollection('assetRepairs', (c) => {
      c.date('postingDate').nullable();
      // The two indexes made after it come back after it, so the schema is the one the first migration made, in its order.
      c.dropIndex('ix_asset_repairs_cost_center');
      c.dropIndex('ix_asset_repairs_project');
    });
    await builder.alterCollection('assetRepairs', (c) => {
      c.index(['postingDate'], { name: 'ix_asset_repairs_posting_date' });
      c.index(['costCenter'], { name: 'ix_asset_repairs_cost_center' });
      c.index(['project'], { name: 'ix_asset_repairs_project' });
    });
    const rows = await query
      .selectFrom('assetRepairs')
      .select(['id', 'completionDate'])
      .execute<{ id: string; completionDate: Date | string | null }>();
    for (const row of rows) {
      if (!row.completionDate) continue;
      const at = new Date(row.completionDate);
      const pad = (n: number) => String(n).padStart(2, '0');
      await query
        .updateTable('assetRepairs')
        .set({
          postingDate: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`,
        })
        .where('id', '=', row.id)
        .execute();
    }
  },
});

export default migration;
