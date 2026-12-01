import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Frappe's document lock of a queued submission (`model/document.py` `lock`, `unlock`, `unlock_document`, :2714-2740, :4340-4344): the
 * document is locked while its request is `queued`, until the job ends it, three hours pass (`DOCUMENT_LOCK_EXPIRY`) or somebody
 * unlocks it by hand. The lock is the `queued` row itself; "unlocked by hand" is what Frappe's `unlock_doc` does (the row stays `Queued`,
 * the lock file goes), so it is two nullable columns on the row: when, and by whom. Self-contained: both are written out here. `down`
 * drops them.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612011100_submission_queue_unlock',
  async up({ builder }) {
    await builder.alterCollection('submissionQueues', (c) => {
      c.datetimeTz('unlockedAt').nullable();
      c.string('unlockedById', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('submissionQueues', (c) => {
      c.dropFields('unlockedAt', 'unlockedById');
    });
  },
});
export default migration;
