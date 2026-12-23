// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { printServiceToken } from '../../server/print/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * `GET /api/inbox/search` (docs/design/inbox-redo.md, "Tìm và lọc"): signed-out is refused, a person finds only their own
 * messages (words in any order, without case or accents), a bad query is refused, and the number of queries one search
 * makes does not grow with the rows.
 */
vi.setConfig({ testTimeout: 120_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const PASSWORD = 'Member-test-123!';
const json = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

interface Found {
  readonly data: {
    items: { id: string; title: string }[];
    total: number;
    truncated: boolean;
  };
}

const message = (userId: string, title: string, body: string, at: number) => ({
  id: randomUUID(),
  deliveryId: randomUUID(),
  notificationId: randomUUID(),
  userId,
  title,
  body,
  target: null,
  readAt: null,
  createdAt: new Date(at),
  updatedAt: new Date(at),
});

test('search finds only the viewer’s own messages, refuses signed-out and bad queries', async ({
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `inbox${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    json({
      name: 'Người nhận',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(created.status).toBe(201);
  const me = ((await created.json()) as { data: { id: string } }).data.id;
  const mine = await signIn(testApp, { username, password: PASSWORD });
  const base = Date.now() - 3_600_000;
  await connection.query
    .insertInto('notificationInAppItems')
    .values([
      message(me, 'Đề nghị mua hàng', 'Chờ bạn duyệt đơn Kế toán', base),
      message(me, 'Báo cáo tuần', 'Doanh số tuần 40 đã sẵn sàng', base + 1000),
      // Someone else's: never found.
      message(
        randomUUID(),
        'Đề nghị mua hàng của người khác',
        'bí mật',
        base + 2000,
      ),
    ])
    .execute();

  // Signed out.
  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/inbox/search?q=mua`,
    ),
  );
  expect(anonymous.status).toBe(401);

  // Own messages, without accents or case, words in any order.
  const found = await mine.fetch('/inbox/search?q=' + encodeURIComponent('MUA de nghi'));
  expect(found.status).toBe(200);
  const body = (await found.json()) as Found;
  expect(body.data.items.map((item) => item.title)).toEqual([
    'Đề nghị mua hàng',
  ]);
  expect(body.data.total).toBe(1);
  expect(body.data.truncated).toBe(false);

  // Words must all match; the other person's text is not reachable.
  const none = (await (
    await mine.fetch('/inbox/search?q=' + encodeURIComponent('bí mật'))
  ).json()) as Found;
  expect(none.data.items).toEqual([]);

  // A bad query: empty, unknown parameter, page too large.
  expect((await mine.fetch('/inbox/search?q=')).status).toBe(400);
  expect((await mine.fetch('/inbox/search?q=mua&x=1')).status).toBe(400);
  expect((await mine.fetch('/inbox/search?q=mua&pageSize=500')).status).toBe(400);
});

test('one search makes the same number of queries for 5 rows and for 400', async ({
  app,
  testApp,
  connection,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `inbox${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    json({
      name: 'Người đếm',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  const me = ((await created.json()) as { data: { id: string } }).data.id;
  const mine = await signIn(testApp, { username, password: PASSWORD });
  const base = Date.now() - 3_600_000;
  const add = async (count: number, from: number) => {
    const rows = Array.from({ length: count }, (_, index) =>
      message(me, `Phiếu ${from + index}`, 'duyệt đơn', base + (from + index)),
    );
    for (let at = 0; at < rows.length; at += 100)
      await connection.query
        .insertInto('notificationInAppItems')
        .values(rows.slice(at, at + 100))
        .execute();
  };
  const queriesOf = async (): Promise<number> => {
    let count = 0;
    const original = connection.query.selectFrom.bind(connection.query);
    const spy = vi
      .spyOn(connection.query, 'selectFrom')
      .mockImplementation(((table: string) => {
        count += 1;
        return original(table as never);
      }) as never);
    try {
      expect((await mine.fetch('/inbox/search?q=duyet')).status).toBe(200);
    } finally {
      spy.mockRestore();
    }
    return count;
  };
  // The shipped print templates are added by a task that starts with the server; on a busy machine it is still running
  // here and its reads would be counted as the search's.
  await app.container.resolve(printServiceToken).seed();
  await add(5, 0);
  // The first request of a session reads the session itself; leave it out of the count.
  await mine.fetch('/inbox/search?q=duyet');
  const small = await queriesOf();
  await add(395, 5);
  const large = await queriesOf();
  expect(small).toBeGreaterThan(0);
  expect(large).toBe(small);
});
