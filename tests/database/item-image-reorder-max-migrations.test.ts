import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'item-short-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

describeMigration('202612300100_item_image', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('items').toHaveField('imageFileId');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('items').not.toHaveField('imageFileId');
  },
});

describeMigration('202612300200_item_reorder_max_level', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('itemReorders').toHaveField('maxLevel');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('itemReorders').not.toHaveField('maxLevel');
    await expectCollection('itemReorders').toHaveField('reorderQty');
  },
});
