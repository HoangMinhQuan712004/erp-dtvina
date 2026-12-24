import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The mark of a record's typed content (`server/documents/content-mark.ts`): a save says which content it was typed over,
 * and is refused when somebody else has saved since. Kept apart from the record, so that what the machine writes on a
 * document (delivered and paid figures, status) never stands in the way of the person editing it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612301600_document_revisions',

  async up({ builder }) {
    await builder.createCollection('documentRevisions', (c) => {
      c.string('docType', { length: 64 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      c.string('mark', { length: 64 }).notNull();
      c.string('updatedById', { length: 64 }).notNull();
      c.datetimeTz('updatedAt').notNull();
      c.primary(['docType', 'recordId'], { name: 'pk_document_revisions' });
    });
  },

  async down({ builder }) {
    await builder.dropCollection('documentRevisions');
  },
});

export default migration;
