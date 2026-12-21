import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The indexes the document list asks of the columns K57d added (`tests/server/documents-indexes.test.ts`): the asset group and place of
 * a receipt line, the receipt a card came from (leading and trigram, the field filters with "contains"), and the unit, cost centre and
 * expense account of the stock lines of a capitalization and a repair. Every index is `IF NOT EXISTS`.
 */
const LEADING = [
  ['ix_purchase_receipt_items_asset_category', 'purchase_receipt_items', 'asset_category'],
  ['ix_purchase_receipt_items_asset_location', 'purchase_receipt_items', 'asset_location'],
  ['ix_asset_capitalization_stock_items_stock_uom', 'asset_capitalization_stock_items', 'stock_uom'],
  ['ix_asset_capitalization_stock_items_cost_center', 'asset_capitalization_stock_items', 'cost_center'],
  ['ix_asset_repair_stock_items_expense_account', 'asset_repair_stock_items', 'expense_account'],
  ['ix_asset_repair_stock_items_cost_center', 'asset_repair_stock_items', 'cost_center'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612270500_asset_stock_indexes',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    for (const [name, table, column] of LEADING)
      await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${column})`);
    if (connection.dialect === 'postgres') {
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ix_assets_purchase_receipt_trgm ON assets USING gin (lower(purchase_receipt) ${ops})`,
      );
    }
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS ix_assets_purchase_receipt_trgm');
    for (const [name] of [...LEADING].reverse()) await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
