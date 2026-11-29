import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';
import type { Knex } from 'knex';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-b17-indexes-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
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

// A fresh install made every index in 202611300010, so this migration makes nothing and its `down` drops nothing. The development
// database lacked some (202611300010 ran there before its last edit): the `up` hook stands for it by dropping one and one trigram
// index, running the migration's `up` again, checking that exactly these came back, and putting the schema back so the rollback
// compares equal.
describeMigration('202611300300_accounting_b17_indexes_and_project_trigram', {
  sources,
  up: async ({ connection, expectCollection }) => {
    const knex = await connection.client<Knex>();
    const postgres = connection.dialect === 'postgres';
    const fresh = await names(knex, connection.dialect);
    expect([...fresh].filter((name) => name.endsWith('_fx'))).toEqual([]);
    await expectCollection('bankGuarantees').toHaveIndex(['bankGuaranteeNumber']);
    await expectCollection('journalEntries').toHaveIndex(['financeBook']);
    if (postgres) {
      expect(fresh.has('ix_projects_name_trgm')).toBe(true);
      expect(fresh.has('ix_projects_search_text_trgm')).toBe(true);
    }

    await knex.raw('DROP INDEX ix_bank_guarantees_guarantee_number');
    await knex.raw('DROP INDEX ix_journal_entries_finance_book');
    if (postgres) await knex.raw('DROP INDEX ix_projects_search_text_trgm');
    const { default: migration } = await import(
      '../../database/main/migrations/202611300300_accounting_b17_indexes_and_project_trigram.js'
    );
    await migration.up({ connection } as never);
    const repaired = await names(knex, connection.dialect);
    expect(repaired.has('ix_bank_guarantees_guarantee_number_fx')).toBe(true);
    expect(repaired.has('ix_journal_entries_finance_book_fx')).toBe(true);
    // Present: no second copy.
    expect(repaired.has('ix_bank_guarantees_bg_type_fx')).toBe(false);
    expect(repaired.has('ix_sales_invoice_items_finance_book_fx')).toBe(false);
    if (postgres) expect(repaired.has('ix_projects_search_text_trgm')).toBe(true);
    // Run twice: still one copy.
    await migration.up({ connection } as never);
    expect(
      [...(await names(knex, connection.dialect))].filter((name) =>
        name.endsWith('_fx'),
      ).length,
    ).toBe(2);

    // The development database is gone again: restore the fresh schema.
    await knex.raw('DROP INDEX ix_bank_guarantees_guarantee_number_fx');
    await knex.raw('DROP INDEX ix_journal_entries_finance_book_fx');
    await knex.raw('CREATE INDEX ix_bank_guarantees_guarantee_number ON bank_guarantees (bank_guarantee_number)');
    await knex.raw(
      'CREATE INDEX ix_journal_entries_finance_book ON journal_entries (finance_book)',
    );
  },
  down: async ({ connection, expectCollection }) => {
    const knex = await connection.client<Knex>();
    const have = await names(knex, connection.dialect);
    expect([...have].filter((name) => name.endsWith('_fx'))).toEqual([]);
    expect(have.has('ix_projects_name_trgm')).toBe(false);
    // What 202611300010 made stays.
    await expectCollection('bankGuarantees').toHaveIndex(['bgType']);
    await expectCollection('salesInvoiceItems').toHaveIndex(['financeBook']);
    await expectCollection('bankGuarantees').toHaveIndex(['bankGuaranteeNumber']);
  },
});
