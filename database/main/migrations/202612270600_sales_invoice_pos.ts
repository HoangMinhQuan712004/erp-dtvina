import { defineMigration } from '@nocobase/db';

/**
 * Bán hàng đợt 3 (mock hoa-don-kiem-xuat, "Thu tiền luôn"): ERPNext's `is_pos` with its payment row on the sales invoice. The customer
 * pays at the counter, so the invoice takes the money when it is approved and owes only what is left. One payment row: the account the
 * money went to (`cashBankAccount`, from `paymentSource` = `cash` or a bank account) and the amount (`paidAmount`, `basePaidAmount` in
 * dong). Self-contained: every column is written out here.
 */
const MONEY = { precision: 21, scale: 9 } as const;

const COLUMNS = [
  'isPos',
  'paymentSource',
  'modeOfPayment',
  'cashBankAccount',
  'paidAmount',
  'basePaidAmount',
] as const;

const migration = defineMigration({
  name: '202612270600_sales_invoice_pos',

  async up({ builder }) {
    await builder.alterCollection('salesInvoices', (c) => {
      c.boolean('isPos').notNull().defaultTo(false);
      c.string('paymentSource', { length: 64 }).nullable();
      c.string('modeOfPayment', { length: 64 }).nullable();
      c.string('cashBankAccount', { length: 64 }).nullable();
      c.decimal('paidAmount', MONEY).nullable();
      c.decimal('basePaidAmount', MONEY).nullable();
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.belongsTo('cashBankAccountRecord', 'accounts', {
        foreignKey: 'cashBankAccount',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('modeOfPaymentRecord', 'modeOfPayments', {
        foreignKey: 'modeOfPayment',
        targetKey: 'id',
        constraints: false,
      });
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.index(['isPos'], { name: 'ix_sales_invoices_is_pos' });
      c.index(['cashBankAccount'], {
        name: 'ix_sales_invoices_cash_bank_account',
      });
      c.index(['modeOfPayment'], { name: 'ix_sales_invoices_mode_of_payment' });
    });
  },

  async down({ builder }) {
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropIndex('ix_sales_invoices_mode_of_payment');
      c.dropIndex('ix_sales_invoices_cash_bank_account');
      c.dropIndex('ix_sales_invoices_is_pos');
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropFields('cashBankAccountRecord', 'modeOfPaymentRecord');
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropFields(...COLUMNS);
    });
  },
});

export default migration;
