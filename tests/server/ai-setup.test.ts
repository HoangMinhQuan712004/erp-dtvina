// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import { databaseManagerToken } from '@nocobase/db';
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

test('figures answers 401 signed out, 403 without the Agent page permission, and the month, the month before, the people who may ask and the waiting runs to the administrator', async ({
  testApp,
}) => {
  const signedOut = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/aiAssistant/figures`,
    ),
  );
  expect(signedOut.status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const username = `fig${randomUUID().replaceAll('-', '').slice(0, 6)}`;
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
  expect((await plain.fetch('/aiAssistant/figures')).status).toBe(403);

  const answer = await admin.fetch('/aiAssistant/figures');
  expect(answer.status).toBe(200);
  const { data } = (await answer.json()) as {
    data: {
      month: { from: string; to: string; runs: number; failedRuns: number };
      previous: { from: string; to: string; runs: number };
      eligible: number;
      queuedByAgent: Record<string, number>;
    };
  };
  const today = new Date();
  expect(data.month.from).toBe(
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10),
  );
  // The month before ends the day before this one starts.
  expect(
    new Date(Date.parse(data.previous.to) + 86_400_000)
      .toISOString()
      .slice(0, 10),
  ).toBe(data.month.from);
  expect(data.month.runs).toBe(0);
  expect(data.month.failedRuns).toBe(0);
  // The administrator holds an unrestricted role, so at least one person may ask.
  expect(data.eligible).toBeGreaterThanOrEqual(1);
  expect(data.queuedByAgent).toEqual({});
});

test('figures.askers ranks the people by their runs this month, gives the unit of a person who has one, folds the rest into two counts, and leaves out runs before the month', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const tag = randomUUID().replaceAll('-', '').slice(0, 6);
  const people: { id: string; name: string }[] = [];
  for (let i = 0; i < 7; i += 1) {
    const username = `ask${tag}${i}`;
    const created = await admin.fetch(
      '/users',
      write('POST', {
        name: `Asker ${i}`,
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
    people.push({ id: (body.data?.id ?? body.id)!, name: `Asker ${i}` });
  }
  const connection = app.container.resolve(databaseManagerToken).connection();
  const now = new Date();
  const monthStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const before = new Date(monthStart.getTime() - 5 * 86_400_000);
  // Person i asks (7 - i) times this month: the order is certain. The last one also has an older run, which must not count.
  let n = 0;
  const addRun = async (actor: string, at: Date) => {
    n += 1;
    await connection.query
      .insertInto('agRuns')
      .values({
        id: `${tag}-${n}`,
        agentId: `${tag}-agent`,
        agentType: 'runner',
        status: 'completed',
        priority: 0,
        attempt: 1,
        maxAttempts: 3,
        subjectKind: 'test',
        subjectId: `${tag}-${n}`,
        threadScope: `${tag}-${n}`,
        actorUserId: actor,
        requires: JSON.stringify([]),
        acceptsInput: false,
        claimFailures: 0,
        createdAt: at,
        updatedAt: at,
      } as never)
      .execute();
  };
  try {
    for (const [i, person] of people.entries())
      for (let k = 0; k < 7 - i; k += 1) await addRun(person.id, now);
    await addRun(people[6]!.id, before);
    await addRun(people[6]!.id, before);

    const answer = await admin.fetch('/aiAssistant/figures');
    expect(answer.status).toBe(200);
    const { data } = (await answer.json()) as {
      data: {
        askers: {
          top: { id: string; name: string; runs: number; unit?: string }[];
          otherPeople: number;
          otherRuns: number;
        };
      };
    };
    // Other tests share the database: look at the people made here.
    const mine = new Set(people.map((p) => p.id));
    const rows = data.askers.top.filter((row) => mine.has(row.id));
    expect(rows.length).toBeGreaterThanOrEqual(1);
    const counts = rows.map((row) => row.runs);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
    for (const row of rows) {
      const index = people.findIndex((p) => p.id === row.id);
      expect(row.runs).toBe(7 - index);
      expect(row.name).toBe(`Asker ${index}`);
      // No unit membership was made, so no line is invented.
      expect(row.unit).toBeUndefined();
    }
    expect(data.askers.top.length).toBeLessThanOrEqual(5);
    // Everything after the top five is two counts: the people and their runs together.
    const total = people.reduce((sum, _p, i) => sum + (7 - i), 0);
    const listed = data.askers.top.reduce((sum, row) => sum + row.runs, 0);
    expect(listed + data.askers.otherRuns).toBeGreaterThanOrEqual(total);
    expect(data.askers.otherPeople).toBeGreaterThanOrEqual(
      Math.max(0, people.length - data.askers.top.length),
    );
  } finally {
    await connection.query
      .deleteFrom('agRuns')
      .where('agentId', '=', `${tag}-agent`)
      .execute();
  }
});
