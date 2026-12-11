import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-related-party-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

/** The "Bên liên quan" flag of customers and suppliers (Thuyết minh B09): a column that is false until someone marks it; `down` removes it. */
describeMigration('202612101200_related_party', {
  sources,
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    for (const table of ['customers', 'suppliers'])
      expect(await knex.schema.hasColumn(table, 'related_party')).toBe(true);
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    for (const table of ['customers', 'suppliers'])
      expect(await knex.schema.hasColumn(table, 'related_party')).toBe(false);
  },
});
