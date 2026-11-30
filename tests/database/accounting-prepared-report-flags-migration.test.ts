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
    packageName: 'prepared-report-flags-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// F115/F116: Frappe's `prepared_report` and `disable_prepared_report_automation` of a report; the table is made, `down` drops it.
describeMigration('202611302960_accounting_prepared_report_flags', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('accountingPreparedReports').toExist();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountingPreparedReports').not.toExist();
  },
});
