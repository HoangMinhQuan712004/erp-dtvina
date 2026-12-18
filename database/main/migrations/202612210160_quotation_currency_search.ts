import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The currency of a supplier quotation is filtered by "contains": on PostgreSQL that needs a trigram index
 * (documents.md, "Filters and line tables"). No stored row is changed; nothing to do elsewhere.
 */
const INDEX = 'ix_supplier_quotations_currency_trgm';

const migration: MigrationDefinition = defineMigration({
  name: '202612210160_quotation_currency_search',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    // "Contains" compiles to `lower(column)`.
    await knex.raw(
      `CREATE INDEX IF NOT EXISTS ${INDEX} ON ?? USING gin (lower(??) ${ops})`,
      ['supplier_quotations', 'currency'],
    );
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw(`DROP INDEX IF EXISTS ${INDEX}`);
  },
});
export default migration;
