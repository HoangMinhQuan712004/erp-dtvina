import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The indexes the document list asks of every filterable or catalog column (`tests/server/documents-indexes.test.ts`),
 * which `202612161700_stock_batches` and `202612161800_stock_period_closing` missed, and the relation the list sorts a
 * batch's item by. Every index is `IF NOT EXISTS`, so a database that already has one is not an error.
 */
const LEADING = [
  ['ix_items_has_batch_no', 'items', 'has_batch_no'],
  ['ix_batches_name', 'batches', 'name'],
  ['ix_stock_entry_items_batch_no', 'stock_entry_items', 'batch_no'],
  ['ix_stock_reconciliation_items_batch_no', 'stock_reconciliation_items', 'batch_no'],
  ['ix_stock_period_closings_period_kind', 'stock_period_closings', 'period_kind'],
  ['ix_stock_period_closings_end_date', 'stock_period_closings', 'end_date'],
  ['ix_stock_period_closings_posting_date', 'stock_period_closings', 'posting_date'],
  ['ix_stock_period_closing_items_warehouse', 'stock_period_closing_items', 'warehouse'],
  ['ix_stock_period_closing_items_stock_account', 'stock_period_closing_items', 'stock_account'],
  ['ix_stock_period_closing_splits_stock_account', 'stock_period_closing_splits', 'stock_account'],
  ['ix_stock_period_closing_splits_use_account', 'stock_period_closing_splits', 'use_account'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612162200_stock_list_indexes',
  async up({ builder, connection }) {
    await builder.alterCollection('batches', (c) => {
      c.belongsTo('itemCodeRecord', 'items', {
        foreignKey: 'itemCode',
        targetKey: 'id',
        constraints: false,
      });
    });
    const knex = await connection.client<Knex>();
    for (const [name, table, columns] of LEADING)
      await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${columns})`);
    if (connection.dialect === 'postgres') {
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      // "Contains" compiles to `lower(column)`.
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ix_batches_name_trgm ON batches USING gin (lower(name) ${ops})`,
      );
    }
  },
  async down({ builder, connection }) {
    await builder.alterCollection('batches', (c) => {
      c.dropFields('itemCodeRecord');
    });
    const knex = await connection.client<Knex>();
    // The index the relation made for its foreign key.
    await knex.raw('DROP INDEX IF EXISTS idx_batches_item_code');
    await knex.raw('DROP INDEX IF EXISTS ix_batches_name_trgm');
    for (const [name] of [...LEADING].reverse()) await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
