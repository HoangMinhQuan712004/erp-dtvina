import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The audit outbox (docs/design/decisions-summary.md #1, hardening 2026-11-22): the trail of an action a plugin
 * answers on its own route (sign-in, password, users, API keys, role assignments) cannot be written in the plugin's
 * transaction, so a row is noted here before the plugin runs and moved to `auditEvents` once it has answered. A row
 * still here after a crash or a failed write is moved by the sweep, with its outcome when it was recorded and as
 * "outcome unknown" otherwise.
 *
 * - `id` is the id the audit row will take, so moving a row twice writes it once.
 * - `provisional`: the row as known before the plugin ran (JSON text of an `auditEvents` row and its links).
 * - `final`: the rows as known after it answered (JSON text, a list), null until then.
 * - The index `(createdAt)` serves the sweep, which reads the oldest first.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611221200_create_audit_outbox',
  async up({ builder }) {
    await builder.createCollection('auditOutbox', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.text('provisional').notNull();
      c.text('final').nullable();
      c.datetimeTz('createdAt').notNull();
      c.primary('id', { name: 'pk_audit_outbox' });
      c.index(['createdAt'], { name: 'ix_audit_outbox_created' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('auditOutbox');
  },
});
export default migration;
