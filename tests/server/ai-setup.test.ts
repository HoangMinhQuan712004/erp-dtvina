// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

// `GET /api/aiAssistant/setup` (docs/design/lam-lai-ai.md, mục 2.2): the three answers of the "Bắt đầu" band, for whoever
// may open the Agent page, and nothing about people.
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const write = (method: string, body: unknown) => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

test('setup answers 401 signed out, 403 without the Agent page permission, and three flags to the administrator; the flag turns on when a role holds the assistant permission and someone receives it', async ({
  testApp,
}) => {
  const signedOut = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/aiAssistant/setup`,
    ),
  );
  expect(signedOut.status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `plain${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  const created = await admin.fetch(
    '/users',
    write('POST', {
      name: 'plain',
      username,
      email: `${username}@example.test`,
      password: PASSWORD,
    }),
  );
  expect(created.status).toBe(201);
  const body = (await created.json()) as {
    id?: string;
    data?: { id: string };
  };
  const userId = (body.data?.id ?? body.id)!;
  const plain = await signIn(testApp, { username, password: PASSWORD });
  expect((await plain.fetch('/aiAssistant/setup')).status).toBe(403);

  const first = await admin.fetch('/aiAssistant/setup');
  expect(first.status).toBe(200);
  expect(((await first.json()) as { data: unknown }).data).toEqual({
    connected: false,
    agentReady: false,
    assistantGranted: false,
  });

  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles',
        write('POST', { key: 'assistant-user', title: 'Assistant user' }),
      )
    ).status,
  ).toBe(201);
  const role = (await (
    await admin.fetch('/erp/permissions/roles/assistant-user')
  ).json()) as { data: { revision: string } };
  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles/assistant-user',
        write('PUT', {
          expectedRevision: role.data.revision,
          matrix: {
            documents: {},
            admin: [
              {
                resource: { type: 'settings', id: 'erp.assistant' },
                actions: ['use'],
              },
            ],
          },
        }),
      )
    ).status,
  ).toBe(200);
  // Held by a role nobody receives: not granted yet.
  const held = await admin.fetch('/aiAssistant/setup');
  expect(
    ((await held.json()) as { data: { assistantGranted: boolean } }).data
      .assistantGranted,
  ).toBe(false);
  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles/assistant-user/users',
        write('POST', { add: [userId] }),
      )
    ).status,
  ).toBe(200);
  const granted = await admin.fetch('/aiAssistant/setup');
  const data = ((await granted.json()) as { data: Record<string, unknown> })
    .data;
  expect(data.assistantGranted).toBe(true);
  expect(Object.keys(data).sort()).toEqual([
    'agentReady',
    'assistantGranted',
    'connected',
  ]);
});
