import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Quy trình duyệt, "thời gian xử lý thực tế" (docs/design/vong-3-quy-trinh-danh-so.md): the step figures of ONE type read
 * its approval tasks of the last 30 days, newest first. The existing indexes lead with the assignee, the status or the
 * run, so this read would scan the whole table.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612121600_approval_tasks_type_created',
  async up({ builder }) {
    await builder.alterCollection('approvalTasks', (c) => {
      c.index(['type', 'createdAt'], {
        name: 'ix_approval_tasks_type_created',
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('approvalTasks', (c) => {
      c.dropIndex('ix_approval_tasks_type_created');
    });
  },
});
export default migration;
