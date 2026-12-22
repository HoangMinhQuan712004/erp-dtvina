import path from 'node:path';
import {
  createMigrator,
  type DatabaseConnection,
  type MigrationSource,
} from '@nocobase/db';
import {
  createTestDatabase,
  expectCollection,
  inspectCollection,
} from '@nocobase/app-testing/server';
import { expect, test } from 'vitest';

const plugin = (name: string): MigrationSource => ({
  packageName: `@nocobase/${name}`,
  directory: path.resolve(
    import.meta.dirname,
    `../../node_modules/@nocobase/${name}/dist/database/migrations`,
  ),
});

const sources: readonly MigrationSource[] = [
  plugin('app-plugin-authorization'),
  plugin('app-plugin-authz-restriction-rules'),
  {
    packageName: 'drop-unused-fields-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const CATALOGS = [
  'marketSegments',
  'industryTypes',
  'uomCategories',
  'printHeadings',
];

/** `[collection, gone, kept]`: the columns `up` takes away, and one of the same table it must leave. */
const DROPPED: readonly (readonly [string, readonly string[], string])[] = [
  [
    'salesInvoices',
    ['groupSameItems', 'language', 'selectPrintHeading'],
    'letterHead',
  ],
  [
    'purchaseInvoices',
    ['groupSameItems', 'language', 'selectPrintHeading'],
    'letterHead',
  ],
  [
    'customers',
    ['language', 'marketSegment', 'industry', 'accountManager', 'website'],
    'customerDetails',
  ],
  ['suppliers', ['language', 'website'], 'country'],
  ['uoms', ['category', 'commonCode'], 'symbol'],
  ['locations', ['isContainer', 'latitude', 'longitude'], 'parentLocation'],
  ['warehouses', ['mobileNo', 'addressLine2', 'state', 'pin'], 'city'],
];

const now = new Date();
const base = {
  active: true,
  searchText: '',
  createdAt: now,
  updatedAt: now,
};
const grant = (id: string) => ({
  resource: { type: 'composite', id },
  actions: [{ action: 'view' }],
});

const grantsOf = (value: unknown): { resource: { id: string } }[] => {
  let current = value;
  while (typeof current === 'string') current = JSON.parse(current);
  return current as { resource: { id: string } }[];
};

async function seed(connection: DatabaseConnection): Promise<void> {
  const insert = async (table: string, values: Record<string, unknown>) => {
    await connection.query.insertInto(table).values(values).execute();
  };
  await insert('industryTypes', { ...base, id: 'ind', name: 'Ngành' });
  await insert('uoms', {
    ...base,
    id: 'uom-1',
    code: 'kg',
    name: 'kg',
    wholeNumber: false,
    symbol: 'kg',
    commonCode: 'KGM',
  });
  await insert('warehouses', {
    ...base,
    id: 'wh-1',
    name: 'Kho 1',
    city: 'Hà Nội',
    state: 'x',
    isGroup: false,
    lft: 100,
    rgt: 101,
  });
  await insert('authorizationPermissionSets', {
    id: 'set-1',
    key: 'seller',
    title: 'Seller',
    grants: JSON.stringify([
      grant('doc.marketSegment'),
      grant('doc.printHeading'),
      grant('doc.customer'),
    ]),
    createdAt: now,
    updatedAt: now,
    revision: 'r1',
  });
  await insert('authorizationRestrictionRules', {
    id: 'rule-1',
    key: 'rule-1',
    title: 'Rule',
    resourceType: 'composite',
    resourceId: 'doc.uomCategory',
    actions: JSON.stringify(['view']),
    createdAt: now,
    updatedAt: now,
  });
}

async function afterUp(connection: DatabaseConnection): Promise<void> {
  for (const name of CATALOGS)
    await expectCollection(connection, name).not.toExist();
  for (const [collection, gone, kept] of DROPPED) {
    for (const field of gone)
      await expectCollection(connection, collection).not.toHaveField(field);
    await expectCollection(connection, collection).toHaveField(kept);
  }
  const warehouse = await connection.query
    .selectFrom('warehouses')
    .select(['city'])
    .where('id', '=', 'wh-1')
    .executeTakeFirst<{ city: unknown }>();
  expect(warehouse?.city).toBe('Hà Nội');
  const uom = await connection.query
    .selectFrom('uoms')
    .select(['symbol'])
    .where('id', '=', 'uom-1')
    .executeTakeFirst<{ symbol: unknown }>();
  expect(uom?.symbol).toBe('kg');
  const set = await connection.query
    .selectFrom('authorizationPermissionSets')
    .select(['grants'])
    .where('id', '=', 'set-1')
    .executeTakeFirst<{ grants: unknown }>();
  expect(grantsOf(set?.grants).map((item) => item.resource.id)).toEqual([
    'doc.customer',
  ]);
  const rules = await connection.query
    .selectFrom('authorizationRestrictionRules')
    .select(['id'])
    .execute();
  expect(rules).toEqual([]);
}

async function afterDown(connection: DatabaseConnection): Promise<void> {
  for (const name of CATALOGS)
    await expectCollection(connection, name).toExist();
  await expectCollection(connection, 'printHeadings').toHaveField(
    'description',
    {
      nullable: true,
    },
  );
  for (const [collection, gone] of DROPPED)
    for (const field of gone)
      await expectCollection(connection, collection).toHaveField(field);
  const uom = await connection.query
    .selectFrom('uoms')
    .select(['category', 'commonCode'])
    .where('id', '=', 'uom-1')
    .executeTakeFirst<{ category: unknown; commonCode: unknown }>();
  expect(uom).toEqual({ category: null, commonCode: null });
  // A record can be written into a catalog that came back.
  await connection.query
    .insertInto('marketSegments')
    .values({ ...base, id: 'seg', name: 'Phân khúc' })
    .execute();
}

/**
 * A table as it is, with its indexes sorted: `down` makes the indexes of a dropped column again, so they end the list instead of
 * standing where they stood, which the framework's `describeMigration` compares position by position.
 */
async function snapshot(connection: DatabaseConnection, name: string) {
  const found = await inspectCollection(connection, name);
  if (!found) return undefined;
  return {
    ...found,
    indexes: found.indexes
      .map((index) => `${index.fields.join(',')}|${index.unique}`)
      .sort(),
  };
}

async function snapshotAll(connection: DatabaseConnection) {
  const out: Record<string, unknown> = {};
  for (const name of [...CATALOGS, ...DROPPED.map(([table]) => table)])
    out[name] = await snapshot(connection, name);
  return out;
}

async function consistent(connection: DatabaseConnection): Promise<void> {
  connection.collections.invalidate();
  expect((await connection.collections.diagnose()).issues).toEqual([]);
}

const NAME = '202612290500_drop_unused_fields';

// The boxes neither side needs, gone for good (2026-12-22): `up` drops the columns and the four catalogs, keeps the records that
// had a value and takes away what named a removed catalog; `down` brings the schema back empty.
test(`${NAME} applies, rolls back to the previous schema, and applies again`, async () => {
  const testDatabase = await createTestDatabase();
  try {
    const { database, connection } = testDatabase;
    const migrator = createMigrator({ database, sources });
    await migrator.upTo('202612290400_manufacturing_default_warehouses');
    const schemaBefore = await snapshotAll(connection);
    await seed(connection);
    await migrator.upTo(NAME);
    await consistent(connection);
    await afterUp(connection);
    const rollback = await migrator.rollback();
    expect(rollback.rolledBack).toEqual([NAME]);
    await consistent(connection);
    expect(await snapshotAll(connection)).toEqual(schemaBefore);
    await afterDown(connection);
    await migrator.upTo(NAME);
    await consistent(connection);
  } finally {
    await testDatabase.destroy();
  }
});
