import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-statement-basis-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

/**
 * docs/design/accounting-fields/bctc-bo-sung.md 1: every fiscal year that exists when the column is added is on the going-concern
 * basis (no statement changes); `down` takes the column away and keeps the rows.
 */
describeMigration('202612101000_fiscal_year_statement_basis', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    await knex('fiscal_years').insert({
      id: 'basis-year',
      name: 'basis-2031',
      year_start_date: '2031-01-01',
      year_end_date: '2031-12-31',
      created_at: new Date(),
      updated_at: new Date(),
    });
  },
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const year = (await knex('fiscal_years')
      .where('id', 'basis-year')
      .first()) as { statement_basis: string };
    expect(year.statement_basis).toBe('goingConcern');
    // A new year without the field is a going-concern one too (the column's default).
    await knex('fiscal_years').insert({
      id: 'basis-year-2',
      name: 'basis-2032',
      year_start_date: '2032-01-01',
      year_end_date: '2032-12-31',
      created_at: new Date(),
      updated_at: new Date(),
    });
    const second = (await knex('fiscal_years')
      .where('id', 'basis-year-2')
      .first()) as { statement_basis: string };
    expect(second.statement_basis).toBe('goingConcern');
    await knex('fiscal_years').where('id', 'basis-year-2').delete();
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect(await knex.schema.hasColumn('fiscal_years', 'statement_basis')).toBe(
      false,
    );
    expect(
      (await knex('fiscal_years').where('id', 'basis-year').first()) as unknown,
    ).toBeTruthy();
  },
});
