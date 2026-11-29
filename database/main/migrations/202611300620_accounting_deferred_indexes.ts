import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B19: the indexes the document list asks of every filterable column (`tests/server/documents-indexes.test.ts`), which the first
 * migration of B19 missed, and the relation of the run's account. Every index is `IF NOT EXISTS`, so a database that already has some of
 * them is not an error. It also makes the one B18 missed: `budgets.revisionOf`.
 *
 * Leading indexes: the two account links of the default rows, the holding account of an invoice row, the run's dates. PostgreSQL only:
 * trigram indexes (`lower(column)` for a filterable string, the column itself for `searchText`).
 */
const LEADING = [
  ['ix_item_default_rows_deferred_revenue_account', 'item_default_rows', 'deferred_revenue_account'],
  ['ix_item_default_rows_deferred_expense_account', 'item_default_rows', 'deferred_expense_account'],
  ['ix_item_group_default_rows_deferred_revenue_account', 'item_group_default_rows', 'deferred_revenue_account'],
  ['ix_item_group_default_rows_deferred_expense_account', 'item_group_default_rows', 'deferred_expense_account'],
  ['ix_sales_invoice_items_deferred_account', 'sales_invoice_items', 'deferred_revenue_account, document_id'],
  ['ix_purchase_invoice_items_deferred_account', 'purchase_invoice_items', 'deferred_expense_account, document_id'],
  ['ix_process_deferred_accountings_start', 'process_deferred_accountings', 'start_date'],
  ['ix_process_deferred_accountings_posting', 'process_deferred_accountings', 'posting_date'],
  ['ix_budgets_revision_of', 'budgets', 'revision_of'],
] as const;

const TRIGRAMS = [
  ['ix_process_deferred_accountings_search_text_trgm', 'process_deferred_accountings', 'search_text', false],
  ['ix_journal_entries_process_deferred_trgm', 'journal_entries', 'process_deferred_accounting', true],
  ['ix_budgets_revision_of_trgm', 'budgets', 'revision_of', true],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611300620_accounting_deferred_indexes',
  async up({ builder, connection }) {
    await builder.alterCollection('processDeferredAccountings', (c) => {
      c.belongsTo('accountRecord', 'accounts', {
        foreignKey: 'account',
        targetKey: 'id',
        constraints: false,
      });
    });
    const knex = await connection.client<Knex>();
    for (const [name, table, columns] of LEADING)
      await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${columns})`);
    if (connection.dialect !== 'postgres') return;
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [name, table, column, lowered] of TRIGRAMS)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${name} ON ${table} USING gin (${lowered ? `lower(${column})` : column} ${ops})`,
      );
  },
  async down({ builder, connection }) {
    await builder.alterCollection('processDeferredAccountings', (c) => {
      c.dropFields('accountRecord');
    });
    const knex = await connection.client<Knex>();
    // The index the relation made for its foreign key.
    await knex.raw('DROP INDEX IF EXISTS idx_process_deferred_accountings_account');
    for (const [name] of [...TRIGRAMS].reverse()) await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    for (const [name] of [...LEADING].reverse()) await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
