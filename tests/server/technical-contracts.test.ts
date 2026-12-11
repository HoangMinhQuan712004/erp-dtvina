// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * Contract of the endpoints the replaced technical System settings screens read (docs/design/lam-lai-ky-thuat.md,
 * .agents/rules/technical-screens.md). A plugin upgrade that renames or drops a field the pages read fails here
 * instead of showing a blank page. Only the fields the pages use are pinned.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

async function read(
  session: Awaited<ReturnType<typeof signIn>>,
  path: string,
): Promise<any> {
  const response = await session.fetch(path);
  expect(response.status, path).toBe(200);
  return response.json();
}

test('API keys list answers an array of keys', async ({ testApp }) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const body = await read(admin, '/systemApiKeys');
  expect(Array.isArray(body.data)).toBe(true);
  for (const key of body.data) {
    for (const field of ['id', 'identityId', 'name', 'enabled', 'createdAt'])
      expect(key, field).toHaveProperty(field);
    expect(key.permissions?.grants).toBeInstanceOf(Array);
  }
});

test('scheduler lists schedules with jobs meta, and occurrences', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const list = await read(admin, '/scheduler/schedules');
  expect(Array.isArray(list.data)).toBe(true);
  expect(typeof list.meta?.total).toBe('number');
  for (const schedule of list.data) {
    for (const field of [
      'id',
      'key',
      'title',
      'cron',
      'timezone',
      'enabled',
      'lifecycleState',
      'scheduleStatus',
      'targetState',
      'runCount',
      'completedCount',
    ])
      expect(schedule, field).toHaveProperty(field);
  }
  const runs = await read(admin, '/scheduler/occurrences');
  expect(Array.isArray(runs.data)).toBe(true);
  expect(runs).toHaveProperty('meta');
});

test('file storage lists disks and usages', async ({ testApp }) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const body = (await read(admin, '/file/storage')).data;
  expect(typeof body.defaultDisk).toBe('string');
  expect(typeof body.canCheck).toBe('boolean');
  expect(body.usages).toBeInstanceOf(Array);
  expect(body.disks.length).toBeGreaterThan(0);
  for (const disk of body.disks) {
    for (const field of [
      'name',
      'driver',
      'location',
      'visibility',
      'maxFileSizeMb',
      'urls',
      'isDefault',
      'complete',
      'problems',
      'lastCheck',
    ])
      expect(disk, field).toHaveProperty(field);
    for (const field of [
      'path',
      'outsideApp',
      'bucket',
      'region',
      'endpointHost',
    ])
      expect(disk.location, field).toHaveProperty(field);
  }
});

test('authentication settings keep the fields the page reads', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const body = (await read(admin, '/authentication/settings')).data;
  expect(body.issues).toBeInstanceOf(Array);
  expect(body.methods).toBeInstanceOf(Array);
  for (const method of body.methods)
    for (const field of ['id', 'title', 'description', 'config', 'status'])
      expect(method, field).toHaveProperty(field);
  for (const field of ['password', 'signUp', 'forgotPassword'])
    expect(body.signInPage[field], field).toBeTypeOf('boolean');
  expect(body.registration.selfSignUp.value).toBeTypeOf('boolean');
  expect(body.password.minLength.value).toBeTypeOf('number');
  expect(body.passwordReset).toHaveProperty('available');
  expect(body.passwordReset).toHaveProperty('sender');
});
