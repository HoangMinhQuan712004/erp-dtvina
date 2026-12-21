import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Sản xuất: the indexes of the filterable columns that the documents-indexes check found missing
 * (`tests/server/documents-indexes.test.ts`): the return and additional-transfer flags of a material transfer, the expense
 * account of a finished-goods cost line, the last worker and the work status of a job card, the period end of a production
 * costing and the item and unit of its lines. On PostgreSQL the text columns the check treats as searched with "contains"
 * (`work_order_id` of the four papers, `last_worker_id` of a job card) also get a trigram index on `lower(column)`. Self-contained; `down` drops what `up` made and nothing else.
 */
const INDEXES = [
  ['manufactureTransfers', 'ix_manufacture_transfers_is_return', 'isReturn'],
  ['manufactureTransfers', 'ix_manufacture_transfers_is_additional_transfer', 'isAdditionalTransfer'],
  ['manufactureEntryCosts', 'ix_manufacture_entry_costs_expense_account_id', 'expenseAccountId'],
  ['jobCards', 'ix_job_cards_last_worker_id', 'lastWorkerId'],
  ['jobCards', 'ix_job_cards_work_status', 'workStatus'],
  ['productionCostings', 'ix_production_costings_period_to', 'periodTo'],
  ['productionCostingLines', 'ix_production_costing_lines_item_id', 'itemId'],
  ['productionCostingLines', 'ix_production_costing_lines_uom_id', 'uomId'],
] as const;

const TRIGRAM = [
  ['manufacture_transfers', 'work_order_id'],
  ['manufacture_consumptions', 'work_order_id'],
  ['manufacture_entries', 'work_order_id'],
  ['job_cards', 'work_order_id'],
  ['job_cards', 'last_worker_id'],
] as const;
const trigramName = (table: string, column: string): string => `ix_${table}_${column}_trgm`;

const migration: MigrationDefinition = defineMigration({
  name: '202612270610_manufacturing_index_gaps',
  async up({ builder, connection }) {
    for (const [collection, name, column] of INDEXES)
      await builder.alterCollection(collection, (c) => {
        c.index([column], { name });
      });
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${trigramName(table, column)} ON ${table} USING gin (lower(${column}) ${ops})`,
      );
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const [table, column] of [...TRIGRAM].reverse())
        await knex.raw(`DROP INDEX IF EXISTS ${trigramName(table, column)}`);
    }
    for (const [collection, name] of [...INDEXES].reverse())
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(name);
      });
  },
});

export default migration;
