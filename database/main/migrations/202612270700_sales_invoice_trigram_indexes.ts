import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Hoá đơn bán: the order and the delivery note an invoice was made from are filterable text columns the list searches with
 * "contains", so on PostgreSQL each needs a trigram GIN index on `lower(column)` (what the repository compiles;
 * `tests/server/documents-indexes.test.ts` found both missing). SQLite has no trigram index: nothing to do there.
 * Self-contained; `down` drops what `up` made and nothing else.
 */
const TABLE = 'sales_invoices';
const COLUMNS = ['sales_order', 'delivery_note'] as const;
const indexName = (column: string): string => `ix_${TABLE}_${column}_trgm`;

const migration: MigrationDefinition = defineMigration({
  name: '202612270700_sales_invoice_trigram_indexes',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const column of COLUMNS)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${indexName(column)} ON ${TABLE} USING gin (lower(${column}) ${ops})`,
      );
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    for (const column of [...COLUMNS].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${indexName(column)}`);
  },
});

export default migration;
