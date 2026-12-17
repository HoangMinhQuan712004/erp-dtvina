import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The payment ledger parts from the general ledger (docs/design/mua-hang-fields/dot-2-hoa-don-va-tra-tien.md 2): a posting
 * line may be for one book only. Both marks are false on every row written before.
 *
 * - `glEntries.outsideSubledger`: a payable line of the general ledger that the payment ledger does not hold (the goods of
 *   an invoice arriving, or entered at the end of a month as goods in transit).
 * - `paymentLedgerEntries.outsideGl`: a debt the payment ledger holds that the general ledger does not (yet).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180200_subledger_split',
  async up({ builder }) {
    await builder.alterCollection('glEntries', (c) => {
      c.boolean('outsideSubledger').notNull().defaultTo(false);
    });
    await builder.alterCollection('paymentLedgerEntries', (c) => {
      c.boolean('outsideGl').notNull().defaultTo(false);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('paymentLedgerEntries', (c) => {
      c.dropFields('outsideGl');
    });
    await builder.alterCollection('glEntries', (c) => {
      c.dropFields('outsideSubledger');
    });
  },
});

export default migration;
