import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Two filter indexes of the journal entry that 202611281100_accounting_journal_entry did not carry when the development
 * database applied it: `writeOffBasedOn` on the entries and `(isAdvance, documentId)` on the lines. That migration was edited
 * after it ran (the checksum drifted), so it was put back to the text that ran and the two indexes moved here, where every
 * database gets them exactly once.
 *
 * Self-contained: the names and columns are written out here. `down` drops exactly these two.
 */

const HEADER = 'journalEntries';
const LINES = 'journalEntryAccounts';
const HEADER_INDEX = 'ix_journal_entries_write_off_based_on';
const LINES_INDEX = 'ix_journal_entry_accounts_is_advance';

const migration: MigrationDefinition = defineMigration({
  name: '202611281110_accounting_journal_entry_indexes',
  async up({ builder }) {
    await builder.alterCollection(HEADER, (c) => {
      c.index(['writeOffBasedOn'], { name: HEADER_INDEX });
    });
    await builder.alterCollection(LINES, (c) => {
      c.index(['isAdvance', 'documentId'], { name: LINES_INDEX });
    });
  },
  async down({ builder }) {
    await builder.alterCollection(LINES, (c) => {
      c.dropIndex(LINES_INDEX);
    });
    await builder.alterCollection(HEADER, (c) => {
      c.dropIndex(HEADER_INDEX);
    });
  },
});
export default migration;
