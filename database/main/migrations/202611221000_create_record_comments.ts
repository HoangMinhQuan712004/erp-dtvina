import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Comments on any record of a document type or catalog (docs/design/record-page.md, "Bình luận"; build-plan.md,
 * phase 11). One table for every type: the type key and the record id name the record, as the audit trail does.
 *
 * - `body` is plain text, at most 4 000 characters (the route checks it; `text` here so no dialect truncates).
 * - `mentions` is the `|id1|id2|` list of the people named with @, sorted and unique, the same form as the scope lists
 *   of documents (.agents/rules/documents.md), so "comments that mention me" is a plain `LIKE '%|id|%'`.
 * - `deletedAt`: a comment is deleted softly, so a mention notice never points at nothing; the page lists only rows
 *   without it.
 * - The index `(type, recordId, createdAt, id)` serves the page's newest-first keyset paging and its count.
 *
 * Written out here, never imported, since the table may change after this migration.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611221000_create_record_comments',
  async up({ builder }) {
    await builder.createCollection('recordComments', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('type', { length: 100 }).notNull();
      c.string('recordId', { length: 64 }).notNull();
      c.string('authorId', { length: 64 }).notNull();
      c.text('body').notNull();
      c.text('mentions').nullable();
      c.datetimeTz('createdAt').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.datetimeTz('deletedAt').nullable();
      c.primary('id', { name: 'pk_record_comments' });
      c.index(['type', 'recordId', 'createdAt', 'id'], {
        name: 'ix_record_comments_record',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('recordComments');
  },
});
export default migration;
