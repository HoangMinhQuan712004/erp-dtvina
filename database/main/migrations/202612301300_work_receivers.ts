import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Who receives the work of a module (assignment.md, "Nhận việc theo module"): one role per document type, set on the
 * role, with one of three ways of sharing it out. It replaces the unit a work step named; what units declared before is
 * not carried over.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612301300_work_receivers',

  async up({ builder }) {
    await builder.createCollection('workReceivers', (c) => {
      c.string('docType', { length: 64 }).notNull();
      c.string('roleKey', { length: 64 }).notNull();
      // dispatch (the heads share it out), pool (whoever is free), direct (always one person).
      c.string('mode', { length: 16 }).notNull();
      c.string('assigneeId', { length: 64 }).nullable();
      c.integer('version').notNull();
      c.string('updatedById', { length: 64 }).notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary(['docType'], { name: 'pk_work_receivers' });
      c.index(['roleKey'], { name: 'ix_work_receivers_role' });
    });
  },

  async down({ builder }) {
    await builder.dropCollection('workReceivers');
  },
});

export default migration;
