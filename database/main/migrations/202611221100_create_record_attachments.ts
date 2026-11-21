import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The files attached to any record of a registered document type or catalog (docs/design/record-page.md, "Tệp đính
 * kèm"; build-plan.md, phase 11). A File Repository collection: the nine file columns the File plugin requires, spelled
 * out, plus which record the file belongs to and who uploaded it. Those three are stamped by the upload's Policy
 * defaults on the server, never sent by the browser. Listing a record's files reads (type, recordId) newest first.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611221100_create_record_attachments',
  async up({ builder }) {
    await builder.createCollection('recordAttachments', (c) => {
      c.uuid('id').notNull();
      c.string('disk', { length: 255 }).notNull();
      c.text('key').notNull();
      c.text('filename').notNull();
      c.string('ext', { length: 32 }).notNull();
      c.string('mimeType', { length: 255 }).notNull();
      c.bigInt('size').notNull();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      // The type key of the record (`A`, `salesOrder`…) and its id.
      c.string('type', { length: 100 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      c.string('uploadedById', { length: 64 }).notNull();
      c.primary('id', { name: 'pk_record_attachments' });
      c.index(['type', 'recordId', 'createdAt'], {
        name: 'ix_record_attachments_record',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('recordAttachments');
  },
});
export default migration;
