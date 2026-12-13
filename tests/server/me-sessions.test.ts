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
const post = (body?: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});

interface Row {
  id: string;
  current: boolean;
  token?: unknown;
}
const list = async (as: { fetch: (p: string) => Promise<Response> }) =>
  ((await (await as.fetch('/me/sessions')).json()) as { data: Row[] }).data;

test('a person lists and ends their own sessions, never another person’s', async ({
  testApp,
}) => {
  // Not signed in.
  expect((await testApp.request('/me/sessions')).status).toBe(401);
  expect(
    (await testApp.request('/me/sessions/revokeOthers', post())).status,
  ).toBe(401);
  expect(
    (await testApp.request('/me/sessions/any/revoke', post())).status,
  ).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await admin.fetch(
        '/users',
        post({
          name: 'Lan',
          username: 'lan',
          email: 'lan@example.test',
          password: 'Member-test-123!',
        }),
      )
    ).status,
  ).toBe(201);
  const lan = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });
  const lanSecond = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });

  // Signed in: own sessions only, one of them current, never the token.
  const mine = await list(lan);
  expect(mine).toHaveLength(2);
  expect(mine.filter((row) => row.current)).toHaveLength(1);
  expect(mine.every((row) => row.token === undefined)).toBe(true);
  const adminSessions = await list(admin);
  expect(adminSessions.every((row) => !mine.some((m) => m.id === row.id))).toBe(
    true,
  );

  // Another person's session answers 404, exactly like one that does not exist, and stays alive.
  const theirs = adminSessions[0].id;
  expect(
    (await lan.fetch(`/me/sessions/${theirs}/revoke`, post())).status,
  ).toBe(404);
  expect(
    (await lan.fetch(`/me/sessions/${randomUUID()}/revoke`, post())).status,
  ).toBe(404);
  expect((await admin.fetch('/me/sessions')).status).toBe(200);

  // Ending one of their own, then the rest.
  const other = mine.find((row) => !row.current)!;
  expect(
    (await lan.fetch(`/me/sessions/${other.id}/revoke`, post())).status,
  ).toBe(204);
  expect((await list(lan)).filter((row) => row.id === other.id)).toHaveLength(
    0,
  );

  const lanThird = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });
  expect((await list(lan)).length).toBeGreaterThanOrEqual(2);
  const done = await lan.fetch('/me/sessions/revokeOthers', post());
  expect(done.status).toBe(200);
  expect(
    ((await done.json()) as { data: { revoked: number } }).data.revoked,
  ).toBeGreaterThanOrEqual(1);
  const left = await list(lan);
  expect(left).toHaveLength(1);
  expect(left[0].current).toBe(true);
  // The ended sessions no longer open the API.
  expect((await lanSecond.fetch('/me/sessions')).status).toBe(401);
  expect((await lanThird.fetch('/me/sessions')).status).toBe(401);
  // Another person's sessions were not touched by any of it.
  expect((await admin.fetch('/me/sessions')).status).toBe(200);
});
