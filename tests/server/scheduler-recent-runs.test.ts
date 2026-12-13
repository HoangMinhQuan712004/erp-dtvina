// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

/** `/api/schedulerRecentRuns`: the last runs of every schedule in one answer (System settings › Tác vụ định kỳ). */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

test('401 without a session, 403 without the scheduler item, and one list of at most 14 runs per schedule', async ({
  testApp,
}) => {
  expect((await testApp.request('/schedulerRecentRuns')).status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `sched${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch('/users', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
    body: JSON.stringify({
      name: 'Sched',
      username,
      email: `${username}@example.test`,
      password: 'Member-test-123!',
    }),
  });
  expect(created.status).toBe(201);
  const member = await signIn(testApp, {
    username,
    password: 'Member-test-123!',
  });
  expect((await member.fetch('/schedulerRecentRuns')).status).toBe(403);

  const schedules = (await (
    await admin.fetch('/scheduler/schedules')
  ).json()) as {
    data: { id: string }[];
  };
  const response = await admin.fetch('/schedulerRecentRuns');
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    data: Record<string, { status: string; startedAt: string }[]>;
  };
  for (const schedule of schedules.data) {
    const runs = body.data[schedule.id];
    expect(runs).toBeInstanceOf(Array);
    expect(runs!.length).toBeLessThanOrEqual(14);
  }
});
