import { randomUUID } from 'node:crypto';

import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Files belong to comments, and the "Tệp đính kèm" tab is gone (chủ dự án 2026-12-22, bình luận và nhật ký).
 *
 * - `recordAttachments.commentId`: the comment a file is part of (null while it waits to be sent, or for the picture of
 *   an item); `thumbKey`, `width`, `height`, `duration` of pictures and videos.
 * - `recordComments.replyToId` (the comment answered) and `editedAt` ("đã sửa").
 * - Every file attached to a record before becomes a file of a comment with no words, written by whoever uploaded it at
 *   the time they did. Nobody is told. A file that is an item's picture stays the picture (as `itemImage`) and the
 *   comment holds a second row on the same stored object.
 * - A document's trail also shows what was done below it (an order: its delivery notes, invoices, receipts), so the
 *   approvals and cancellations recorded before are linked to the documents they came from.
 *
 * `down` removes the comments made here and their second rows, gives the pictures their old type back and drops the
 * columns. The links it added to the trail stay: they are only extra places a row is listed.
 *
 * Self-contained: every name is written out here.
 */
const FILES = 'recordAttachments';
const COMMENTS = 'recordComments';
const MIGRATED = 'migrated-';
const PICTURE = 'itemImage';
const BATCH = 500;

interface FileRow {
  id: string;
  disk: string;
  key: string;
  filename: string;
  ext: string;
  mimeType: string;
  size: number | string;
  createdAt: Date | string;
  updatedAt: Date | string;
  type: string;
  recordId: string;
  uploadedById: string;
}

interface EventRow {
  id: string;
  occurredAt: Date | string;
  objectType: string;
  objectId: string;
  action: string;
  changes: unknown;
}

function reaches(event: EventRow): boolean {
  if (event.action === 'record.cancel') return true;
  let changes = event.changes;
  if (typeof changes === 'string') {
    try {
      changes = JSON.parse(changes) as unknown;
    } catch {
      return false;
    }
  }
  const status = (changes as { fields?: { status?: { to?: unknown } } } | null)
    ?.fields?.status?.to;
  return status === 'approved';
}

