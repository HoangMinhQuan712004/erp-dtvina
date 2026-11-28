// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const send = (body: unknown, method = 'PUT') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

test('each person keeps their own column settings of a table', async ({
  testApp,
}) => {
  expect(
    (await testApp.request('/me/tableSettings/settings.users')).status,
  ).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await admin.fetch(
        '/users',
        send(
          {
            name: 'Lan',
            username: 'lan',
            email: 'lan@example.test',
            password: 'Member-test-123!',
          },
          'POST',
        ),
      )
    ).status,
  ).toBe(201);
  const lan = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });

  const read = async (as: typeof admin) =>
    (
      (await (await as.fetch('/me/tableSettings/settings.users')).json()) as {
        data: unknown;
      }
    ).data;
  expect(await read(admin)).toBeNull();

  const mine = {
    order: ['email', 'name'],
    widths: { email: 240 },
    hidden: ['roles'],
    pinned: ['name'],
  };
  expect(
    (await admin.fetch('/me/tableSettings/settings.users', send(mine))).status,
  ).toBe(204);
  expect(await read(admin)).toEqual(mine);
  // Another person reads nothing of it, and their own write does not touch it.
  expect(await read(lan)).toBeNull();
  expect(
    (
      await lan.fetch(
        '/me/tableSettings/settings.users',
        send({ hidden: ['email'] }),
      )
    ).status,
  ).toBe(204);
  expect(await read(admin)).toEqual(mine);
  expect(await read(lan)).toEqual({ hidden: ['email'] });

  // A second save replaces the first.
  await admin.fetch(
    '/me/tableSettings/settings.users',
    send({ widths: { name: 120 } }),
  );
  expect(await read(admin)).toEqual({ widths: { name: 120 } });

  // Reset removes only the caller's row.
  expect(
    (
      await admin.fetch(
        '/me/tableSettings/settings.users',
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
  expect(await read(admin)).toBeNull();
  expect(await read(lan)).toEqual({ hidden: ['email'] });
});

test('settings outside the accepted shape are refused', async ({ testApp }) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  for (const body of [
    { widths: { name: 10 } },
    { widths: { name: 5000 } },
    { order: 'name' },
    { userId: 'someone-else' },
  ])
    expect(
      (await admin.fetch('/me/tableSettings/settings.users', send(body)))
        .status,
    ).toBe(400);
  expect(
    (await admin.fetch('/me/tableSettings/bad%20id', send({ hidden: [] })))
      .status,
  ).toBe(400);
});

test('a drawer keeps its width and full-size mode in the same store (docs/design/drawer.md)', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const path = '/me/tableSettings/drawer.notificationType';
  expect(
    (await testApp.request(path, send({ drawer: { width: 900 } }))).status,
  ).toBe(401);
  expect(
    (await admin.fetch(path, send({ drawer: { width: 900, expanded: true } })))
      .status,
  ).toBe(204);
  expect(
    ((await (await admin.fetch(path)).json()) as { data: unknown }).data,
  ).toEqual({ drawer: { width: 900, expanded: true } });
  for (const body of [
    { drawer: { width: 0 } },
    { drawer: { width: 5000 } },
    { drawer: { width: 12.5 } },
    { drawer: { expanded: 'yes' } },
    { drawer: { side: 'left' } },
  ])
    expect((await admin.fetch(path, send(body))).status).toBe(400);
});

test('saved filters are the person own, kept beside the columns, at most 20', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const path = '/me/tableSettings/accounting.salesInvoice';
  const view = (index: number) => ({
    id: `v${index}`,
    name: `Bộ lọc ${index}`,
    query: 'tab=unpaid&cancelled=1',
  });
  const mine = { hidden: ['dueDate'], views: [view(1), view(2)] };
  expect((await admin.fetch(path, send(mine))).status).toBe(204);
  const read = async () =>
    ((await (await admin.fetch(path)).json()) as { data: unknown }).data;
  expect(await read()).toEqual(mine);

  // Twenty are kept, a twenty-first, an unnamed one and a view with a stray key are not.
  const twenty = Array.from({ length: 20 }, (_, index) => view(index));
  expect((await admin.fetch(path, send({ views: twenty }))).status).toBe(204);
  for (const body of [
    { views: [...twenty, view(20)] },
    { views: [{ id: 'v', name: ' ', query: '' }] },
    { views: [{ id: 'v', name: 'x', query: '', owner: 'someone' }] },
    { views: 'tab=unpaid' },
  ])
    expect((await admin.fetch(path, send(body))).status).toBe(400);
  expect(await read()).toEqual({ views: twenty });

  // Signed out: nothing is read or written.
  expect((await testApp.request(path)).status).toBe(401);
  expect(
    (await testApp.request(path, send({ views: [view(1)] }))).status,
  ).toBe(401);
});
