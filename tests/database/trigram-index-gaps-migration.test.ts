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
    packageName: 'trigram-index-gaps-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The trigram indexes are PostgreSQL-only; the round trip proves that down puts every index back as it was before and that up
// is repeatable. That the indexes serve the lists is checked by tests/server/documents-indexes.test.ts.
describeMigration('202612030500_trigram_index_gaps', {
  sources,
  up: async () => {},
  down: async () => {},
});