const migration: MigrationDefinition = defineMigration({
  name: '202612300300_comment_files',

  async up({ builder, query }) {
    await builder.alterCollection(FILES, (c) => {
      c.string('commentId', { length: 64 }).nullable();
      c.text('thumbKey').nullable();
      c.integer('width').nullable();
      c.integer('height').nullable();
      c.integer('duration').nullable();
      c.index(['type', 'recordId', 'commentId'], {
        name: 'ix_record_attachments_comment',
      });
    });
    await builder.alterCollection(COMMENTS, (c) => {
      c.string('replyToId', { length: 64 }).nullable();
      c.datetimeTz('editedAt').nullable();
    });

    // Old files, a batch at a time; a handled file has a comment, so the next batch never reads it again.
    for (;;) {
      const files = await query
        .selectFrom(FILES)
        .select([
          'id',
          'disk',
          'key',
          'filename',
          'ext',
          'mimeType',
          'size',
          'createdAt',
          'updatedAt',
          'type',
          'recordId',
          'uploadedById',
        ])
        .where('commentId', 'is', null)
        .where('type', '!=', PICTURE)
        .orderBy('id', 'asc')
        .limit(BATCH)
        .execute<FileRow>();
      if (!files.length) break;
      const pictures = new Set(
        (
          await query
            .selectFrom('items')
            .select(['imageFileId'])
            .where(
              'imageFileId',
              'in',
              files.map((file) => file.id),
            )
            .execute<{ imageFileId: string }>()
        ).map((item) => item.imageFileId),
      );
      for (const file of files) {
        const commentId = `${MIGRATED}${randomUUID()}`;
        const at = new Date(file.createdAt);
        await query
          .insertInto(COMMENTS)
          .values({
            id: commentId,
            type: file.type,
            recordId: file.recordId,
            authorId: file.uploadedById,
            body: '',
            mentions: null,
            createdAt: at,
            updatedAt: at,
            deletedAt: null,
          })
          .execute();
        if (pictures.has(file.id)) {
          await query
            .updateTable(FILES)
            .set({ type: PICTURE })
            .where('id', '=', file.id)
            .execute();
          await query
            .insertInto(FILES)
            .values({
              ...file,
              id: randomUUID(),
              createdAt: at,
              updatedAt: new Date(file.updatedAt),
              commentId,
            })
            .execute();
        } else
          await query
            .updateTable(FILES)
            .set({ commentId })
            .where('id', '=', file.id)
            .execute();
      }
    }

    let after = '';
    for (;;) {
      const events = await query
        .selectFrom('auditEvents')
        .select([
          'id',
          'occurredAt',
          'objectType',
          'objectId',
          'action',
          'changes',
        ])
        .where('action', 'in', ['record.transition', 'record.cancel'])
        .where('id', '>', after)
        .orderBy('id', 'asc')
        .limit(BATCH)
        .execute<EventRow>();
      if (!events.length) break;
      after = events.at(-1)!.id;
      const counted = events.filter(reaches);
      if (!counted.length) continue;
      const paid = counted.filter(
        (event) => event.objectType === 'paymentEntry',
      );
      const references = paid.length
        ? await query
            .selectFrom('paymentEntryReferences')
            .select(['documentId', 'referenceDoctype', 'referenceName'])
            .where(
              'documentId',
              'in',
              paid.map((event) => event.objectId),
            )
            .execute<{
              documentId: string;
              referenceDoctype: string;
              referenceName: string;
            }>()
        : [];
      // What each payment pays, then the sources of every document and of what it pays.
      const paidKeys = references.map(
        (row) => `${row.referenceDoctype}:${row.referenceName}`,
      );
      const chain = await query
        .selectFrom('docChainClosure')
        .select(['ancestorKey', 'descendantKey'])
        .where('descendantKey', 'in', [
          ...counted.map((event) => `${event.objectType}:${event.objectId}`),
          ...paidKeys,
        ])
        .execute<{ ancestorKey: string; descendantKey: string }>();
      const known = new Set(
        (
          await query
            .selectFrom('auditLinks')
            .select(['objectType', 'objectId', 'eventId'])
            .where(
              'eventId',
              'in',
              counted.map((event) => event.id),
            )
            .execute<{
              objectType: string;
              objectId: string;
              eventId: string;
            }>()
        ).map((link) => `${link.eventId}|${link.objectType}:${link.objectId}`),
      );
      const links = counted.flatMap((event) => {
        const own = `${event.objectType}:${event.objectId}`;
        const from = [
          own,
          ...(event.objectType === 'paymentEntry'
            ? references
                .filter((row) => row.documentId === event.objectId)
                .map((row) => `${row.referenceDoctype}:${row.referenceName}`)
            : []),
        ];
        const targets = [
          ...from.slice(1),
          ...chain
            .filter((row) => from.includes(row.descendantKey))
            .map((row) => row.ancestorKey),
        ].filter((target) => target !== own);
        return targets.flatMap((target) => {
          const at = target.indexOf(':');
          const objectType = target.slice(0, at);
          const objectId = target.slice(at + 1);
          const key = `${event.id}|${target}`;
          if (!objectType || !objectId || known.has(key)) return [];
          known.add(key);
          return [
            {
              objectType,
              objectId,
              eventId: event.id,
              occurredAt: new Date(event.occurredAt),
            },
          ];
        });
      });
      if (links.length)
        await query.insertInto('auditLinks').values(links).execute();
    }
  },

  async down({ builder, query }) {
    for (;;) {
      const rows = await query
        .selectFrom(FILES)
        .select(['id', 'key', 'commentId'])
        .where('commentId', 'like', `${MIGRATED}%`)
        .orderBy('id', 'asc')
        .limit(BATCH)
        .execute<{ id: string; key: string; commentId: string }>();
      if (!rows.length) break;
      for (const row of rows) {
        const picture = await query
          .selectFrom(FILES)
          .select(['id'])
          .where('key', '=', row.key)
          .where('type', '=', PICTURE)
          .where('id', '!=', row.id)
          .executeTakeFirst<{ id: string }>();
        if (picture) {
          await query.deleteFrom(FILES).where('id', '=', row.id).execute();
          await query
            .updateTable(FILES)
            .set({ type: 'item' })
            .where('id', '=', picture.id)
            .execute();
        } else
          await query
            .updateTable(FILES)
            .set({ commentId: null })
            .where('id', '=', row.id)
            .execute();
      }
    }
    await query.deleteFrom(COMMENTS).where('id', 'like', `${MIGRATED}%`).execute();
    await builder.alterCollection(COMMENTS, (c) => {
      c.dropFields('replyToId', 'editedAt');
    });
    await builder.alterCollection(FILES, (c) => {
      c.dropIndex('ix_record_attachments_comment');
      c.dropFields('commentId', 'thumbKey', 'width', 'height', 'duration');
    });
  },
});

export default migration;
