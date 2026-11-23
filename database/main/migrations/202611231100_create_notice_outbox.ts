import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The notice outbox (docs/design/perf-background.md, B1; `.agents/rules/notifications.md`, "The outbox"): the notices
 * an approval step, a work change or a comment owes are written here in the business transaction, at most 200 to a
 * row, and sent by a job after the commit; the sweep takes again a row whose job never ran.
 *
 * - `source`: who wrote it and whose notifier sends it (`approval`, `assignment`, `comment`).
 * - `scope`: what the notices are about (`approval:run:<id>`, `work:<item>`, `comment:<id>`), so the approval resend
 *   sweep leaves alone a run whose notices are still on their way.
 * - `notices`: JSON text, a list of the source's notice specs, each with its idempotency `key`.
 * - `status`: `pending`, `done`, or `failed` after 20 attempts or 3 abandoned claims.
 * - `attempts`, `leaseUntil`, `leaseToken`: the lease a job takes with a conditional update, so two processes never
 *   send one row at once; renewed while it sends; after a failure `leaseUntil` is when it may be tried again.
 * - `abandoned`: claims whose process died before finishing (their token was still there at the next claim).
 * - `doneAt`: when it was done or given up; done rows are deleted after 7 days, failed ones after 30.
 * - `(status, createdAt)` serves the sweep; `(status, doneAt)` the cleanup; `(scope, status)` the resend sweep's
 *   check.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611231100_create_notice_outbox',
  async up({ builder }) {
    await builder.createCollection('noticeOutbox', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('source', { length: 32 }).notNull();
      c.string('scope', { length: 255 }).notNull();
      c.text('notices').notNull();
      c.string('status', { length: 16 }).notNull();
      c.integer('attempts').notNull();
      c.integer('abandoned').notNull();
      c.datetimeTz('leaseUntil').nullable();
      c.string('leaseToken', { length: 64 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('doneAt').nullable();
      c.primary('id', { name: 'pk_notice_outbox' });
      c.index(['status', 'createdAt'], { name: 'ix_notice_outbox_status' });
      c.index(['status', 'doneAt'], { name: 'ix_notice_outbox_done' });
      c.index(['scope', 'status'], { name: 'ix_notice_outbox_scope' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('noticeOutbox');
  },
});
export default migration;
