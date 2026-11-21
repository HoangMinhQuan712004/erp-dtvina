import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The audit trail (docs/design/audit.md, "Dữ liệu"). Append-only: no route updates or deletes a row; only the
 * retention job removes rows past their group's retention, in batches, along the `occurredAt` index.
 *
 * Not partitioned by month: the Collection Builder has no partition DDL, and the four indexes of the design plus the
 * time, session and action indexes keep listing and batched retention fast on a million rows
 * (docs/design/build-decisions.md, phase 3).
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211000_create_audit',
  async up({ builder }) {
    await builder.createCollection('auditEvents', (collection) => {
      collection.string('id', { length: 32 }).notNull();
      collection.datetime('occurredAt').notNull();
      collection.string('category', { length: 16 }).notNull();
      collection.string('actorType', { length: 16 }).notNull();
      collection.string('actorId', { length: 64 }).nullable();
      collection.string('actorName', { length: 255 }).nullable();
      collection.string('onBehalfOfId', { length: 64 }).nullable();
      collection.string('onBehalfOfName', { length: 255 }).nullable();
      collection.string('action', { length: 64 }).notNull();
      collection.string('objectType', { length: 64 }).nullable();
      collection.string('objectId', { length: 64 }).nullable();
      collection.string('objectLabel', { length: 255 }).nullable();
      collection.json('changes').nullable();
      collection.string('result', { length: 16 }).notNull();
      collection.text('reason').nullable();
      collection.string('source', { length: 16 }).notNull();
      collection.string('ip', { length: 64 }).nullable();
      collection.text('userAgent').nullable();
      collection.string('deviceType', { length: 16 }).nullable();
      collection.string('os', { length: 64 }).nullable();
      collection.string('browser', { length: 64 }).nullable();
      collection.string('sessionId', { length: 64 }).nullable();
      collection.string('requestId', { length: 64 }).nullable();
      collection.string('importId', { length: 64 }).nullable();
      collection.primary('id', { name: 'pk_audit_events' });
      collection.index(['objectType', 'objectId', 'occurredAt'], {
        name: 'ix_audit_events_object',
      });
      collection.index(['actorId', 'occurredAt'], {
        name: 'ix_audit_events_actor',
      });
      collection.index(['category', 'occurredAt'], {
        name: 'ix_audit_events_category',
      });
      collection.index(['ip', 'occurredAt'], { name: 'ix_audit_events_ip' });
      // The two presets, failed sign-ins and refusals, and the action filter; with `result` in it a deep page stays an
      // index range instead of a scan of every sign-in (scripts/bench/audit-1m.sql).
      collection.index(['action', 'result', 'occurredAt'], {
        name: 'ix_audit_events_action',
      });
      collection.index(['occurredAt', 'id'], { name: 'ix_audit_events_time' });
      collection.index(['sessionId', 'occurredAt'], {
        name: 'ix_audit_events_session',
      });
    });
    await builder.createCollection('auditRetention', (collection) => {
      collection.string('category', { length: 16 }).notNull();
      collection.integer('days').nullable();
      collection.string('updatedById', { length: 64 }).nullable();
      collection.datetime('updatedAt').nullable();
      collection.primary('category', { name: 'pk_audit_retention' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('auditRetention');
    await builder.dropCollection('auditEvents');
  },
});
export default migration;
