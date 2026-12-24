import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * "Đã thu trước" and "Đã trả trước" of an order are filtered on (the overviews' "advance ahead of the invoice" lists), so
 * each takes the index every filterable column has (`tests/server/documents-indexes.test.ts`).
 */
const INDEXES = [
  ['ix_sales_orders_advance_paid', 'sales_orders'],
  ['ix_purchase_orders_advance_paid', 'purchase_orders'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612301500_advance_paid_indexes',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    for (const [name, table] of INDEXES)
      await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (advance_paid)`);
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    for (const [name] of INDEXES) await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
