import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'setup-guide-hidden-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const hidden = async (knex: Knex) =>
  Boolean(
    (
      (await knex('system_settings').where('id', 'main').first()) as {
        setup_guide_hidden: unknown;
      }
    ).setup_guide_hidden,
  );

/** An empty set of books starts with the "Bắt đầu sử dụng" list shown; `down` takes the column away. */
describeMigration('202612111000_setup_guide_hidden', {
  sources,
  up: async ({ connection }) => {
    expect(await hidden(await connection.client<Knex>())).toBe(false);
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect(
      await knex.schema.hasColumn('system_settings', 'setup_guide_hidden'),
    ).toBe(false);
    expect(
      (await knex('system_settings').where('id', 'main').first()) as unknown,
    ).toBeTruthy();
  },
});

/** An application with entries in its books was in use before the list existed: it starts hidden. */
describeMigration('202612111000_setup_guide_hidden', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const columns = await knex('gl_entries').columnInfo();
    const row: Record<string, unknown> = {};
    for (const [name, info] of Object.entries(columns)) {
      if (info.nullable || info.defaultValue !== null) continue;
      row[name] = /int|decimal|numeric|real|float/iu.test(info.type)
        ? 0
        : /date|time/iu.test(info.type)
          ? '2026-01-01'
          : /bool/iu.test(info.type)
            ? false
            : 'x';
    }
    row.id = 'entry-1';
    await knex('gl_entries').insert(row);
  },
  up: async ({ connection }) => {
    expect(await hidden(await connection.client<Knex>())).toBe(true);
  },
});
