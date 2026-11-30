import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-add-e1-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const row = (id: string) => ({
  id,
  code: id,
  name: id,
  createdAt: now,
  updatedAt: now,
});

// add-e1: the small fields ERPNext's masters have (include in gross, number format, priority and estimated cost, the container flag
// and the coordinates of a location, the symbol, common code and description of a unit). A row that existed reads the defaults.
describeMigration('202611302300_accounting_add_e1_catalog_fields', {
  sources,
  before: async ({ connection }) => {
    await connection.query.insertInto('uoms').values(row('e1-uom')).execute();
    await connection.query
      .insertInto('projects')
      .values(row('e1-project'))
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('accounts').toHaveField('includeInGross');
    await expectCollection('currencies').toHaveField('numberFormat', {
      nullable: true,
    });
    await expectCollection('projects').toHaveField('priority');
    await expectCollection('projects').toHaveField('estimatedCosting', {
      nullable: true,
    });
    await expectCollection('locations').toHaveField('isContainer');
    for (const field of ['latitude', 'longitude'])
      await expectCollection('locations').toHaveField(field, {
        nullable: true,
      });
    for (const field of ['symbol', 'commonCode', 'description'])
      await expectCollection('uoms').toHaveField(field, { nullable: true });
    const project = await connection.query
      .selectFrom('projects')
      .select(['priority', 'estimatedCosting'])
      .where('id', '=', 'e1-project')
      .executeTakeFirst<{ priority: unknown; estimatedCosting: unknown }>();
    expect(project?.priority).toBe('medium');
    expect(project?.estimatedCosting).toBeNull();
    const unit = await connection.query
      .selectFrom('uoms')
      .select(['symbol', 'commonCode', 'description'])
      .where('id', '=', 'e1-uom')
      .executeTakeFirst<Record<string, unknown>>();
    expect(unit).toEqual({ symbol: null, commonCode: null, description: null });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accounts').not.toHaveField('includeInGross');
    await expectCollection('currencies').not.toHaveField('numberFormat');
    for (const field of ['priority', 'estimatedCosting'])
      await expectCollection('projects').not.toHaveField(field);
    for (const field of ['isContainer', 'latitude', 'longitude'])
      await expectCollection('locations').not.toHaveField(field);
    for (const field of ['symbol', 'commonCode', 'description'])
      await expectCollection('uoms').not.toHaveField(field);
    await expectCollection('uoms').toExist();
  },
});
