import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'asset-stock-indexes-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

// The round trip proves down removes every index up made and that up is repeatable. That the indexes serve the lists is checked by
// tests/server/documents-indexes.test.ts.
describeMigration('202612270500_asset_stock_indexes', {
  sources,
  up: async () => {},
  down: async () => {},
});
