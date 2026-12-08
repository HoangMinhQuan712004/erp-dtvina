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
