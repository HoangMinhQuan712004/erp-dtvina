import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * PostgreSQL trigram indexes of `accountingPeriods` (B10 made the table; `tests/server/documents-indexes.test.ts` has been red on
 * PostgreSQL since: a catalog filters by name with "contains" and searches by `search_text`, and each needs a trigram GIN index).
 * The earlier migrations have run and stay as they are. Nothing to do on other dialects. Self-contained; `down` drops what `up`
 * made.
 */
const TABLE = 'accounting_periods';

const migration: MigrationDefinition = defineMigration({
  name: '202611300020_accounting_period_trigram',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    await knex.raw(
      `CREATE INDEX IF NOT EXISTS ix_${TABLE}_name_trgm ON ?? USING gin (lower(??) ${ops})`,
      [TABLE, 'name'],
    );
    await knex.raw(
      `CREATE INDEX IF NOT EXISTS ix_${TABLE}_search_text ON ?? USING gin (search_text ${ops})`,
      [TABLE],
    );
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw(`DROP INDEX IF EXISTS ix_${TABLE}_search_text`);
    await knex.raw(`DROP INDEX IF EXISTS ix_${TABLE}_name_trgm`);
  },
});

export default migration;
