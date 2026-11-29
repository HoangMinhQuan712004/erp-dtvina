import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Leftovers of B17 (migration 202611300010_accounting_foreign_currency).
 *
 * 1. That migration ran on the development database before its last edits, so the development database lacks the filter
 *    indexes the edit added (and logs a checksum warning, which stays: the applied migration is not touched). A database that
 *    installed after the edit already has them. This migration creates every one of them that is missing: an index is made
 *    only when no index of that name exists, under the name suffixed `_fx`, so a fresh install (where 202611300010 made the
 *    original) makes nothing and `down` drops only what `up` made.
 * 2. On PostgreSQL a text field a catalog filters by "contains" needs a trigram GIN index on `lower(column)`, and the search column
 *    `search_text` one of its own (`tests/server/documents-indexes.test.ts`, red on PostgreSQL since B10). `projects` and 25
 *    types of the accounting steps (dimensions, currency, tax rules, subscriptions, dunning, payment requests, reposts, ...) had
 *    none. They are made here when missing and dropped by `down`; the earlier migrations are untouched. Nothing on other dialects.
 *
 * Self-contained: table, column and index names are written out here. SQLite and PostgreSQL both support `CREATE INDEX`
 * after the existence check, so the same statements serve both.
 */
type Spec = readonly [table: string, index: string, columns: readonly string[]];

const B17_INDEXES: readonly Spec[] = [
  ['currency_exchanges', 'ix_currency_exchanges_to_currency', ['to_currency']],
  ['currency_exchanges', 'ix_currency_exchanges_exchange_rate', ['exchange_rate']],
  ['currency_exchanges', 'ix_currency_exchanges_for_buying', ['for_buying']],
  ['currency_exchanges', 'ix_currency_exchanges_for_selling', ['for_selling']],
  [
    'exchange_rate_revaluation_accounts',
    'ix_exchange_rate_revaluation_accounts_party_type',
    ['party_type'],
  ],
  ['exchange_rate_revaluations', 'ix_exchange_rate_revaluations_total', ['total_gain_loss']],
  ['bank_guarantees', 'ix_bank_guarantees_amount', ['amount']],
  ['bank_guarantees', 'ix_bank_guarantees_start_date', ['start_date']],
  ['bank_guarantees', 'ix_bank_guarantees_project', ['project']],
  ['bank_guarantees', 'ix_bank_guarantees_bank', ['bank']],
  ['bank_guarantees', 'ix_bank_guarantees_bank_account', ['bank_account']],
  ['bank_guarantees', 'ix_bank_guarantees_account', ['account']],
  ['bank_guarantees', 'ix_bank_guarantees_bg_type', ['bg_type']],
  ['bank_guarantees', 'ix_bank_guarantees_customer', ['customer']],
  ['bank_guarantees', 'ix_bank_guarantees_supplier', ['supplier']],
  ['bank_guarantees', 'ix_bank_guarantees_end_date', ['end_date']],
  ['bank_guarantees', 'ix_bank_guarantees_guarantee_number', ['bank_guarantee_number']],
  ['sales_invoice_items', 'ix_sales_invoice_items_finance_book', ['finance_book']],
  ['purchase_invoice_items', 'ix_purchase_invoice_items_finance_book', ['finance_book']],
  ['journal_entries', 'ix_journal_entries_finance_book', ['finance_book']],
];

