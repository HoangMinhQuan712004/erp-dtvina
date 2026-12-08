import { randomUUID } from 'node:crypto';
// @vitest-environment node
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
const json = (body: unknown, extra: Record<string, string> = {}) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    ...extra,
  },
  body: JSON.stringify(body),
});

test('self-registration is off; administrators create accounts', async ({
  testApp,
}) => {
  const signUp = await testApp.request(
    '/auth/sign-up/email',
    json({
      name: 'x',
      email: 'self@example.test',
      password: 'Self-signup-123!',
      username: 'selfsignup',
    }),
  );
  expect(signUp.status).toBeGreaterThanOrEqual(400);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch(
    '/users',
    json({
      name: 'Lan',
      username: 'lan',
      email: 'lan@example.test',
      password: 'Member-test-123!',
    }),
  );
  expect(created.status).toBe(201);
});

test('only an administrator creates API keys, and a key never yields a session', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await admin.fetch(
        '/users',
        json({
          name: 'Hung',
          username: 'hung',
          email: 'hung@example.test',
          password: 'Member-test-123!',
        }),
      )
    ).status,
  ).toBe(201);
  const member = await signIn(testApp, {
    username: 'hung',
    password: 'Member-test-123!',
  });

  const refused = await member.fetch(
    '/auth/api-key/create',
    json({ name: 'mine' }),
  );
  expect(refused.status).toBe(403);
  expect((await refused.json()).error.reason).toBe('API_KEY_ADMIN_ONLY');

  const createdKey = await admin.fetch(
    '/auth/api-key/create',
    json({ name: 'integration' }),
  );
  expect(createdKey.status).toBe(200);
  const key = (await createdKey.json()) as { key: string };
  expect(key.key).toBeTruthy();

  const withKey = await testApp.request('/auth/list-sessions', {
    headers: { 'x-api-key': key.key },
  });
  expect(withKey.status).toBe(403);
  expect((await withKey.json()).error.reason).toBe(
    'API_KEY_SESSION_LIST_FORBIDDEN',
  );
  // The key still works for the API it is meant for. Template 2.0.0-beta.11: managing accounts is a person's only, so
  // `/users` answers a key with 403.
  expect(
    (
      await testApp.request('/authorization/permissions', {
        headers: { 'x-api-key': key.key },
      })
    ).status,
  ).toBe(200);
  expect(
    (await testApp.request('/users', { headers: { 'x-api-key': key.key } }))
      .status,
  ).toBe(403);
});
