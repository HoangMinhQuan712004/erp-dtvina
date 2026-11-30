import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The two fields of Frappe's Auto Repeat that name who the repeated document is given to (frappe/automation/doctype/auto_repeat/
 * auto_repeat.json): `assignee` (a Table MultiSelect of `Auto Repeat User`, here `autoRepeatAssignees`: one row, one `user`) and
 * `generate_separate_documents_for_each_assignee` (here `generateSeparateDocumentsForEachAssignee`). They need Assign To, which
 * came with `202612010300_todos`.
 *
 * Self-contained: every column is written out. `down` drops the table and the column and nothing else.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612010400_auto_repeat_assignee',
  async up({ builder }) {
    await builder.createCollection('autoRepeatAssignees', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('user', { length: 64 }).notNull();
      c.primary('id', { name: 'pk_auto_repeat_assignees' });
      c.index(['documentId'], { name: 'ix_auto_repeat_assignees_document' });
    });
    await builder.alterCollection('autoRepeats', (c) => {
      c.boolean('generateSeparateDocumentsForEachAssignee')
        .notNull()
        .defaultTo(false);
      c.hasMany('assignee', 'autoRepeatAssignees', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('autoRepeats', (c) => {
      c.dropFields('generateSeparateDocumentsForEachAssignee', 'assignee');
    });
    await builder.dropCollection('autoRepeatAssignees');
  },
});

export default migration;
