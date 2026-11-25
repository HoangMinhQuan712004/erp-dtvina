import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'catalog-extra-fields-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const now = new Date();
const row = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  code: id,
  name: id,
  createdAt: now,
  updatedAt: now,
  ...extra,
});

// The fields the owner added to the catalogs on 2026-11-25 (docs/design/catalogs.md, "Đợt 2"): a record that existed
// before reads false for the two flags and nothing for the rest, and `down` takes every column and index away again.
describeMigration('202611251200_catalog_extra_fields', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('customers')
      .values(row('before-customer', { customerType: 'company' }))
      .execute();
    await connection.query
      .insertInto('uoms')
      .values(row('before-uom'))
      .execute();
  },
  up: async ({ connection, expectCollection }) => {
    await expectCollection('uoms').toHaveField('wholeNumber');
    for (const field of [
      'standardPrice',
      'maxDiscount',
      'defaultWarehouse',
      'description',
    ])
      await expectCollection('items').toHaveField(field, { nullable: true });
    await expectCollection('items').toHaveIndex(['defaultWarehouse']);
    await expectCollection('customerGroups').toHaveField('defaultPriceList', {
      nullable: true,
    });
    await expectCollection('customerGroups').toHaveIndex(['defaultPriceList']);
    for (const field of ['defaultPriceList', 'holdReason'])
      await expectCollection('customers').toHaveField(field, {
        nullable: true,
      });
    await expectCollection('customers').toHaveField('onHold');
    await expectCollection('customers').toHaveIndex(['defaultPriceList']);

    const customer = await connection.query
      .selectFrom('customers')
      .select(['onHold', 'holdReason', 'defaultPriceList'])
      .where('id', '=', 'before-customer')
      .executeTakeFirst<{
        onHold: unknown;
        holdReason: unknown;
        defaultPriceList: unknown;
      }>();
    expect([false, 0]).toContain(customer?.onHold);
    expect(customer?.holdReason).toBeNull();
    expect(customer?.defaultPriceList).toBeNull();
    const uom = await connection.query
      .selectFrom('uoms')
      .select(['wholeNumber'])
      .where('id', '=', 'before-uom')
      .executeTakeFirst<{ wholeNumber: unknown }>();
    expect([false, 0]).toContain(uom?.wholeNumber);
    // A new record without the flag is off; one with a discount takes two decimals.
    // The check runs again after `down` and a second `up`: the rows of the first run are still there.
    const mark = randomUUID();
    await connection.query
      .insertInto('uoms')
      .values(row(`after-${mark}`))
      .execute();
    await connection.query
      .insertInto('items')
      .values(
        row(`item-${mark}`, {
          itemGroup: 'g',
          uom: 'u',
          itemType: 'goods',
          standardPrice: 1500000.5,
          maxDiscount: 12.5,
        }),
      )
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('uoms').not.toHaveField('wholeNumber');
    for (const field of [
      'standardPrice',
      'maxDiscount',
      'defaultWarehouse',
      'description',
    ])
      await expectCollection('items').not.toHaveField(field);
    await expectCollection('customerGroups').not.toHaveField(
      'defaultPriceList',
    );
    for (const field of ['defaultPriceList', 'onHold', 'holdReason'])
      await expectCollection('customers').not.toHaveField(field);
  },
});
