import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-financial-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// B16 part 1: the account category, the financial report template with its rows, the stored runs, and `accountCategory` on accounts.
describeMigration('202611292200_accounting_financial_reports', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('accountCategories').toExist();
    await expectCollection('accountCategories').toHaveIndex(['name']);
    await expectCollection('financialReportTemplates').toExist();
    await expectCollection('financialReportTemplates').toHaveField(
      'reportType',
    );
    await expectCollection('financialReportRows').toExist();
    for (const field of ['referenceCode', 'dataSource', 'calculationFormula'])
      await expectCollection('financialReportRows').toHaveField(field);
    await expectCollection('accountingReportRuns').toExist();
    for (const field of ['report', 'status', 'resultHash', 'locked', 'manual'])
      await expectCollection('accountingReportRuns').toHaveField(field);
    await expectCollection('accounts').toHaveField('accountCategory');
  },
  down: async ({ expectCollection }) => {
    await expectCollection('accountCategories').not.toExist();
    await expectCollection('financialReportTemplates').not.toExist();
    await expectCollection('financialReportRows').not.toExist();
    await expectCollection('accountingReportRuns').not.toExist();
    await expectCollection('accounts').toExist();
    await expectCollection('accounts').not.toHaveField('accountCategory');
  },
});
