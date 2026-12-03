import type { Knex } from 'knex';
import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Six filterable text columns had no trigram index on PostgreSQL, so "contains" on them read the whole table: the maintenance
 * team (`name`, and `maintenance_role` of its members), the asset maintenance (`name`, `asset`), its log (`task`) and the
 * search column of the process subscription. `tests/server/documents-indexes.test.ts` finds them, and only on PostgreSQL (the
 * index is PostgreSQL-only). Plain columns get `lower(column)` as `202612010500_asset_maintenance` does; the search column is
 * indexed as it is. Nothing happens on SQLite. Self-contained.
 */
const TRIGRAM: readonly (readonly [table: string, column: string])[] = [
  ['maintenance_teams', 'name'],
  ['maintenance_team_members', 'maintenance_role'],
  ['asset_maintenances', 'name'],
  ['asset_maintenances', 'asset'],
  ['asset_maintenance_logs', 'task'],
  ['process_subscriptions', 'search_text'],
];
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

const migration: MigrationDefinition = defineMigration({
  name: '202612030500_trigram_index_gaps',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      const expression = column === 'search_text' ? '??' : 'lower(??)';
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ?? ON ?? USING gin (${expression} ${ops})`,
        [trigramName(table, column), table, column],
      );
    }
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    for (const [table, column] of [...TRIGRAM].reverse())
      await knex.raw('DROP INDEX IF EXISTS ??', [trigramName(table, column)]);
  },
});
export default migration;
