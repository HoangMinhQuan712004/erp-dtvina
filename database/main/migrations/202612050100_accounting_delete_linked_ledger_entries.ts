import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Accounts Settings `delete_linked_ledger_entries` (`accounts_settings.json`, a check, default 0: "Delete Accounting and Stock Ledger
 * entries on deletion of transaction"). `AccountsController.on_trash` reads it when a voucher is deleted: on, the voucher's general
 * ledger, payment ledger and advance ledger rows go with it; off, the cancelled rows stay. The row that exists reads the default, false.
 * Self-contained: the field is written out here, never imported from a declaration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612050100_accounting_delete_linked_ledger_entries',
  async up({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.boolean('deleteLinkedLedgerEntries').notNull().defaultTo(false);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('deleteLinkedLedgerEntries');
    });
  },
});

export default migration;
