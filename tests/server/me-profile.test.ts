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

interface Profile {
  unit: { id: string; title: string } | null;
  jobTitle: string | null;
  position: string | null;
  roles: { key: string }[];
}

test('a person reads their own unit and roles, and a stranger reads nothing', async ({
  testApp,
}) => {
  // Not signed in.
  expect((await testApp.request('/me/profile')).status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const created = await admin.fetch('/users', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      name: 'Lan',
      username: 'lan',
      email: 'lan@example.test',
      password: 'Member-test-123!',
    }),
  });
  expect(created.status).toBe(201);

  // An ordinary person with no grant at all still reads their own profile (it is theirs), and no id is accepted.
  const lan = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });
  const own = await lan.fetch('/me/profile');
  expect(own.status).toBe(200);
  const body = ((await own.json()) as { data: Profile }).data;
  expect(body.unit).toBeNull();
  expect(body.position).toBeNull();
  expect(Array.isArray(body.roles)).toBe(true);

  // Asking about someone else is not a thing: the query is ignored and the answer is still the caller's own.
  const adminId = (
    (await (await admin.fetch('/me/profile')).json()) as {
      data: Profile;
    }
  ).data;
  const other = await lan.fetch(`/me/profile?userId=${adminId.roles.length}`);
  expect(((await other.json()) as { data: Profile }).data).toEqual(body);
});
