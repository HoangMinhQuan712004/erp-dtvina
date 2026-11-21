// @vitest-environment node
import { expect, it } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  CLIENT_ERROR_RATE_LIMIT,
  createClientErrorRateLimiter,
} from '../../server/routes/client-errors.js';

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const report = {
  kind: 'error',
  message: 'Cannot read properties of undefined',
  name: 'TypeError',
  stack:
    'TypeError: Cannot read properties of undefined\n    at x (app.js:1:2)',
  page: '/settings/users?q=secret',
  appVersion: '1.0.0',
  fingerprint: 'abc123',
};
const post = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: 'http://localhost' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

test('browser error reports need a session, a small body and valid fields', async ({
  testApp,
}) => {
  const anonymous = await testApp.request('/clientErrors', post(report));
  expect(anonymous.status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const accepted = await admin.fetch('/clientErrors', post(report));
  expect(accepted.status).toBe(204);
  expect(accepted.headers.get('x-request-id')).toBeTruthy();

  const tooLarge = await admin.fetch(
    '/clientErrors',
    post({ ...report, stack: 'x'.repeat(20_000) }),
  );
  expect(tooLarge.status).toBe(413);

  const unknownField = await admin.fetch(
    '/clientErrors',
    post({ ...report, values: { amount: 1 } }),
  );
  expect(unknownField.status).toBe(400);
});

it('limits reports per user per minute', () => {
  let now = 0;
  const allow = createClientErrorRateLimiter(
    CLIENT_ERROR_RATE_LIMIT,
    () => now,
  );
  for (let index = 0; index < CLIENT_ERROR_RATE_LIMIT; index += 1)
    expect(allow('u1')).toBe(true);
  expect(allow('u1')).toBe(false);
  expect(allow('u2')).toBe(true);
  now += 60_000;
  expect(allow('u1')).toBe(true);
});
