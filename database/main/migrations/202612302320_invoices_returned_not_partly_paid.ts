import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * An invoice with returned goods and no money against it was stored as "partly paid" (#291). From #291 returns are left out
 * of what was paid; this rereads the invoices stored before. Only rows now "partlyPaid" whose debt is exactly the total less
 * the returns become "unpaid", so running it again changes nothing. Self-contained: table names and statuses are written out.
 */
const INVOICES = [
  ['salesInvoices', 'salesInvoice'],
  ['purchaseInvoices', 'purchaseInvoice'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612302320_invoices_returned_not_partly_paid',

  async up({ query }) {
    for (const [table, type] of INVOICES) {
      const invoices = await query
        .selectFrom(table)
        .select(['id', 'grandTotal', 'roundedTotal', 'outstandingAmount'])
        .where('paymentStatus', '=', 'partlyPaid')
        .execute<Record<string, unknown>>();
      for (const invoice of invoices) {
        const id = String(invoice.id);
        const rows = await query
          .selectFrom('paymentLedgerEntries')
          .select(['amountInAccountCurrency'])
          .where('againstVoucherType', '=', type)
          .where('againstVoucherNo', '=', id)
          .where('voucherType', '=', type)
          .where('voucherNo', '<>', id)
          .where('delinked', '=', false)
          .execute<Record<string, unknown>>();
        const returned = -rows.reduce(
          (sum, row) => sum + Number(row.amountInAccountCurrency ?? 0),
          0,
        );
        const total =
          Number(invoice.roundedTotal ?? 0) || Number(invoice.grandTotal ?? 0);
        const settled =
          total - Number(invoice.outstandingAmount ?? 0) - Math.max(returned, 0);
        if (returned > 0 && settled <= 0.005)
          await query
            .updateTable(table)
            .set({ paymentStatus: 'unpaid' })
            .where('id', '=', id)
            .execute();
      }
    }
  },

  async down() {
    // Nothing to undo: "partly paid" was wrong for these invoices.
  },
});

export default migration;
