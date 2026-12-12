// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * `GET /api/audit/events?hideRoutine=true` (docs/design/soat-phien-truoc-lam.md, Nhật ký): the list's "Thay đổi" view
 * leaves out successful sign-ins and sign-outs, and keeps failed ones and every change.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const json = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
interface Page {
  data: { action: string; result: string }[];
}

test('hideRoutine drops successful sign-ins, keeps failed ones and changes', async ({
  testApp,
}) => {
  // Not signed in: refused.
  expect((await testApp.request('/audit/events?hideRoutine=true')).status).toBe(
    401,
  );
  await testApp.request(
    '/auth/sign-in/username',
    json({ username: 'nobody-here', password: 'wrong-password-123' }),
  );
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  expect(
    (
      await admin.fetch(
        '/users',
        json({
          name: 'Lan',
          username: 'lan',
          email: 'lan@example.test',
          password: 'Member-test-123!',
        }),
      )
    ).status,
  ).toBe(201);

  const all = (await (
    await admin.fetch('/audit/events?pageSize=100')
  ).json()) as Page;
  expect(
    all.data.some(
      (row) => row.action === 'auth.signIn' && row.result === 'success',
    ),
  ).toBe(true);

  const response = await admin.fetch(
    '/audit/events?pageSize=100&hideRoutine=true',
  );
  expect(response.status).toBe(200);
  const routine = (await response.json()) as Page;
  expect(
    routine.data.some(
      (row) => row.action === 'auth.signIn' && row.result === 'success',
    ),
  ).toBe(false);
  expect(
    routine.data.some(
      (row) => row.action === 'auth.signIn' && row.result === 'denied',
    ),
  ).toBe(true);
  expect(routine.data.some((row) => row.action === 'user.create')).toBe(true);

  // A person without the audit permission is refused with the new parameter too.
  const lan = await signIn(testApp, {
    username: 'lan',
    password: 'Member-test-123!',
  });
  expect((await lan.fetch('/audit/events?hideRoutine=true')).status).toBe(403);
  // A value that is not a boolean word is a bad request, not a quiet "false".
  expect((await admin.fetch('/audit/events?hideRoutine=maybe')).status).toBe(
    400,
  );
});
