// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import { auditServiceToken } from '../../server/audit/service.js';

/**
 * `POST /api/erp/users/:userId/sendResetLink` when the forgotten-password flow can run (xac-thuc/brief-dung.md, đợt 1,
 * item 4): the plugin's own flow is called, and the trail gets a `user.sendResetLink` row. The refusal while it cannot run
 * is in `auth-lock.test.ts`.
 */
// A mail service nobody listens on: the flow is handed the request and the mail fails in the background, which the
// plugin hides from the caller by design.
Object.assign(process.env, {
  MAILERS_DEFAULT: 'system',
  MAILERS_SYSTEM_ENABLED: 'true',
  MAILERS_SYSTEM_PROVIDER: 'smtp',
  MAILERS_SYSTEM_HOST: '127.0.0.1',
  MAILERS_SYSTEM_PORT: '9',
  MAILERS_SYSTEM_SECURE: 'false',
  MAILERS_SYSTEM_FROM: 'ERP <test@example.test>',
});
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: {
      secret: 'test-auth-secret-at-least-32-characters',
      passwordReset: { enabled: true, mailer: 'system' },
    },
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

test('an administrator sends the reset link, the plugin flow is called, the trail has a row', async ({
  testApp,
  app,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `u${randomUUID().replaceAll('-', '').slice(0, 10)}`;
  const created = await admin.fetch(
    '/users',
    json({
      name: 'Người thử',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  );
  const id = ((await created.json()) as { data: { id: string } }).data.id;
  const response = await admin.fetch(
    `/erp/users/${id}/sendResetLink`,
    json({}),
  );
  expect(response.status).toBe(200);
  const trail = await app.container
    .resolve(auditServiceToken)
    .list({ action: 'user.sendResetLink' }, () => false);
  expect(trail.data[0]).toMatchObject({ objectId: id, actorId: admin.user.id });
});
