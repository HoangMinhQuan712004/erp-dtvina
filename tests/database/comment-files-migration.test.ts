import path from 'node:path';
import {
  createMigrator,
  type DatabaseConnection,
  type MigrationSource,
} from '@nocobase/db';
import {
  createTestDatabase,
  inspectCollection,
} from '@nocobase/app-testing/server';
import { expect, test } from 'vitest';

const plugin = (name: string): MigrationSource => ({
  packageName: `@nocobase/${name}`,
  directory: path.resolve(
    import.meta.dirname,
    `../../node_modules/@nocobase/${name}/dist/database/migrations`,
  ),
});

const sources: readonly MigrationSource[] = [
  plugin('app-plugin-authorization'),
  plugin('app-plugin-authz-restriction-rules'),
  {
    packageName: 'comment-files-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const PREVIOUS = '202612300200_item_reorder_max_level';
const NAME = '202612300300_comment_files';
const LAST = '202612300400_drop_terms_copy_files';
const AT = new Date('2026-12-01T03:00:00.000Z');

const file = (id: string, type: string, recordId: string) => ({
  id,
  disk: 'local',
  key: `record-attachments/${id}.png`,
  filename: `${id}.png`,
  ext: 'png',
  mimeType: 'image/png',
  size: 3,
  createdAt: AT,
  updatedAt: AT,
  type,
  recordId,
  uploadedById: 'u1',
});

/** A row of `items` with a value in every column that may not be empty. */
async function item(
  connection: DatabaseConnection,
  id: string,
  imageFileId: string,
): Promise<void> {
  const collection = await inspectCollection(connection, 'items');
  const values: Record<string, unknown> = { id, imageFileId };
  for (const [name, field] of Object.entries(collection!.fields)) {
    if (field.nullable !== false || name in values) continue;
    values[name] = /bool/iu.test(field.type)
      ? false
      : /int|decimal|float|double/iu.test(field.type)
        ? 1
        : /date|time/iu.test(field.type)
          ? AT
          : id;
  }
  await connection.query.insertInto('items').values(values).execute();
}

const files = (connection: DatabaseConnection) =>
  connection.query
    .selectFrom('recordAttachments')
    .select(['id', 'type', 'recordId', 'commentId', 'key'])
    .orderBy('key', 'asc')
    .orderBy('type', 'asc')
    .execute<{
      id: string;
      type: string;
      recordId: string;
      commentId: string | null;
      key: string;
    }>();

test(`${NAME}: every old file becomes a comment file, a picture stays the picture, and it rolls back`, async () => {
  const testDatabase = await createTestDatabase();
  try {
    const { database, connection } = testDatabase;
    const migrator = createMigrator({ database, sources });
    await migrator.upTo(PREVIOUS);
    await connection.query
      .insertInto('recordAttachments')
      .values([file('a-plain', 'salesOrder', 'o1'), file('b-pic', 'item', 'i1')])
      .execute();
    await item(connection, 'i1', 'b-pic');

    await migrator.upTo(NAME);
    const comments = await connection.query
      .selectFrom('recordComments')
      .select(['id', 'recordId', 'authorId', 'body', 'createdAt'])
      .execute<{
        id: string;
        recordId: string;
        authorId: string;
        body: string;
        createdAt: Date | string;
      }>();
    expect(comments.map((row) => row.recordId).sort()).toEqual(['i1', 'o1']);
    for (const row of comments) {
      expect([row.authorId, row.body]).toEqual(['u1', '']);
      expect(new Date(row.createdAt).getTime()).toBe(AT.getTime());
    }
    const after = await files(connection);
    // The picture: its row stays the item's picture, and a second row on the same object is the comment's.
    expect(after).toHaveLength(3);
    expect(after.find((row) => row.id === 'b-pic')).toMatchObject({
      type: 'itemImage',
      commentId: null,
    });
    const copy = after.find((row) => row.type === 'item')!;
    expect(copy.key).toBe('record-attachments/b-pic.png');
    expect(copy.commentId).not.toBeNull();
    expect(after.find((row) => row.id === 'a-plain')!.commentId).not.toBeNull();

    await migrator.upTo(LAST);
    expect(
      Object.keys(
        (await inspectCollection(connection, 'termsAndConditions'))!.fields,
      ),
    ).not.toContain('copyAttachmentsToTransaction');

    expect((await migrator.rollback()).rolledBack).toEqual([LAST]);
    expect((await migrator.rollback()).rolledBack).toEqual([NAME]);
    connection.collections.invalidate();
    const back = await connection.query
      .selectFrom('recordAttachments')
      .select(['id', 'type'])
      .orderBy('id', 'asc')
      .execute<{ id: string; type: string }>();
    expect(back).toEqual([
      { id: 'a-plain', type: 'salesOrder' },
      { id: 'b-pic', type: 'item' },
    ]);
    expect(
      await connection.query.selectFrom('recordComments').select(['id']).execute(),
    ).toEqual([]);
    expect(
      Object.keys(
        (await inspectCollection(connection, 'recordAttachments'))!.fields,
      ),
    ).not.toContain('commentId');
    await migrator.upTo(LAST);
    connection.collections.invalidate();
    expect((await connection.collections.diagnose()).issues).toEqual([]);
  } finally {
    await testDatabase.destroy();
  }
});
