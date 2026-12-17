import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'uom-conversions-yen-lang-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];
const now = new Date();

const unit = (id: string, name: string) => ({
  id,
  name,
  code: name,
  search_text: name,
  active: true,
  whole_number: false,
  created_at: now,
  updated_at: now,
});

// MH0a: yến and lạng reach a company that already has its units; a pair a person set keeps their value, also after `down`.
describeMigration('202612170400_uom_conversions_yen_lang', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    await knex('uoms').insert([
      unit('default-uom-kg', 'kg'),
      unit('default-uom-g', 'g'),
      unit('default-uom-yen', 'yến'),
      unit('default-uom-lang', 'lạng'),
    ]);
    await knex('uom_conversions').insert({
      id: 'mine',
      from_uom: 'default-uom-kg',
      to_uom: 'default-uom-yen',
      factor: 0.1,
      created_at: now,
      updated_at: now,
    });
  },
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const rows = (await knex('uom_conversions')
      .select('id', 'factor')
      .orderBy('id')) as { id: string; factor: unknown }[];
    expect(rows.map((row) => [row.id, Number(row.factor)])).toEqual([
      ['default-uomconv-kg-lang', 10],
      ['default-uomconv-lang-g', 100],
      ['default-uomconv-yen-g', 10000],
      ['default-uomconv-yen-lang', 100],
      ['mine', 0.1],
    ]);
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const rows = (await knex('uom_conversions').select('id')) as {
      id: string;
    }[];
    expect(rows.map((row) => row.id)).toEqual(['mine']);
  },
});
