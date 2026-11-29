import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * B19 follow-up to `202611300600_accounting_deferred` (which dev had already run, so it is not edited): `deferredBookings.mode` is
 * `ledger` when the period went straight into the ledger and `journal` when a journal entry was made (or is being made) for it. A
 * `journal` marker with no `journalEntryId` is a claim whose journal is not made yet; its amount counts as booked.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611300610_accounting_deferred_mode',
  async up({ builder }) {
    await builder.alterCollection('deferredBookings', (c) => {
      c.string('mode', { length: 8 }).notNull().defaultTo('ledger');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('deferredBookings', (c) => {
      c.dropFields('mode');
    });
  },
});

export default migration;