const SUFFIX = '_fx';
/** [table, column] pairs that lack a trigram index on PostgreSQL. */
const TRIGRAM: readonly (readonly [string, string])[] = [
  ['projects', 'name'],
  ['projects', 'search_text'],
  ['accounting_dimensions', 'name'],
  ['accounting_dimensions', 'document_type'],
  ['accounting_dimensions', 'search_text'],
  ['accounting_dimension_filters', 'name'],
  ['accounting_dimension_filters', 'accounting_dimension'],
  ['accounting_dimension_filters', 'search_text'],
  ['currencies', 'search_text'],
  ['currency_exchanges', 'from_currency'],
  ['currency_exchanges', 'to_currency'],
  ['currency_exchanges', 'search_text'],
  ['finance_books', 'search_text'],
  ['cost_center_allocations', 'search_text'],
  ['tax_categories', 'name'],
  ['tax_categories', 'search_text'],
  ['tax_rules', 'name'],
  ['tax_rules', 'search_text'],
  ['ledger_merges', 'name'],
  ['ledger_merges', 'search_text'],
  ['journal_entry_templates', 'name'],
  ['journal_entry_templates', 'search_text'],
  ['subscription_plans', 'name'],
  ['subscription_plans', 'currency'],
  ['subscription_plans', 'search_text'],
  ['subscriptions', 'name'],
  ['subscriptions', 'party'],
  ['subscriptions', 'search_text'],
  ['dunning_types', 'name'],
  ['dunning_types', 'search_text'],
  ['dunnings', 'search_text'],
  ['process_payment_reconciliations', 'party'],
  ['process_payment_reconciliations', 'search_text'],
  ['payment_requests', 'party'],
  ['payment_requests', 'reference_name'],
  ['payment_requests', 'search_text'],
  ['period_closing_vouchers', 'search_text'],
  ['auto_repeats', 'name'],
  ['auto_repeats', 'reference_document'],
  ['auto_repeats', 'search_text'],
  ['repost_accounting_ledgers', 'search_text'],
  ['repost_accounting_ledger_items', 'voucher_no'],
  ['repost_payment_ledgers', 'search_text'],
  ['repost_payment_ledger_items', 'voucher_no'],
  ['payment_entries', 'party'],
  ['unreconcile_payments', 'voucher_no'],
  ['exchange_rate_revaluations', 'search_text'],
  ['bank_guarantees', 'bank_guarantee_number'],
  ['bank_guarantees', 'search_text'],
  ['bank_transaction_rules', 'party'],
  ['bank_transactions', 'transaction_id'],
  ['bank_transactions', 'party'],
];
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

async function indexExists(knex: Knex, dialect: string, name: string): Promise<boolean> {
  if (dialect === 'postgres') {
    const found = await knex.raw<{ rows: unknown[] }>(
      'SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = ?',
      [name],
    );
    return found.rows.length > 0;
  }
  const found = (await knex.raw(
    "SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?",
    [name],
  )) as unknown[];
  return found.length > 0;
}

const migration: MigrationDefinition = defineMigration({
  name: '202611300300_accounting_b17_indexes_and_project_trigram',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    const dialect = connection.dialect;
    for (const [table, index, columns] of B17_INDEXES) {
      if (!(await knex.schema.hasTable(table))) continue;
      if (await indexExists(knex, dialect, index)) continue;
      const own = `${index}${SUFFIX}`;
      if (await indexExists(knex, dialect, own)) continue;
      await knex.schema.alterTable(table, (t) => {
        t.index([...columns], own);
      });
    }
    if (dialect !== 'postgres') return;
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      const name = trigramName(table, column);
      if (!(await knex.schema.hasTable(table))) continue;
      if (await indexExists(knex, dialect, name)) continue;
      // `search_text` is searched as it is; every other text column is compared as `lower(column)`.
      const expression = column === 'search_text' ? '??' : 'lower(??)';
      await knex.raw(`CREATE INDEX ?? ON ?? USING gin (${expression} ${ops})`, [
        name,
        table,
        column,
      ]);
    }
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    const dialect = connection.dialect;
    if (dialect === 'postgres')
      for (const [table, column] of [...TRIGRAM].reverse())
        await knex.raw('DROP INDEX IF EXISTS ??', [trigramName(table, column)]);
    for (const [, index] of [...B17_INDEXES].reverse())
      await knex.raw('DROP INDEX IF EXISTS ??', [`${index}${SUFFIX}`]);
  },
});

export default migration;
