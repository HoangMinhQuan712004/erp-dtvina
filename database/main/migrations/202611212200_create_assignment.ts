import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Work assignment, "Phân việc" (docs/design/assignment.md; build-plan.md, phase 10).
 *
 * - `orgUnits` gains how a unit takes the work sent to it: `intakeMode` (`dispatch`, `direct`, `auto`, `pool`; null
 *   is `dispatch`), the person of `direct`, the rule of `auto` (`roundRobin`, `leastOpen`) and `intakeCursor`, the
 *   person round robin gave the last item to. The cursor is written under the unit row's lock and never raises the
 *   organisation's version: it is a position, not structure.
 * - `orgUnitDispatchers`: people who split a unit's queue besides its head and deputies.
 * - `orgUnitAutoAssignees`: who `auto` deals to, in this order; none means every active member.
 * - `workSteps`: per source type and execution part, whether the step makes work, where it is sent and its two
 *   deadlines in hours; `workStepVersions` keeps every saved version (an item keeps the version it was made under).
 * - `workItems`: one piece of work, "Lập B từ A-001" (or from some of its lines), its place and its state.
 *
 * Written out here, never imported, since the tables change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611212200_create_assignment',
  async up({ builder }) {
    await builder.alterCollection('orgUnits', (c) => {
      c.string('intakeMode', { length: 16 }).nullable();
      c.string('intakeAssigneeId', { length: 64 }).nullable();
      c.string('intakeAutoMode', { length: 16 }).nullable();
      c.string('intakeCursor', { length: 64 }).nullable();
    });
    await builder.createCollection('orgUnitDispatchers', (c) => {
      c.string('unitId', { length: 64 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.datetimeTz('createdAt').notNull();
      c.primary(['unitId', 'userId'], { name: 'pk_org_unit_dispatchers' });
      c.index(['userId'], { name: 'ix_org_unit_dispatchers_user' });
    });
    await builder.createCollection('orgUnitAutoAssignees', (c) => {
      c.string('unitId', { length: 64 }).notNull();
      c.string('userId', { length: 64 }).notNull();
      c.integer('sortOrder').notNull();
      c.datetimeTz('createdAt').notNull();
      c.primary(['unitId', 'userId'], { name: 'pk_org_unit_auto_assignees' });
    });
    await builder.createCollection('workSteps', (c) => {
      // `<sourceType>.<partKey>`.
      c.string('id', { length: 120 }).notNull();
      c.string('sourceType', { length: 48 }).notNull();
      c.string('partKey', { length: 32 }).notNull();
      c.string('targetType', { length: 48 }).notNull();
      c.boolean('enabled').notNull();
      // fixed (targetUnitId), field (targetField on the source), sourceUnit (the source's unitId).
      c.string('targetRule', { length: 16 }).notNull();
      c.string('targetUnitId', { length: 64 }).nullable();
      c.string('targetField', { length: 64 }).nullable();
      c.integer('dispatchDueHours').nullable();
      c.integer('workDueHours').nullable();
      c.integer('version').notNull();
      c.string('versionId', { length: 64 }).notNull();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetimeTz('updatedAt').notNull();
      c.primary('id', { name: 'pk_work_steps' });
      c.index(['sourceType'], { name: 'ix_work_steps_source' });
    });
    await builder.createCollection('workStepVersions', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('stepId', { length: 120 }).notNull();
      c.integer('version').notNull();
      c.json('definition').notNull();
      c.string('savedById', { length: 64 }).nullable();
      c.datetimeTz('savedAt').notNull();
      c.primary('id', { name: 'pk_work_step_versions' });
      c.unique(['stepId', 'version'], { name: 'uq_work_step_versions' });
    });
    await builder.createCollection('workItems', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('stepId', { length: 120 }).notNull();
      c.string('stepVersionId', { length: 64 }).notNull();
      c.string('sourceType', { length: 48 }).notNull();
      c.string('sourceId', { length: 64 }).notNull();
      // The source's number when the work was made, so lists need not read the source.
      c.string('sourceNumber', { length: 64 }).nullable();
      c.string('targetType', { length: 48 }).notNull();
      // The source line ids of this piece when it was split; null for the whole source.
      c.json('lineIds').nullable();
      // queued, assigned, done, cancelled.
      c.string('status', { length: 16 }).notNull();
      // How the queue it waits in is worked: dispatch (a dispatcher splits it) or pool (members claim it).
      c.string('queueKind', { length: 16 }).nullable();
      // The unit whose queue it is in, or that gave it to its assignee.
      c.string('holderUnitId', { length: 64 }).nullable();
      c.string('assigneeId', { length: 64 }).nullable();
      // `|id|id|`: every unit it went through while unfinished, down to the holder (the source's workUnits).
      c.text('unitPath').nullable();
      // Raised by every move; the notices of one move share it, so each is sent once.
      c.integer('seq').notNull();
      c.datetimeTz('arrivedAt').notNull();
      c.datetimeTz('assignedAt').nullable();
      // The deadline running now: dispatch while queued, work while assigned; and when its second stage comes.
      c.datetimeTz('dueAt').nullable();
      c.datetimeTz('escalateAt').nullable();
      c.datetimeTz('remindedAt').nullable();
      c.datetimeTz('escalatedAt').nullable();
      c.string('downstreamType', { length: 48 }).nullable();
      c.string('downstreamId', { length: 64 }).nullable();
      c.string('doneById', { length: 64 }).nullable();
      c.datetimeTz('doneAt').nullable();
      c.datetimeTz('cancelledAt').nullable();
      c.text('note').nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary('id', { name: 'pk_work_items' });
      // A unit's queue; a person's work and its count; the deadline sweep.
      c.index(['holderUnitId', 'status'], { name: 'ix_work_items_holder' });
      c.index(['assigneeId', 'status'], { name: 'ix_work_items_assignee' });
      c.index(['status', 'dueAt'], { name: 'ix_work_items_due' });
      c.index(['status', 'escalateAt'], { name: 'ix_work_items_escalate' });
      // The work of one source (cancel, the record page, "Tạo ▾"), and of one document below.
      c.index(['sourceType', 'sourceId'], { name: 'ix_work_items_source' });
      c.index(['downstreamType', 'downstreamId'], {
        name: 'ix_work_items_downstream',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('workItems');
    await builder.dropCollection('workStepVersions');
    await builder.dropCollection('workSteps');
    await builder.dropCollection('orgUnitAutoAssignees');
    await builder.dropCollection('orgUnitDispatchers');
    await builder.alterCollection('orgUnits', (c) => {
      c.dropFields(
        'intakeMode',
        'intakeAssigneeId',
        'intakeAutoMode',
        'intakeCursor',
      );
    });
  },
});
export default migration;
