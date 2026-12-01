import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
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
    packageName: 'vietnamese-default-names-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const row = (
  id: string,
  name: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  name,
  code: name,
  active: true,
  searchText: `|${name.toLowerCase()}|`,
  createdAt: now,
  updatedAt: now,
  ...extra,
});

// The records a seed made carry Vietnamese names (ERPNext installs its fixtures in the system's language). Only a record that still
// carries the seed's English name is renamed: one a person renamed stays as they left it, and `down` gives the English names back
// only to the records that still carry the Vietnamese ones.
describeMigration('202612020100_vietnamese_default_names', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('countries')
      .values([
        row('country-de', 'Germany', { countryCode: 'DE' }),
        row('country-fr', 'La France de la maison', { countryCode: 'FR' }),
      ])
      .execute();
    await connection.query
      .insertInto('industryTypes')
      .values([row('industry-test-1', 'Agriculture')])
      .execute();
    await connection.query
      .insertInto('marketSegments')
      .values([row('segment-test-1', 'Lower Income')])
      .execute();
  },
  up: async ({ connection }) => {
    const names = async (
      table: 'countries' | 'industryTypes' | 'marketSegments',
    ) =>
      Object.fromEntries(
        (
          await connection.query
            .selectFrom(table)
            .select(['id', 'name'])
            .execute<{ id: string; name: string }>()
        ).map((item) => [item.id, item.name]),
      );
    const countries = await names('countries');
    expect(countries['country-de']).toBe('Đức');
    // A name a person gave is not the seed's name: untouched.
    expect(countries['country-fr']).toBe('La France de la maison');
    expect((await names('industryTypes'))['industry-test-1']).toBe(
      'Nông nghiệp',
    );
    expect((await names('marketSegments'))['segment-test-1']).toBe(
      'Thu nhập thấp',
    );
    const [german] = await connection.query
      .selectFrom('countries')
      .select(['code', 'searchText'])
      .where('id', '=', 'country-de')
      .execute<{ code: string; searchText: string }>();
    expect(german?.code).toBe('Đức');
    // The old English name stays searchable.
    expect(german?.searchText).toContain('germany');
  },
  down: async ({ connection }) => {
    const [german] = await connection.query
      .selectFrom('countries')
      .select(['name'])
      .where('id', '=', 'country-de')
      .execute<{ name: string }>();
    expect(german?.name).toBe('Germany');
    const [french] = await connection.query
      .selectFrom('countries')
      .select(['name'])
      .where('id', '=', 'country-fr')
      .execute<{ name: string }>();
    expect(french?.name).toBe('La France de la maison');
  },
});
