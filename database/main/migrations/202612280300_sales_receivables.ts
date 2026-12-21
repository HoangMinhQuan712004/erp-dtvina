import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Bán hàng đợt 5, công nợ phải thu (docs/design/ban-hang-fields/dot-5-cong-no-thu-tien.md, mục 8). No new document: the receipt is
 * Kế toán's payment entry. Two things for the screens that read it:
 * - `receivable_open_items`, the customers' twin of `payable_open_items` (202612180520, 202612180530): what is left on each voucher
 *   a customer owes on or paid ahead with, so the receivable screen adds up the open vouchers and not the whole payment ledger
 *   (.agents/rules/performance.md). Filled from the ledger as it stands; every write of the ledger moves it from then on.
 * - `sales_invoices (customer, due_date)`, the order of "Theo từng hoá đơn" and of what a receipt suggests (overdue first).
 * `salesOrders.advancePaid` is older (dot 1).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612280300_sales_receivables',
  async up({ builder, connection }) {
    await builder.createCollection('receivableOpenItems', (c) => {
      c.string('party', { length: 64 }).notNull();
      c.string('accountCurrency', { length: 16 }).notNull();
      c.string('againstVoucherType', { length: 64 }).notNull();
      c.string('againstVoucherNo', { length: 64 }).notNull();
      c.decimal('doc', { precision: 21, scale: 9 }).notNull();
      c.decimal('base', { precision: 21, scale: 9 }).notNull();
      c.boolean('isOpen').notNull().defaultTo(true);
      c.primary(
        ['party', 'accountCurrency', 'againstVoucherType', 'againstVoucherNo'],
        { name: 'pk_receivable_open_items' },
      );
    });
    const knex = await connection.client<Knex>();
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_receivable_open_items_party ON receivable_open_items (party) WHERE is_open = true',
    );
    await knex.raw(
      `INSERT INTO receivable_open_items (party, account_currency, against_voucher_type, against_voucher_no, doc, base, is_open)
       SELECT party, account_currency, against_voucher_type, against_voucher_no, doc, base,
              (ABS(doc) > 0.004 OR ABS(base) > 0.004)
         FROM (SELECT party, COALESCE(account_currency, '') AS account_currency, against_voucher_type, against_voucher_no,
                      SUM(amount_in_account_currency) AS doc, SUM(amount) AS base
                 FROM payment_ledger_entries
                WHERE delinked = false AND party_type = 'customer' AND account_type = 'receivable'
                GROUP BY party, COALESCE(account_currency, ''), against_voucher_type, against_voucher_no) AS sums`,
    );
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_sales_invoices_customer_due ON sales_invoices (customer, due_date)',
    );
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS ix_sales_invoices_customer_due');
    await builder.dropCollection('receivableOpenItems');
  },
});

export default migration;
