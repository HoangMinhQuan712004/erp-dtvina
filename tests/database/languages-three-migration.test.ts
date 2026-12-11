import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'languages-three-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

type Row = Record<string, unknown>;

const language = (code: string, active: boolean) => ({
  id: `language-${code}`,
  code,
  name: code,
  active,
  languageName: code,
  createdAt: new Date(),
  updatedAt: new Date(),
});

/** A row with only what the table demands, plus `values`. */
async function insert(knex: Knex, table: string, values: Row): Promise<void> {
  const columns = await knex(table).columnInfo();
  const row: Row = {};
  for (const [name, info] of Object.entries(columns)) {
    if (info.nullable || info.defaultValue !== null) continue;
    row[name] = /int|decimal|numeric|real|float/iu.test(info.type)
      ? 0
      : /date|time/iu.test(info.type)
        ? '2026-01-01T00:00:00.000Z'
        : /bool/iu.test(info.type)
          ? false
          : `${name}-${String(values.id)}`;
  }
  await knex(table).insert({ ...row, ...values });
}

const actives = async (knex: Knex) =>
  Object.fromEntries(
    (await knex('languages').select('id', 'active')).map((row: Row) => [
      String(row.id).replace('language-', ''),
      Boolean(row.active),
    ]),
  );

// The language box offers Tiếng Việt, Tiếng Anh, Tiếng Trung (docs/design/cai-dat-gon.md): the others are turned off,
// except one a record still uses.
describeMigration('202612121100_languages_three', {
  sources,
  before: async ({ connection }) => {
    for (const row of [
      language('vi', true),
      language('en', true),
      language('zh', false),
      language('de', true),
      language('fr', true),
      language('ja', false),
    ])
      await connection.query.insertInto('languages').values(row).execute();
    const knex = await connection.client<Knex>();
    await insert(knex, 'customers', {
      id: 'cust-de',
      language: 'language-de',
    });
  },
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect(await actives(knex)).toMatchObject({
      vi: true,
      en: true,
      zh: true,
      // A customer still speaks German.
      de: true,
      fr: false,
      ja: false,
    });
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    // What the first load of the catalog turned on is on again; the rest stays as it was.
    expect(await actives(knex)).toMatchObject({
      vi: true,
      en: true,
      de: true,
      fr: true,
      ja: false,
    });
  },
});
