import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `excelTasks.dispatchedAt`: when a waiting task (an export, a confirmed import, an undo) was handed to the jobs
 * service. Null while it waits to be handed over. A request answered from its submission receipt hands over a task the
 * first request left waiting (its hand-over failed after the commit), and only then: the column is claimed with a
 * conditional update before the hand-over, so two retries never queue the same task twice
 * (`.agents/rules/import-export.md`, "Submission keys").
 *
 * Rows that exist when this runs were handed over by the code before it, so they are marked handed over now.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611231000_excel_task_dispatched',
  async up({ builder, query }) {
    await builder.alterCollection('excelTasks', (c) => {
      c.datetimeTz('dispatchedAt').nullable();
    });
    await query
      .updateTable('excelTasks')
      .set({ dispatchedAt: new Date() })
      .where('dispatchedAt', 'is', null)
      .execute();
  },
  async down({ builder }) {
    await builder.alterCollection('excelTasks', (c) => {
      c.dropFields('dispatchedAt');
    });
  },
});

export default migration;
