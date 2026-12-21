import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Chạy thử qt-mold mục 2: a finished good kept by batch with a shelf life needs the dates of the batch the manufacture entry
 * makes (a purchase receipt line already has them: `manufacturingDate`, `expiryDate`). Two nullable dates on the head of
 * `manufactureEntries`; the entry's one finished-good line is its head, so the head carries them.
 *
 * Self-contained: the fields are written out here, never imported from the type declarations.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612290200_manufacturing_entry_batch_dates',
  async up({ builder }) {
    await builder.alterCollection('manufactureEntries', (c) => {
      c.date('manufacturingDate').nullable();
      c.date('expiryDate').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('manufactureEntries', (c) => {
      c.dropFields('manufacturingDate', 'expiryDate');
    });
  },
});

export default migration;
