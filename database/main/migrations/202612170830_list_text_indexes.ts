import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The trigram indexes "contains" needs on PostgreSQL (`tests/server/documents-indexes.test.ts`), which the migrations of
 * the stock, financial note and purchasing tables missed. The test asks for them on PostgreSQL only, so a SQLite run
 * never showed the gap. Other dialects have nothing to do here.
 */
const INDEXES = [
  // "Contains" on a column compiles to `lower(column)`; `search_text` is stored in lower case already.
  ['ix_financial_notes_name_trgm', 'financial_notes', 'lower(name)'],
  ['ix_financial_notes_search_text', 'financial_notes', 'search_text'],
  ['ix_batches_search_text', 'batches', 'search_text'],
  ['ix_stock_entry_types_name_trgm', 'stock_entry_types', 'lower(name)'],
  ['ix_stock_entry_types_search_text', 'stock_entry_types', 'search_text'],
  [
    'ix_stock_entries_outgoing_stock_entry_trgm',
    'stock_entries',
    'lower(outgoing_stock_entry)',
  ],
  [
    'ix_stock_entry_items_batch_no_trgm',
    'stock_entry_items',
    'lower(batch_no)',
  ],
  [
    'ix_stock_reconciliation_items_batch_no_trgm',
    'stock_reconciliation_items',
    'lower(batch_no)',
  ],
  ['ix_purchase_orders_currency_trgm', 'purchase_orders', 'lower(currency)'],
  [
    'ix_purchase_receipts_currency_trgm',
    'purchase_receipts',
    'lower(currency)',
  ],
  [
    'ix_purchase_receipt_items_batch_no_trgm',
    'purchase_receipt_items',
    'lower(batch_no)',
  ],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612170830_list_text_indexes',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [name, table, expression] of INDEXES)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${name} ON ${table} USING gin (${expression} ${ops})`,
      );
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    for (const [name] of [...INDEXES].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
