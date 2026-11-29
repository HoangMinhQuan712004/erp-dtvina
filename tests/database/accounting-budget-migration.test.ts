import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';
import type { Knex } from 'knex';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-budget-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const LEDGER_INDEXES = [
  'gle_budget_cost_center',
  'gle_budget_project',
  'gle_budget_dimension1',
  'gle_budget_dimension2',
  'gle_budget_dimension3',
  'gle_budget_dimension4',
  'gle_budget_dimension5',
];

async function names(knex: Knex, dialect: string): Promise<Set<string>> {
  const found =
    dialect === 'postgres'
      ? (
          (await knex.raw(
            'SELECT indexname AS name FROM pg_indexes WHERE schemaname = current_schema()',
          )) as { rows: { name: string }[] }
        ).rows
      : ((await knex.raw(
          "SELECT name FROM sqlite_master WHERE type = 'index'",
        )) as { name: string }[]);
  return new Set(found.map((row) => row.name));
}

// B18: the budget tables, the warning rows, the company's exception role and the ledger indexes the check reads are made and
// dropped as one; the ledger rows stay.
describeMigration('202611300400_accounting_budget', {
  sources,
  up: async ({ connection, expectCollection }) => {
    for (const name of ['budgets', 'budgetDistributions', 'postingWarnings'])
      await expectCollection(name).toExist();
    await expectCollection('budgets').toHaveIndex([
      'account',
      'status',
      'budgetStartDate',
    ]);
    await expectCollection('budgetDistributions').toHaveIndex([
      'documentId',
      'startDate',
    ]);
    await expectCollection('postingWarnings').toHaveIndex([
      'voucherType',
      'voucherId',
    ]);
    await expectCollection('companies').toHaveField('exceptionBudgetApproverRole');
    const knex = await connection.client<Knex>();
    const found = await names(knex, connection.dialect);
    for (const index of LEDGER_INDEXES) expect(found.has(index)).toBe(true);
    if (connection.dialect === 'postgres')
      expect(found.has('ix_budgets_search_text_trgm')).toBe(true);
  },
  down: async ({ connection, expectCollection }) => {
    for (const name of ['budgets', 'budgetDistributions', 'postingWarnings'])
      await expectCollection(name).not.toExist();
    await expectCollection('companies').not.toHaveField('exceptionBudgetApproverRole');
    await expectCollection('glEntries').toExist();
    const knex = await connection.client<Knex>();
    const found = await names(knex, connection.dialect);
    for (const index of LEDGER_INDEXES) expect(found.has(index)).toBe(false);
  },
});
