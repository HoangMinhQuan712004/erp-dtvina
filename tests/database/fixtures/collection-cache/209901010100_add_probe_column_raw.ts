import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

// Test fixture (tests/database/collection-cache-patch.test.ts): a column added by raw DDL, which no registry hears of
// until the migrator invalidates the connection's Collections after the run.
const migration: MigrationDefinition = defineMigration({
  name: '209901010100_add_probe_column_raw',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    // The snake-case name the connection's naming gives `cacheProbe`; checked, never guessed silently.
    if (!(await knex.schema.hasTable('cache_probe')))
      throw new Error('cacheProbe is not the table cache_probe');
    await knex.schema.alterTable('cache_probe', (table) => {
      table.string('raw_note', 50).nullable();
    });
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    await knex.schema.alterTable('cache_probe', (table) => {
      table.dropColumn('raw_note');
    });
  },
});

export default migration;
