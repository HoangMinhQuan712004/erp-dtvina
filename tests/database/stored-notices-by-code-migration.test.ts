import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

const plugin = (name: string): MigrationSource => ({
  packageName: `@nocobase/${name}`,
  directory: path.resolve(
    import.meta.dirname,
    `../../node_modules/@nocobase/${name}/dist/database/migrations`,
  ),
});
const sources: readonly MigrationSource[] = [
  plugin('app-plugin-authorization'),
  plugin('app-plugin-notification'),
  plugin('app-plugin-notification-in-app'),
  {
    packageName: 'stored-notices-by-code-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const UNBALANCED =
  'Total Debit must be equal to Total Credit. The difference is 10.';
const now = new Date();
const queued = (id: string, exception: string | null) => ({
  id,
  refType: 'journalEntry',
  refId: `je-${id}`,
  action: 'submit',
  status: 'failed',
  enqueuedById: 'user-1',
  exception,
  createdAt: now,
});
const item = (id: string, title: string, body: string) => ({
  id,
  deliveryId: `d-${id}`,
  notificationId: `n-${id}`,
  userId: 'user-1',
  title,
  body,
  createdAt: now.toISOString(),
  updatedAt: now.toISOString(),
});

// A failed request keeps its error as a code and its facts, and an Inbox message names a type by its Vietnamese name: the rows the
// development database holds from before are rewritten when a pattern names them, and `down` gives the old text back.
describeMigration('202612020200_stored_notices_by_code', {
  sources,
  before: async ({ connection }) => {
    await connection.query
      .insertInto('submissionQueues')
      .values([queued('q1', UNBALANCED), queued('q2', 'Some other failure')])
      .execute();
    await connection.query
      .insertInto('notificationInAppItems')
      .values([
        item('i1', 'Lần nhập #8 đã xong: bankTransaction', 'Đã nhập xong.'),
        item(
          'i2',
          'Thông báo',
          'Ai đó nhắc đến bạn trong một bình luận về customer KH00001.',
        ),
      ])
      .execute();
  },
  up: async ({ connection }) => {
    const exceptions = await connection.query
      .selectFrom('submissionQueues')
      .select(['id', 'exception'])
      .execute<{ id: string; exception: string }>();
    const byId = Object.fromEntries(
      exceptions.map((row) => [row.id, row.exception]),
    );
    expect(JSON.parse(byId['q1']!)).toEqual({
      code: 'ACCOUNTING_JE_UNBALANCED',
      params: { difference: 10 },
      message: UNBALANCED,
    });
    // A text no pattern names stays as the text.
    expect(byId['q2']).toBe('Some other failure');
    const items = await connection.query
      .selectFrom('notificationInAppItems')
      .select(['id', 'title', 'body'])
      .execute<{ id: string; title: string; body: string }>();
    const bank = items.find((row) => row.id === 'i1');
    expect(bank?.title).toBe('Lần nhập #8 đã xong: Giao dịch ngân hàng');
    const mention = items.find((row) => row.id === 'i2');
    expect(mention?.body).toBe(
      'Ai đó nhắc đến bạn trong một bình luận về khách hàng KH00001.',
    );
  },
  down: async ({ connection }) => {
    const [first] = await connection.query
      .selectFrom('submissionQueues')
      .select(['exception'])
      .where('id', '=', 'q1')
      .execute<{ exception: string }>();
    expect(first?.exception).toBe(UNBALANCED);
    const [bank] = await connection.query
      .selectFrom('notificationInAppItems')
      .select(['title'])
      .where('id', '=', 'i1')
      .execute<{ title: string }>();
    expect(bank?.title).toBe('Lần nhập #8 đã xong: bankTransaction');
  },
});
