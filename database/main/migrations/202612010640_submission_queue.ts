import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Frappe's Submission Queue (`core/doctype/submission_queue/submission_queue.json`), for the entries ERPNext submits or cancels in
 * the background (`journal_entry.py:216-234`, more than 100 lines): one row for each request, with the document it is about, the action,
 * who asked, its state (`queued`, `finished`, `failed`), the error of a failed one and when it ended. Written out here, never
 * imported. `identity` keeps who asked (the principal and its subjects) so that the job in another process runs as that person.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612010640_submission_queue',
  async up({ builder }) {
    await builder.createCollection('submissionQueues', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('refType', { length: 64 }).notNull();
      c.string('refId', { length: 64 }).notNull();
      // The number of the document, kept so that the notice can name it without reading it again.
      c.string('refLabel', { length: 255 }).nullable();
      // submit | cancel
      c.string('action', { length: 16 }).notNull();
      // queued | finished | failed
      c.string('status', { length: 16 }).notNull();
      c.string('enqueuedById', { length: 64 }).notNull();
      c.string('enqueuedByName', { length: 255 }).nullable();
      c.json('identity').nullable();
      c.text('exception').nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('endedAt').nullable();
      c.primary('id', { name: 'pk_submission_queues' });
      c.index(['refType', 'refId', 'status'], { name: 'ix_submission_queues_ref' });
      c.index(['createdAt'], { name: 'ix_submission_queues_created' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('submissionQueues');
  },
});

export default migration;
