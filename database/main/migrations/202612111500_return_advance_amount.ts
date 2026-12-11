import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `advanceRateReturned` on both invoices (docs/design/nhap-khau.md, 9.1): how much of a return, in its currency, went beyond
 * what the returned invoice still owed and so was booked at the rate of the money paid in advance. It depends on what was owed
 * on the day the return was posted, so it is kept for the ledger to be made again the same way. Written by the server only.
 *
 * `down` drops the two columns.
 */
const COLLECTIONS = ['salesInvoices', 'purchaseInvoices'] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612111500_return_advance_amount',
  async up({ builder }) {
    for (const name of COLLECTIONS)
      await builder.alterCollection(name, (c) => {
        c.decimal('advanceRateReturned', { precision: 21, scale: 9 }).nullable();
      });
  },
  async down({ builder }) {
    for (const name of COLLECTIONS)
      await builder.alterCollection(name, (c) => {
        c.dropFields('advanceRateReturned');
      });
  },
});

export default migration;
