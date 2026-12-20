import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The places of buying (`202612220100_buying_lists`) are a catalog, so on PostgreSQL its search box needs the trigram
 * indexes every catalog has: `lower(name)` and `search_text`. SQLite has no such index, so there it changes nothing.
 * Self-contained; `down` drops what `up` made and nothing else.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612250600_buying_places_trigram',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    await knex.raw(`CREATE INDEX IF NOT EXISTS ix_buying_places_name_trgm ON buying_places USING gin (lower(name) ${ops})`);
    // `search_text` is stored in lower case already.
    await knex.raw(`CREATE INDEX IF NOT EXISTS ix_buying_places_search_text ON buying_places USING gin (search_text ${ops})`);
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS ix_buying_places_search_text');
    await knex.raw('DROP INDEX IF EXISTS ix_buying_places_name_trgm');
  },
});

export default migration;
