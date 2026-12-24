// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { MigrationContext } from '@nocobase/db';
import { expect } from 'vitest';

import count from '../../database/main/migrations/202612301400_routing_operation_count.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, type Row } from './accounting-fx-world.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('the routing count migration counts the rows already there, down puts 0 back', async ({
  app,
  database,
}) => {
  const connection = connectionOf(app);
  const context = {
    builder: database.builder(),
    query: connection.query,
    connection,
  } as unknown as MigrationContext;
  const now = new Date();
  await connection.query
    .insertInto('routings')
    .values({ id: 'r1', name: 'QT', createdAt: now, updatedAt: now })
    .execute();
  await connection.query
    .insertInto('routingOperations')
    .values([
      { id: 'o1', documentId: 'r1' },
      { id: 'o2', documentId: 'r1' },
    ])
    .execute();
  const stored = async () =>
    Number(
      (
        await connection.query
          .selectFrom('routings')
          .select(['operationCount'])
          .where('id', '=', 'r1')
          .executeTakeFirst<Row>()
      )?.operationCount,
    );
  await count.up(context);
  expect(await stored()).toBe(2);
  await count.down(context);
  expect(await stored()).toBe(0);
});
