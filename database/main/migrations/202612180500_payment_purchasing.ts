import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Paying suppliers from Mua hàng (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 1.3, 6.9 and the coordinator's
 * decisions 5 and 10):
 *
 * - `paymentEntries`: where the money comes from (`cash` or a bank account), the settlement discount taken, that the person
 *   confirmed a cash payment that loses tax, and who received the cash;
 * - `companies.purchaseDiscountAccount`: where that discount is booked (515 of both circulars);
 * - `purchaseCashLosses`: what a cash payment of 5 million or more takes away, one row for each payment of each invoice:
 *   the VAT that is no longer deducted (entered by `journalEntry`) and the amount that is not a deductible expense, kept
 *   for the income tax return. `paymentEntry` is empty for an invoice paid at once (`isPaid`).
 *
 * New table and nullable columns: no stored row is rewritten except the new company column.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180500_payment_purchasing',
  async up({ builder, query }) {
    await builder.alterCollection('paymentEntries', (c) => {
      c.string('paymentSource', { length: 64 }).nullable();
      c.decimal('purchaseDiscount', { precision: 21, scale: 9 }).nullable();
      c.boolean('cashWarning').notNull().defaultTo(false);
      c.string('payeeName', { length: 140 }).nullable();
    });
    await builder.alterCollection('companies', (c) => {
      c.string('purchaseDiscountAccount', { length: 64 }).nullable();
    });
    await builder.createCollection('purchaseCashLosses', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('supplier', { length: 64 }).notNull();
      c.string('purchaseInvoice', { length: 64 }).notNull();
      c.string('paymentEntry', { length: 64 }).nullable();
      c.date('postingDate').notNull();
      c.decimal('paidAmount', { precision: 21, scale: 9 }).notNull();
      c.decimal('lostVat', { precision: 21, scale: 9 }).notNull();
      c.string('journalEntry', { length: 64 }).nullable();
      c.string('status', { length: 16 }).notNull().defaultTo('posted');
      c.string('createdById', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_purchase_cash_losses' });
      c.index(['purchaseInvoice'], { name: 'ix_purchase_cash_losses_invoice' });
      c.index(['paymentEntry'], { name: 'ix_purchase_cash_losses_payment' });
      c.index(['status', 'postingDate'], {
        name: 'ix_purchase_cash_losses_period',
      });
      c.index(['journalEntry'], { name: 'ix_purchase_cash_losses_journal' });
    });
    const account = await query
      .selectFrom('accounts')
      .select(['id'])
      .where('accountNumber', '=', '515')
      .where('isGroup', '=', false)
      .executeTakeFirst<{ id: string }>();
    if (account)
      await query
        .updateTable('companies')
        .set({ purchaseDiscountAccount: account.id })
        .where('id', '=', 'main')
        .execute();
  },
  async down({ builder }) {
    await builder.dropCollection('purchaseCashLosses');
    await builder.alterCollection('companies', (c) => {
      c.dropFields('purchaseDiscountAccount');
    });
    await builder.alterCollection('paymentEntries', (c) => {
      c.dropFields(
        'paymentSource',
        'purchaseDiscount',
        'cashWarning',
        'payeeName',
      );
    });
  },
});

export default migration;
