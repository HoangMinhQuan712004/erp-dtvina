import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The document process (docs/design/process.md; build-plan.md, phase 8).
 *
 * - `lifecycleTransitions` and `lifecycleEffectRuns`: the two collections `@nocobase/lifecycle`'s Repository store
 *   reads and writes (its `LIFECYCLE_COLLECTIONS`), with the columns and unique indexes that store requires. The log
 *   is every step of every document; the runs are the follow-up actions a step owes, which the run history lists.
 * - `processParameterVersions`: every saved version of a type's parameters. A version is never changed; a document
 *   keeps the id of the version it was created under (`paramVersionId`), so a later change does not change its rules.
 *
 * The columns a document type's own table needs for its process (`statusChangedAt`, `processDefinition`, one
 * `progress<Part>` per part) belong to that type's migration (`.agents/rules/process.md`).
 *
 * Written out here, never imported, since the tables change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211800_create_process',
  async up({ builder }) {
    await builder.createCollection('lifecycleTransitions', (c) => {
      c.bigInt('id').primary().autoIncrement().notNull();
      c.string('lifecycle', { length: 100 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      c.string('transition', { length: 64 }).notNull();
      c.string('from', { length: 32 }).nullable();
      c.string('to', { length: 32 }).notNull();
      c.string('actorId', { length: 64 }).notNull();
      c.json('input').notNull();
      c.datetimeTz('at').notNull();
      c.integer('version').notNull();
      c.string('requestId', { length: 200 }).nullable();
      // The request id, or `$v:<version>` without one; the store's replay key.
      c.string('requestKey', { length: 220 }).notNull();
      c.unique(['lifecycle', 'recordId', 'version'], {
        name: 'uq_lifecycle_transitions_version',
      });
      c.unique(['lifecycle', 'recordId', 'requestKey'], {
        name: 'uq_lifecycle_transitions_request',
      });
    });
    await builder.createCollection('lifecycleEffectRuns', (c) => {
      c.bigInt('id').primary().autoIncrement().notNull();
      c.bigInt('transitionId').notNull();
      c.string('lifecycle', { length: 100 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      c.string('effect', { length: 150 }).notNull();
      c.boolean('stayBound').notNull();
      // queued, running, succeeded, failed, dead or cancelled.
      c.string('status', { length: 16 }).notNull();
      c.integer('attempts').notNull();
      c.integer('maxAttempts').notNull();
      c.json('result').nullable();
      c.text('error').nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.datetimeTz('claimedAt').nullable();
      c.datetimeTz('runAfter').nullable();
      c.json('continuation').nullable();
      c.datetimeTz('continuationDueAt').nullable();
      c.datetimeTz('continuationAbandonedAt').nullable();
      // The sweep and the run history: runs by status; one document's runs.
      c.index(['status', 'id'], { name: 'ix_lifecycle_effect_runs_status' });
      c.index(['lifecycle', 'recordId', 'id'], {
        name: 'ix_lifecycle_effect_runs_record',
      });
      c.index(['continuationDueAt'], {
        name: 'ix_lifecycle_effect_runs_continuation',
      });
      c.index(['continuationAbandonedAt'], {
        name: 'ix_lifecycle_effect_runs_abandoned',
      });
    });
    await builder.createCollection('processParameterVersions', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('type', { length: 48 }).notNull();
      // 1, 2, 3… per type.
      c.integer('version').notNull();
      // Every declared parameter of the type, as saved.
      c.json('values').notNull();
      c.string('savedById', { length: 64 }).nullable();
      c.datetime('savedAt').notNull();
      c.primary('id', { name: 'pk_process_parameter_versions' });
      c.unique(['type', 'version'], {
        name: 'uq_process_parameter_versions',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('processParameterVersions');
    await builder.dropCollection('lifecycleEffectRuns');
    await builder.dropCollection('lifecycleTransitions');
  },
});
export default migration;
