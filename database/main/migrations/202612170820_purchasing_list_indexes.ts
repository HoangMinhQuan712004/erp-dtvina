import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The indexes the document list asks of every filterable or catalog column (`tests/server/documents-indexes.test.ts`),
 * which `202612170500_purchase_orders` and `202612170600_purchase_receipts` missed. Every index is `IF NOT EXISTS`, so a
 * database that already has one is not an error.
 */
const COLUMNS = {
  purchase_orders: ['apply_discount_on'],
  purchase_order_items: [
    'uom',
    'item_tax_template',
    'expense_account',
    'cost_center',
    'project',
  ],
  purchase_order_taxes: [
    'category',
    'add_deduct_tax',
    'charge_type',
    'account_head',
    'cost_center',
  ],
  purchase_order_payment_schedules: [
    'payment_term',
    'due_date',
    'mode_of_payment',
    'discount_type',
    'due_date_based_on',
    'discount_validity_based_on',
  ],
  purchase_receipts: ['grand_total'],
  purchase_receipt_items: [
    'surplus_handling',
    'uom',
    'batch_no',
    'item_tax_template',
    'expense_account',
    'cost_center',
    'project',
  ],
} as const;

/** PostgreSQL keeps 63 characters of a name; the table's part is cut short so that none meets another. */
const SHORT = {
  purchase_orders: 'po',
  purchase_order_items: 'po_items',
  purchase_order_taxes: 'po_taxes',
  purchase_order_payment_schedules: 'po_schedules',
  purchase_receipts: 'pr',
  purchase_receipt_items: 'pr_items',
} as const;

const INDEXES = (Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).flatMap(
  (table) =>
    COLUMNS[table].map(
      (column) => [`ix_${SHORT[table]}_${column}`, table, column] as const,
    ),
);

const migration: MigrationDefinition = defineMigration({
  name: '202612170820_purchasing_list_indexes',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    for (const [name, table, column] of INDEXES)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${column})`,
      );
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    for (const [name] of [...INDEXES].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
