import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'setup-guide-state-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const settings = async (knex: Knex) =>
  (await knex('system_settings').where('id', 'main').first()) as Record<
    string,
    unknown
  >;
const hide = async (knex: Knex) => {
  await knex('system_settings')
    .where('id', 'main')
    .update({ setup_guide_hidden: true });
};

/** No entries in the books: the setup is open, even where the old block was hidden; `down` brings the old column back. */
describeMigration('202612111100_setup_guide_state', {
  sources,
  before: async ({ connection }) => {
    await hide(await connection.client<Knex>());
  },
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect(await settings(knex)).toMatchObject({
      setup_state: 'open',
      setup_skipped_steps: '',
    });
    expect(
      await knex.schema.hasColumn('system_settings', 'setup_guide_hidden'),
    ).toBe(false);
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect(Boolean((await settings(knex)).setup_guide_hidden)).toBe(false);
    for (const column of ['setup_state', 'setup_skipped_steps'])
      expect(await knex.schema.hasColumn('system_settings', column)).toBe(
        false,
      );
  },
});

/** An application with entries in its books was in use already: finished, and hidden again after `down`. */
describeMigration('202612111100_setup_guide_state', {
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
    expect((await settings(await connection.client<Knex>())).setup_state).toBe(
      'finished',
    );
  },
  down: async ({ connection }) => {
    const row = await settings(await connection.client<Knex>());
    expect(Boolean(row.setup_guide_hidden)).toBe(true);
  },
});
