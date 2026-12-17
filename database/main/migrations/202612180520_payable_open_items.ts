import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * What is left on each voucher of the suppliers' payment ledger, so the payables screens add up the open vouchers only
 * (.agents/rules/performance.md). Filled from the ledger as it stands.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180520_payable_open_items',
  async up({ builder, connection }) {
    await builder.createCollection('payableOpenItems', (c) => {
      c.string('party', { length: 64 }).notNull();
      c.string('accountCurrency', { length: 16 }).notNull();
      c.string('againstVoucherType', { length: 64 }).notNull();
      c.string('againstVoucherNo', { length: 64 }).notNull();
      c.decimal('doc', { precision: 21, scale: 9 }).notNull();
      c.decimal('base', { precision: 21, scale: 9 }).notNull();
      c.primary(
        ['party', 'accountCurrency', 'againstVoucherType', 'againstVoucherNo'],
        { name: 'pk_payable_open_items' },
      );
    });
    const knex = await connection.client<Knex>();
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_payable_open_items_open ON payable_open_items (party) WHERE ABS(doc) > 0.004 OR ABS(base) > 0.004',
    );
    await knex.raw(
      `INSERT INTO payable_open_items (party, account_currency, against_voucher_type, against_voucher_no, doc, base)
       SELECT party, COALESCE(account_currency, ''), against_voucher_type, against_voucher_no,
              SUM(amount_in_account_currency), SUM(amount)
         FROM payment_ledger_entries
        WHERE delinked = false AND party_type = 'supplier' AND account_type = 'payable'
        GROUP BY party, COALESCE(account_currency, ''), against_voucher_type, against_voucher_no`,
    );
  },
  async down({ builder }) {
    await builder.dropCollection('payableOpenItems');
  },
});

export default migration;
