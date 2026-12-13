import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Quy trình duyệt, the figures of a type (docs/design/vong-3-quy-trinh-danh-so.md): how many of its documents wait, the
 * oldest of them, and how many ended in the last 30 days and how long they took. Both read the runs of ONE type by
 * status and by time, which the type-led unique key alone would scan whole.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612121500_approval_runs_type_status',
  async up({ builder }) {
    await builder.alterCollection('approvalRuns', (c) => {
      c.index(['type', 'status', 'submittedAt'], {
        name: 'ix_approval_runs_type_status_submitted',
      });
      c.index(['type', 'status', 'endedAt'], {
        name: 'ix_approval_runs_type_status_ended',
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('approvalRuns', (c) => {
      c.dropIndex('ix_approval_runs_type_status_ended');
      c.dropIndex('ix_approval_runs_type_status_submitted');
    });
  },
});
export default migration;
