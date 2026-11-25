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
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

// Bug (2026-11-25): a new account already holds `member` (the scope default), so assigning it again through the
// plugin's own route hit the unique index and answered 500. A repeated assignment is a 409, not a server failure.
test('assigning a role the person already holds answers 409, not 500', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch(
    '/users',
    json({
      name: 'dupcase',
      username: 'dupcase',
      email: 'dupcase@example.test',
      password: 'Member-test-123!',
    }),
  );
  expect(created.status).toBe(201);
  const user = (await created.json()).data;
  expect(user.roleScopes.app).toEqual(['member']);

  const again = await admin.fetch(
    '/authorization/permissionSets/member/assignments',
    json({ subject: { type: 'user', id: user.id } }),
  );
  expect(again.status).toBe(409);
  const body = await again.json();
  expect(body.error.reason).toBe('ASSIGNMENT_EXISTS');

  // A first assignment of another role still works, and repeating it is refused the same way.
  await admin.fetch(
    '/authorization/permissionSets',
    json({ key: 'dupreader', grants: [] }),
  );
  const first = await admin.fetch(
    '/authorization/permissionSets/dupreader/assignments',
    json({ subject: { type: 'user', id: user.id } }),
  );
  expect(first.status).toBeLessThan(300);
  const second = await admin.fetch(
    '/authorization/permissionSets/dupreader/assignments',
    json({ subject: { type: 'user', id: user.id } }),
  );
  expect(second.status).toBe(409);
});
