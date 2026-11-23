// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import type { DatabaseConnection } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { auditServiceToken } from '../../server/audit/service.js';
import { FAKE_TYPES, registerFakeTypes } from './documents-fixture.js';

/**
 * SQL statements per request on the three paths of perf-database.md tier 1 (1a, 4, 6): a document list's first and
 * second page, the audit trail's first and second page, and a people search through the user directory. The counts
 * are written to `QUERY_COUNT_REPORT` when it names a file, for docs/design/perf-database.md.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

type Knex = {
  on(event: 'query', listener: (query: { sql: string }) => void): void;
  off(event: 'query', listener: (query: { sql: string }) => void): void;
};

/** The statements one call runs; the fewest of three, so a plugin cache expiring once does not count. */
async function statements(
  connection: DatabaseConnection,
  work: () => Promise<Response>,
): Promise<{ count: number; sql: string[]; body: unknown }> {
  const knex = await connection.client<Knex>();
  let best: { count: number; sql: string[]; body: unknown } | undefined;
  for (let run = 0; run < 3; run += 1) {
    const sql: string[] = [];
    const listener = (query: { sql: string }) => {
      sql.push(query.sql);
    };
    knex.on('query', listener);
    const response = await work();
    knex.off('query', listener);
    expect(response.status).toBe(200);
    const body = (await response.json()) as unknown;
    if (!best || sql.length < best.count)
      best = { count: sql.length, sql, body };
  }
  return best!;
}

const report = (line: string) => {
  if (process.env.QUERY_COUNT_REPORT)
    appendFileSync(process.env.QUERY_COUNT_REPORT, `${line}\n`);
};

test('statements per request: document list, audit trail, user directory', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  await registerFakeTypes(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const type = FAKE_TYPES[0]!;
  const now = Date.now();
  const rows = Array.from({ length: 60 }, (_, index) => ({
    id: randomUUID(),
    title: `bulk ${index}`,
    status: 'draft',
    unitId: 'u1',
    scopeUsers: '|x|',
    scopeUnits: '|u1|',
    createdAt: new Date(now - index * 1000),
    updatedAt: new Date(now - index * 1000),
  }));
  await connection.query.insertInto(type.collection).values(rows).execute();

  const first = await statements(connection, () =>
    admin.fetch(`/documents/${type.key}/records?limit=20`),
  );
  const second = await statements(connection, () =>
    admin.fetch(`/documents/${type.key}/records?limit=20&offset=20`),
  );
  report(
    `[query-count] ${connection.dialect} documents list: page 1 ${first.count}, page 2 ${second.count}`,
  );
  // The first page counts, the second does not (1a); both know whether a page follows.
  expect(first.body).toMatchObject({
    data: { hasMore: true, total: 60, totalCapped: false },
  });
  expect(second.body).toMatchObject({ data: { hasMore: true } });
  expect(second.body).not.toHaveProperty('data.total');
  expect(second.count).toBe(first.count - 1);
  // Asked, a later page counts too.
  const asked = await statements(connection, () =>
    admin.fetch(`/documents/${type.key}/records?limit=20&offset=40&count=true`),
  );
  expect(asked.body).toMatchObject({
    data: { hasMore: false, total: 60 },
  });
  expect(asked.count).toBe(first.count);

  const audit = app.container.resolve(auditServiceToken);
  for (let index = 0; index < 50; index += 1)
    await audit.recordStandalone({
      category: 'data',
      action: 'count.test',
      objectId: String(index),
    });
  const auditFirst = await statements(connection, () =>
    admin.fetch('/audit/events?action=count.test&pageSize=20'),
  );
  const cursor = (auditFirst.body as { meta: { nextCursor: string } }).meta
    .nextCursor;
  const auditSecond = await statements(connection, () =>
    admin.fetch(
      `/audit/events?action=count.test&pageSize=20&direction=next&cursor=${encodeURIComponent(cursor)}`,
    ),
  );
  report(
    `[query-count] ${connection.dialect} audit trail: page 1 ${auditFirst.count}, page 2 ${auditSecond.count}`,
  );
  // The first page counts, a page with a cursor does not (6).
  expect(auditFirst.body).toMatchObject({ meta: { total: 50 } });
  expect(auditSecond.body).not.toHaveProperty('meta.total');
  expect(auditSecond.count).toBe(auditFirst.count - 1);

  const people = await statements(connection, () =>
    admin.fetch('/erp/users?q=admin'),
  );
  const stamp = people.sql.filter(
    (sql) => /count\(/iu.test(sql) && /"?user"?/u.test(sql),
  );
  report(
    `[query-count] ${connection.dialect} user directory GET /erp/users?q=: ${people.count} statements, full-table stamp ${stamp.length}`,
  );
  // The stamp is one read of the counter by primary key (4), never an aggregate over the table.
  expect(stamp).toEqual([]);
  expect(
    people.sql.filter((sql) => sql.includes('erp_cache_stamps')),
  ).toHaveLength(1);
  if (process.env.QUERY_COUNT_SQL)
    appendFileSync(
      process.env.QUERY_COUNT_SQL,
      [
        '## documents page 2',
        ...second.sql,
        '## audit page 2',
        ...auditSecond.sql,
        '## users',
        ...people.sql,
        '',
      ].join('\n'),
    );
}, 120_000);
