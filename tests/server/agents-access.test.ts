// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { agentsAccessToken } from '@nocobase/app-plugin-agents/server/tokens';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

// The AI assistant (.agents/rules/agents.md): the management APIs answer only to who holds the `agents.*` settings items,
// a person with no role gets 403 and no agent to chat with, and the application grants no business action of agents.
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

test('a person with no role cannot manage agents, model services, prices or skills; the administrator can read them', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `plain${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  expect(
    (
      await admin.fetch(
        '/users',
        write('POST', {
          name: 'plain',
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      )
    ).status,
  ).toBe(201);
  const plain = await signIn(testApp, { username, password: PASSWORD });

  // The settings pages' reads: the administrator reads, the person with no role is refused.
  for (const path of [
    '/agents/services',
    '/agents/prices',
    '/agents/skills',
    '/agents/modelProviders',
  ]) {
    expect((await admin.fetch(path)).status, `admin ${path}`).toBe(200);
    expect((await plain.fetch(path)).status, `plain ${path}`).toBe(403);
  }
  // The changes: refused before anything is read or written.
  expect(
    (
      await plain.fetch(
        '/agents/services',
        write('POST', {
          name: 'x',
          provider: 'openai',
          baseUrl: 'https://example.test',
        }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await plain.fetch(
        '/agents/runnerAgents',
        write('POST', { tool: 'codex', model: 'gpt', goodAt: 'x' }),
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await plain.fetch(
        '/agents/chatSettings',
        write('PATCH', { defaultAgentId: null }),
      )
    ).status,
  ).toBe(403);

  // Chat: nothing to talk to until an administrator adds a model service or a runner agent, for anyone.
  for (const session of [admin, plain]) {
    const reply = await session.fetch('/agents/chatAgents');
    expect(reply.status).toBe(200);
    expect(((await reply.json()) as { data: unknown[] }).data).toEqual([]);
  }

  // No business action of agents is granted by the application.
  const access = app.container.resolve(agentsAccessToken);
  const identity = { userId: 'someone' } as Parameters<
    typeof access.scopeOf
  >[0];
  await expect(access.scopeOf(identity, 'agents.agents/edit')).resolves.toBe(
    'none',
  );
});

test('chatting needs "Dùng trợ lý AI": signed out 401, no permission 403, the administrator and a holder pass; reading and the tool list are not blocked', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const make = async (prefix: string) => {
    const username = `${prefix}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const created = await admin.fetch(
      '/users',
      write('POST', {
        name: prefix,
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(created.status).toBe(201);
    const id = (await created.json()) as { id?: string; data?: { id: string } };
    return { id: (id.data?.id ?? id.id)!, username };
  };
  const plainUser = await make('plain');
  const holderUser = await make('holder');

  // A role holding only the new permission, given to one person.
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
  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles/assistant-user/users',
        write('POST', { add: [holderUser.id] }),
      )
    ).status,
  ).toBe(200);

  const plain = await signIn(testApp, {
    username: plainUser.username,
    password: PASSWORD,
  });
  const holder = await signIn(testApp, {
    username: holderUser.username,
    password: PASSWORD,
  });

  const start = write('POST', {});
  const url = '/agents/conversations';
  const signedOut = await testApp.fetch(
    new Request(`http://localhost${testApp.publicBasePath}/api${url}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
      },
      body: '{}',
    }),
  );
  expect(signedOut.status).toBe(401);
  expect((await plain.fetch(url, start)).status).toBe(403);
  for (const [method, path] of [
    ['POST', '/agents/conversations/x/messages'],
    ['POST', '/agents/conversations/x/queue'],
    ['POST', '/agents/conversations/x/switchAgent'],
    ['PATCH', '/agents/chatPreferences'],
    ['POST', '/agents/chatAttachments'],
    // Outside the chat: retrying a run and confirming or running as oneself a run request queue a run of an agent.
    ['POST', '/agents/runs/x/retry'],
    ['POST', '/agents/runRequests/x/confirm'],
    ['POST', '/agents/runRequests/x/runAsMe'],
  ] as const)
    expect(
      (await plain.fetch(path, write(method, {}))).status,
      `${method} ${path}`,
    ).toBe(403);
  // A holder passes the gate on those routes too: the plugin answers (no such run), never the gate's 403.
  for (const path of [
    '/agents/runs/x/retry',
    '/agents/runRequests/x/confirm',
  ]) {
    const status = (await holder.fetch(path, write('POST', {}))).status;
    expect([401, 403]).not.toContain(status);
  }
  // Past the gate the plugin answers for itself (no model, so not 201), never with the gate's 403.
  const held = (await holder.fetch(url, write('POST', {}))).status;
  expect([401, 403]).not.toContain(held);
  expect((await admin.fetch(url, write('POST', {}))).status).not.toBe(403);
  // Reading is not blocked, and neither is the list of conversations of a person with no permission.
  expect((await plain.fetch('/agents/conversations')).status).toBe(200);
  expect((await plain.fetch('/agents/chatAgents')).status).toBe(200);
  void app;
});
