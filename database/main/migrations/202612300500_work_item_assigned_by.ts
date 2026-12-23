import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/** Who gave a piece of work to its assignee, for "Người giao" in the work list (assignment.md). */
const migration: MigrationDefinition = defineMigration({
  name: '202612300500_work_item_assigned_by',

  async up({ builder }) {
    await builder.alterCollection('workItems', (c) => {
      c.string('assignedById', { length: 64 }).nullable();
    });
  },

  async down({ builder }) {
    await builder.alterCollection('workItems', (c) => {
      c.dropFields('assignedById');
    });
  },
});

export default migration;
