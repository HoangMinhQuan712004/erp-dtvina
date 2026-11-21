import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The approval engine (docs/design/approval.md; build-plan.md, phase 9).
 *
 * - `approvalFlows`: the flows of each document type, in the order they are tried; exactly one default per type, last.
 * - `approvalFlowVersions`: every saved version of a flow, its levels and settings as JSON; never changed once saved.
 * - `approvalRuns`: one per Gửi duyệt (a "lần duyệt"), with the snapshot of the flow version and of the approvers of
 *   every level taken then, and the state of its levels as they run.
 * - `approvalTasks`: one per person and level of a run (a "việc duyệt"), plus the consultations, the steps added after
 *   someone and the transfers; with the reminder and deadline times the sweep reads.
 * - `approvalDelegations`: "từ A đến B, việc duyệt của tôi giao cho X".
 *
 * Written out here, never imported, since the tables change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611211900_create_approval',
  async up({ builder }) {
    await builder.createCollection('approvalFlows', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('type', { length: 48 }).notNull();
      c.string('title', { length: 200 }).notNull();
      // The order flows are tried in; the default is always last.
      c.integer('sort').notNull();
      c.boolean('isDefault').notNull();
      c.boolean('active').notNull();
      // The current version: its number and row.
      c.integer('version').notNull();
      c.string('versionId', { length: 64 }).notNull();
      c.string('createdById', { length: 64 }).nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary('id', { name: 'pk_approval_flows' });
      c.index(['type', 'sort'], { name: 'ix_approval_flows_type' });
    });
    await builder.createCollection('approvalFlowVersions', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('flowId', { length: 64 }).notNull();
      c.integer('version').notNull();
      c.string('title', { length: 200 }).notNull();
      // Conditions, levels, groups and their settings (server/approval/flow.ts).
      c.json('definition').notNull();
      c.string('savedById', { length: 64 }).nullable();
      c.datetimeTz('savedAt').notNull();
      c.primary('id', { name: 'pk_approval_flow_versions' });
      c.unique(['flowId', 'version'], {
        name: 'uq_approval_flow_versions',
      });
    });
    await builder.createCollection('approvalRuns', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('type', { length: 48 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      // 1, 2, 3… per document: each Gửi duyệt after a return is a new round.
      c.integer('round').notNull();
      // The document's number when submitted, so the Inbox lists without reading the document.
      c.string('number', { length: 64 }).nullable();
      c.string('flowId', { length: 64 }).nullable();
      c.string('flowVersionId', { length: 64 }).nullable();
      c.string('flowTitle', { length: 200 }).nullable();
      // The snapshot: every level with its settings, groups and approvers as taken at submit, and how far each got.
      c.json('state').notNull();
      // The level running now (index into state.levels); null once ended.
      c.integer('level').nullable();
      // running, approved, returned, rejected, withdrawn, cancelled.
      c.string('status', { length: 16 }).notNull();
      c.string('submitterId', { length: 64 }).notNull();
      c.datetimeTz('submittedAt').notNull();
      c.datetimeTz('endedAt').nullable();
      // The level that returned it to the submitter: where Gửi lại resumes when that level says so.
      c.integer('returnedLevel').nullable();
      // When the submitter was told it ended (returned or approved); the sweep sends what a crash left unsent.
      c.datetimeTz('notifiedAt').nullable();
      c.primary('id', { name: 'pk_approval_runs' });
      c.unique(['type', 'recordId', 'round'], {
        name: 'uq_approval_runs_round',
      });
      // "Tôi đã gửi" and the sweep's unsent endings.
      c.index(['submitterId', 'submittedAt'], {
        name: 'ix_approval_runs_submitter',
      });
      c.index(['status', 'notifiedAt'], { name: 'ix_approval_runs_status' });
    });
    await builder.createCollection('approvalTasks', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('runId', { length: 64 }).notNull();
      c.string('type', { length: 48 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      c.integer('level').notNull();
      // A level returned to and run again counts a new pass; its earlier tasks stay as history.
      c.integer('pass').notNull();
      c.string('assigneeId', { length: 64 }).notNull();
      // original, after, with, transfer, consult, escalate.
      c.string('kind', { length: 16 }).notNull();
      // The task an added step hangs on: the asker of a consultation, the person a step was added after.
      c.string('parentId', { length: 64 }).nullable();
      c.string('addedById', { length: 64 }).nullable();
      c.string('delegatedFromId', { length: 64 }).nullable();
      // pending, waiting, queued, approved, rejected, transferred, agreed, disagreed, notNeeded, cancelled.
      c.string('status', { length: 16 }).notNull();
      c.text('comment').nullable();
      // Decided by the system: previousLevel (approved at an earlier level), overdue.
      c.string('auto', { length: 16 }).nullable();
      c.datetimeTz('decidedAt').nullable();
      c.datetimeTz('dueAt').nullable();
      c.datetimeTz('remindAt').nullable();
      c.datetimeTz('remindedAt').nullable();
      c.datetimeTz('overdueHandledAt').nullable();
      c.datetimeTz('notifiedAt').nullable();
      c.datetimeTz('createdAt').notNull();
      c.primary('id', { name: 'pk_approval_tasks' });
      // The Inbox: a person's pending tasks and their count.
      c.index(['assigneeId', 'status'], { name: 'ix_approval_tasks_assignee' });
      // The sweep: deadlines, reminders and unsent notices.
      c.index(['status', 'dueAt'], { name: 'ix_approval_tasks_due' });
      c.index(['status', 'remindAt'], { name: 'ix_approval_tasks_remind' });
      c.index(['status', 'notifiedAt'], { name: 'ix_approval_tasks_notice' });
      c.index(['runId'], { name: 'ix_approval_tasks_run' });
    });
    await builder.createCollection('approvalDelegations', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('fromUserId', { length: 64 }).notNull();
      c.string('toUserId', { length: 64 }).notNull();
      c.datetimeTz('startsAt').notNull();
      c.datetimeTz('endsAt').notNull();
      // The document types it covers; null for every type.
      c.json('types').nullable();
      // Whether the tasks pending when it starts move too.
      c.boolean('moveExisting').notNull();
      c.string('createdById', { length: 64 }).notNull();
      c.datetimeTz('createdAt').notNull();
      // When it started: the pending tasks moved and X was told. The sweep starts those whose time came.
      c.datetimeTz('startedAt').nullable();
      c.datetimeTz('cancelledAt').nullable();
      c.primary('id', { name: 'pk_approval_delegations' });
      c.index(['fromUserId', 'endsAt'], { name: 'ix_approval_delegations_from' });
      c.index(['toUserId', 'endsAt'], { name: 'ix_approval_delegations_to' });
      c.index(['startedAt', 'startsAt'], {
        name: 'ix_approval_delegations_start',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('approvalDelegations');
    await builder.dropCollection('approvalTasks');
    await builder.dropCollection('approvalRuns');
    await builder.dropCollection('approvalFlowVersions');
    await builder.dropCollection('approvalFlows');
  },
});
export default migration;
