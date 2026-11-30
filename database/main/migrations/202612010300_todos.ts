import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * ToDo (frappe/desk/doctype/todo/todo.json), the list behind Assign To (frappe/desk/form/assign_to.py). Kept: `status` (open, closed,
 * cancelled), `priority` (high, medium, low), `date` (here `dueDate`, "Complete By"), `description`, `reference_type` and
 * `reference_name` (the record the person is given), `allocated_to` and `assigned_by`. Not kept: `color`, `role`, `sender`,
 * `assignment_rule`, `assigned_by_full_name` (the name is read from the person) and the free ToDo with no reference.
 *
 * Self-contained: every column is written out. `down` drops the table and nothing else.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612010300_todos',
  async up({ builder }) {
    await builder.createCollection('todos', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('status', { length: 16 }).notNull().defaultTo('open');
      c.string('priority', { length: 16 }).notNull().defaultTo('medium');
      c.date('dueDate').nullable();
      c.text('description').notNull();
      c.string('referenceType', { length: 48 }).notNull();
      c.string('referenceName', { length: 64 }).notNull();
      c.string('allocatedTo', { length: 64 }).notNull();
      c.string('assignedBy', { length: 64 }).nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_todos' });
      c.index(['referenceType', 'referenceName', 'status'], {
        name: 'ix_todos_reference',
      });
      c.index(['allocatedTo', 'status', 'dueDate'], {
        name: 'ix_todos_allocated',
      });
      c.index(['assignedBy', 'status'], { name: 'ix_todos_assigned_by' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('todos');
  },
});

export default migration;
