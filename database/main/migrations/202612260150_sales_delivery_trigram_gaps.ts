import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * PostgreSQL trigram indexes the delivery note still lacked (`tests/server/documents-indexes.test.ts`, which lists a text column that
 * can be filtered with "contains" and has no trigram GIN on `lower(column)`): the currency of the note and the batch number of a line.
 * Nothing to do on other dialects. Self-contained; `down` drops what `up` made.
 */
const INDEXES = [
  ['ix_delivery_notes_currency_trgm', 'delivery_notes', 'currency'],
  ['ix_delivery_note_items_batch_no_trgm', 'delivery_note_items', 'batch_no'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612260150_sales_delivery_trigram_gaps',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [name, table, column] of INDEXES)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${name} ON ${table} USING gin (lower(${column}) ${ops})`,
      );
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    for (const [name] of [...INDEXES].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
