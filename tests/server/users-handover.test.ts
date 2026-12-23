// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/** "Cho nghỉ" with somebody named to take over: `POST /erp/users/:userId/lock?workTo=…`. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const send = (body?: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
const PASSWORD = 'Member-test-123!';

test('the named person takes the assigned work over; only who may lock accounts may do it', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  await registerFakeTypes(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const ids: Record<string, string> = {};
  const usernames: Record<string, string> = {};
  for (const name of ['head', 'leaving', 'staying']) {
    const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const response = await admin.fetch(
      '/users',
      send({
        name,
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(response.status).toBe(201);
    ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
    usernames[name] = username;
  }
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: 'ho1', title: 'Kho', headId: ids.head }),
      )
    ).status,
  ).toBe(201);
  expect(
    (
      await admin.fetch(
        '/org/units/ho1/members',
        send({
          userIds: [ids.head, ids.leaving, ids.staying],
          primary: true,
        }),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await admin.fetch(
        '/work/units/ho1/intake',
        send({ mode: 'direct', assigneeId: ids.leaving }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await admin.fetch(
        '/work/steps/A.b',
        send(
          {
            enabled: true,
            targetRule: 'fixed',
            targetUnitId: 'ho1',
            dispatchDueHours: 2,
            workDueHours: 4,
            expectedVersion: 0,
          },
          'PUT',
        ),
      )
    ).status,
  ).toBe(200);
  const made = await admin.fetch(
    '/documents/A/records',
    send({
      values: { title: 'Handover' },
      lines: { items: [{ values: { product: 'P1', qty: 1 } }] },
    }),
  );
  expect(made.status).toBe(201);
  const record = ((await made.json()) as { data: { id: string } }).data.id;
  expect(
    (
      await admin.fetch(
        `/documents/A/records/${record}/transitions/submit`,
        send({}),
      )
    ).status,
  ).toBe(200);
  const holder = async () =>
    connection.query
      .selectFrom('workItems')
      .select(['status', 'assigneeId'])
      .where('sourceId', '=', record)
      .executeTakeFirst<{ status: string; assigneeId: string | null }>();
  expect(await holder()).toMatchObject({
    status: 'assigned',
    assigneeId: ids.leaving,
  });

  const path = `/erp/users/${ids.leaving}/lock?workTo=${ids.staying}`;
  const unsigned = await testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api${path}`, send()),
  );
  expect(unsigned.status).toBe(401);
  const stranger = await signIn(testApp, {
    username: usernames.staying!,
    password: PASSWORD,
  });
  expect((await stranger.fetch(path, send())).status).toBe(403);
  expect(await holder()).toMatchObject({ assigneeId: ids.leaving });

  expect((await admin.fetch(path, send())).status).toBe(200);
  expect(await holder()).toMatchObject({
    status: 'assigned',
    assigneeId: ids.staying,
  });
});
