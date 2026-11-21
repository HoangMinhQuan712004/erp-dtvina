import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'record-attachments-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// Record attachments (record-page.md, block 7): the File Repository columns plus the record and the uploader.
describeMigration('202611221100_create_record_attachments', {
  sources,
  up: async ({ connection, expectCollection }) => {
    const collection = expectCollection('recordAttachments');
    expect((await collection.toExist()).primaryKey).toEqual(['id']);
    await collection.toHaveIndex(['type', 'recordId', 'createdAt']);
    for (const [name, type] of [
      ['disk', 'string'],
      ['key', 'text'],
      ['filename', 'text'],
      ['ext', 'string'],
      ['mimeType', 'string'],
      ['size', 'bigInt'],
      ['type', 'string'],
      ['recordId', 'string'],
      ['uploadedById', 'string'],
    ] as const)
      await collection.toHaveField(name, { type, nullable: false });
    const id = randomUUID();
    const now = new Date();
    await connection.query
      .insertInto('recordAttachments')
      .values({
        id,
        disk: 'local',
        key: `record-attachments/${id}.txt`,
        filename: 'a.txt',
        ext: 'txt',
        mimeType: 'text/plain',
        size: 3,
        createdAt: now,
        updatedAt: now,
        type: 'A',
        recordId: 'r1',
        uploadedById: 'u1',
      })
      .execute();
    const rows = await connection.query
      .selectFrom('recordAttachments')
      .select(['id', 'type', 'recordId'])
      .where('type', '=', 'A')
      .where('recordId', '=', 'r1')
      .execute<{ id: string }>();
    expect(rows.map((row) => row.id)).toEqual([id]);
    // `up` runs again after `down`: leave the table as it was found.
    await connection.query
      .deleteFrom('recordAttachments')
      .where('id', '=', id)
      .execute();
  },
  down: async ({ expectCollection }) => {
    await expectCollection('recordAttachments').not.toExist();
  },
});
