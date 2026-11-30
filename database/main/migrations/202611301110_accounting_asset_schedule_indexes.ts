import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B20-2: the five dimension columns of the card, and the index the document list asks of the one filterable link column that `202611301100_accounting_asset_schedule` missed
 * (`tests/server/documents-indexes.test.ts`): the shift of a row of a shift allocation. That migration is already applied on the
 * development database, so the index is made here. `IF NOT EXISTS`, so a database that has it is not an error.
 */
/** Columns of `assets`: ERPNext adds a custom field for each accounting dimension to Asset; a depreciation entry carries them. */
const DIMENSIONS = [
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;

const INDEXES = [
  ['ix_asset_shift_allocation_rows_shift', 'asset_shift_allocation_rows', 'shift'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611301110_accounting_asset_schedule_indexes',
  async up({ builder, connection }) {
    await builder.alterCollection('assets', (c) => {
      for (const name of DIMENSIONS) c.string(name, { length: 140 }).nullable();
    });
    const knex = await connection.client<Knex>();
    for (const [name, table, columns] of INDEXES)
      await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${columns})`);
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    for (const [name] of [...INDEXES].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    await builder.alterCollection('assets', (c) => {
      c.dropFields(...DIMENSIONS);
    });
  },
});

export default migration;
