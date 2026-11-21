import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'audit-sort-category-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// The audit list sorts by "Loại thao tác" along one index range (build-decisions.md, 6k).
describeMigration('202611211610_audit_sort_category', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('auditEvents').toHaveIndex([
      'category',
      'occurredAt',
      'id',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('auditEvents').not.toHaveIndex([
      'category',
      'occurredAt',
      'id',
    ]);
  },
});
