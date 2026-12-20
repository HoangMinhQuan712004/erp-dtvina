import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Sản xuất: the trigram indexes the search boxes need on PostgreSQL (`.agents/rules/documents.md`, the check of
 * `tests/server/documents-indexes.test.ts`). The three catalogs (workstations, operations, routings) get `lower(name)` and
 * `search_text`; the six document shells of dot 0 (work orders, job cards, the three stock papers, production costings) get
 * `search_text`. `search_text` is stored in lower case already. SQLite has no such index, so there it changes nothing.
 * Self-contained; `down` drops what `up` made and nothing else.
 */
const CATALOGS = ['workstations', 'operations', 'routings'] as const;
const DOCUMENTS = [
  'work_orders',
  'job_cards',
  'manufacture_transfers',
  'manufacture_entries',
  'manufacture_consumptions',
  'production_costings',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612250340_manufacturing_trigram_indexes',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const table of CATALOGS)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ix_${table}_name_trgm ON ${table} USING gin (lower(name) ${ops})`,
      );
    for (const table of [...CATALOGS, ...DOCUMENTS])
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ix_${table}_search_text ON ${table} USING gin (search_text ${ops})`,
      );
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    for (const table of [...CATALOGS, ...DOCUMENTS])
      await knex.raw(`DROP INDEX IF EXISTS ix_${table}_search_text`);
    for (const table of CATALOGS)
      await knex.raw(`DROP INDEX IF EXISTS ix_${table}_name_trgm`);
  },
});

export default migration;
