import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'item-uoms-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// MH0a: the two conversion tables, the purchase unit of an item and the unit of a price line are made and dropped as one.
describeMigration('202612170100_item_uoms', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('itemUoms').toHaveIndex(['documentId', 'uom'], {
      unique: true,
    });
    await expectCollection('uomConversions').toHaveIndex(['fromUom', 'toUom'], {
      unique: true,
    });
    await expectCollection('items').toHaveField('purchaseUom');
    await expectCollection('priceListLines').toHaveIndex(
      ['documentId', 'item', 'uom'],
      { unique: true },
    );
  },
  down: async ({ expectCollection }) => {
    await expectCollection('itemUoms').not.toExist();
    await expectCollection('uomConversions').not.toExist();
    await expectCollection('items').not.toHaveField('purchaseUom');
    await expectCollection('priceListLines').not.toHaveField('uom');
    await expectCollection('priceListLines').toHaveIndex(
      ['documentId', 'item'],
      { unique: true },
    );
  },
});
