import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * An Asset Value Adjustment makes a journal entry when it is approved, as `asset_value_adjustment.py` does
 * (`make_asset_revaluation_entry`, :170; `journal_entry` is set on the document, and `cancel_asset_revaluation_entry`, :257, cancels it
 * with the adjustment). Until now the adjustment posted its own ledger lines and had no entry; it was the one document of the asset
 * phase that kept the person from needing a journal-entry permission, and the owner ordered the ERPNext way (2026-11-30).
 *
 * One new column, `assetValueAdjustments.journalEntry` (the id of the entry, at most 64 characters, empty until the approval). No row
 * is changed: the dev database holds no approved adjustment (all are cancelled), so no ledger line is left without its reversal.
 *
 * Self-contained. `down` drops the column.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302840_accounting_asset_adjustment_journal_entry',
  async up({ builder }) {
    await builder.alterCollection('assetValueAdjustments', (c) => {
      c.string('journalEntry', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('assetValueAdjustments', (c) => {
      c.dropFields('journalEntry');
    });
  },
});

export default migration;
