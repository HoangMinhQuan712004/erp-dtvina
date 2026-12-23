import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Operations joined in branches (storage/ui-workflow/qt-bo-o/de-bai-san-xuat.md, part 1): each operation row may name the
 * `sequence` numbers right before it. Null is data of before: the row waits for every smaller sequence. Old rows are not
 * rewritten.
 */
const TABLES = [
  'routingOperations',
  'bomOperations',
  'workOrderOperations',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612300900_manufacturing_operation_steps',

  async up({ builder }) {
    for (const table of TABLES)
      await builder.alterCollection(table, (c) => {
        c.string('previousSteps', { length: 500 }).nullable();
      });
  },

  async down({ builder }) {
    for (const table of TABLES)
      await builder.alterCollection(table, (c) => {
        c.dropFields('previousSteps');
      });
  },
});

export default migration;
