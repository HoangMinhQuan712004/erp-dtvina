// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import type { Knex } from 'knex';
import { expect } from 'vitest';

import ownFields from '../../database/main/migrations/202612220150_assets_own_fields.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf } from './accounting-fx-world.js';

/**
 * TS0: the migration `202612220150_assets_own_fields` adds `assets.serialNumber`, `assets.manufacturer`, `assets.image` and
 * `assetRepairs.repairedBy`, and gives whoever holds `accounting.reports` the item `assets.reports`. Down takes the columns away
 * and keeps the permission (nothing is taken from anyone); up again puts the columns back and does not give the item twice.
 * Run on SQLite and, with NOCOBASE_TEST_DB_DIALECT=postgres, on PostgreSQL.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

interface Grant {
  resource: { type: string; id: string };
  actions: { action: string }[];
}

const grantsOf = (raw: unknown): Grant[] => {
  let value: unknown = raw;
  while (typeof value === 'string') value = JSON.parse(value);
  return Array.isArray(value) ? (value as Grant[]) : [];
};

test('the assets own fields migration runs down and up over a real permission set', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const knex = await connection.client<Knex>();
  const columns = async () => ({
    serial: await knex.schema.hasColumn('assets', 'serial_number'),
    maker: await knex.schema.hasColumn('assets', 'manufacturer'),
    image: await knex.schema.hasColumn('assets', 'image'),
    repairedBy: await knex.schema.hasColumn('asset_repairs', 'repaired_by'),
  });

  // The application started with the migration run.
  expect(await columns()).toEqual({
    serial: true,
    maker: true,
    image: true,
    repairedBy: true,
  });

  // A set that holds the accounting reports and not the equipment ones.
  const sets = await connection.query
    .selectFrom('authorizationPermissionSets')
    .select(['id', 'grants'])
    .execute<{ id: string; grants: unknown }>();
  expect(sets.length).toBeGreaterThan(0);
  const target = sets[0]!;
  const raw = typeof target.grants === 'string';
  const plain = grantsOf(target.grants).filter(
    (grant) => grant.resource.id !== 'assets.reports',
  );
  const seeded: Grant[] = [
    ...plain.filter((grant) => grant.resource.id !== 'accounting.reports'),
    {
      resource: { type: 'settings', id: 'accounting.reports' },
      actions: [{ action: 'view' }],
    },
  ];
  await connection.query
    .updateTable('authorizationPermissionSets')
    .set({ grants: raw ? JSON.stringify(seeded) : seeded })
    .where('id', '=', target.id)
    .execute();

  await ownFields.down!(context);
  expect(await columns()).toEqual({
    serial: false,
    maker: false,
    image: false,
    repairedBy: false,
  });

  await ownFields.up(context);
  expect(await columns()).toEqual({
    serial: true,
    maker: true,
    image: true,
    repairedBy: true,
  });
  const after = await connection.query
    .selectFrom('authorizationPermissionSets')
    .select(['grants'])
    .where('id', '=', target.id)
    .executeTakeFirstOrThrow<{ grants: unknown }>();
  const given = grantsOf(after.grants).filter(
    (grant) => grant.resource.id === 'assets.reports',
  );
  expect(given).toHaveLength(1);
  expect(given[0]!.actions.map((one) => one.action)).toEqual(['view']);

  // Down keeps the permission; up again does not add it a second time.
  await ownFields.down!(context);
  await ownFields.up(context);
  const twice = await connection.query
    .selectFrom('authorizationPermissionSets')
    .select(['grants'])
    .where('id', '=', target.id)
    .executeTakeFirstOrThrow<{ grants: unknown }>();
  expect(
    grantsOf(twice.grants).filter(
      (grant) => grant.resource.id === 'assets.reports',
    ),
  ).toHaveLength(1);
});
