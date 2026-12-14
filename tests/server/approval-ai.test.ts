// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import type { OnlineAgentToolContext } from '@nocobase/app-plugin-agents/server/online-agent';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseManager } from '@nocobase/db';
import { templateGraph } from '@erp2/approval-graph';

import {
  APPROVAL_CONTEXT_KIND,
  APPROVAL_FLOW_ACTION,
  APPROVAL_SCOPE,
  APPROVAL_TOOLS,
} from '../../server/agents/approval-provider.js';
import { nativeChatScopes } from '../../server/agents/reports-provider.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * The AI of the approval flow page (docs/design/luong-duyet-dag.md, 5b.3; `.agents/rules/approval.md`): the four tools
 * answer only what the person chatting may see, the proposal tool needs the right to edit flows and saves nothing, the
 * page context kind `approvalFlow` is resolved for readers only, and "Tả bằng lời" answers a diagram of schema 2 or a
 * question. The model is stood in for by a fixed answer: no model is called here.
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const send = (body: unknown, method = 'POST') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
interface Reply {
  status: number;
  body: { data?: any; error?: { reason: string } };
}
async function api(
  session: Session,
  path: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<Reply> {
  const response = await session.fetch(
    path,
    method === 'GET' ? undefined : send(body, method),
  );
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as Reply['body'],
  };
}

const WORDS = { head: 'Trưởng đơn vị', up: 'Cấp trên' };
const NUMBER = 'AI-TEST-0001';

interface World {
  admin: Session;
  /** Process read and approvalFlows, the assistant, view on A. */
  editor: Session;
  editorId: string;
  /** Process read, the assistant, view on A: may ask, may not propose. */
  reader: Session;
  readerId: string;
  /** Process read, approvalFlows, but not the assistant. */
  noAssistant: string;
  /** Process read and the assistant, no grant on A at all. */
  blind: string;
  /** The assistant only. */
  plain: string;
  recordId: string;
}
let built: Promise<World> | undefined;

function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
): Promise<World> {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    const process = (actions: string[]) => ({
      resource: { type: 'settings', id: 'process' },
      actions: actions.map((action) => ({ action })),
    });
    const assistant = {
      resource: { type: 'settings', id: 'erp.assistant' },
      actions: [{ action: 'use' }],
    };
    const viewA = {
      resource: { type: 'composite', id: 'doc.A' },
      actions: [
        {
          action: 'view',
          policy: { type: 'composite', scopes: { records: 'erp.all' } },
        },
      ],
    };
    const sets: Record<string, unknown[]> = {
      editor: [process(['read', 'approvalFlows']), assistant, viewA],
      reader: [process(['read']), assistant, viewA],
      noAssistant: [process(['read', 'approvalFlows']), viewA],
      blind: [process(['read']), assistant],
      plain: [assistant],
    };
    for (const [key, grants] of Object.entries(sets))
      await authz.permissionSets.create({ key, grants: grants as never });
    const ids: Record<string, string> = {};
    const sessions: Record<string, Session> = {};
    for (const name of Object.keys(sets)) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      await authz.permissionSets.assign({
        permissionSet: name,
        subject: { type: 'user', id: ids[name]! },
      });
      sessions[name] = await signIn(testApp, { username, password: PASSWORD });
    }
    const created = await api(admin, '/documents/A/records', {
      values: { title: 'Phiếu thử', amount: 500 },
    });
    expect(created.status).toBe(201);
    const recordId = created.body.data.id as string;
    await app.container
      .resolve(databaseManagerToken)
      .connection()
      .query.updateTable('testDocA')
      .set({ number: NUMBER })
      .where('id', '=', recordId)
      .execute();
    const search = app.container.resolve(databaseManagerToken).connection();
    await search.query
      .updateTable('testDocA')
      .set({ searchText: `|${NUMBER}|` })
      .where('id', '=', recordId)
      .execute()
      .catch(() => undefined);
    return {
      admin,
      editor: sessions.editor!,
      editorId: ids.editor!,
      reader: sessions.reader!,
      readerId: ids.reader!,
      noAssistant: ids.noAssistant!,
      blind: ids.blind!,
      plain: ids.plain!,
      recordId,
    };
  })();
  return built;
}

/** Runs a tool the way the chat does: with the authorization of the person, resolved from their user id. */
function runner(app: Application) {
  const configurator =
    app.container.resolve(agentsToken).onlineAgent.configurator;
  const authorization = app.container.resolve(authorizationToken);
  const contextOf = async (userId: string): Promise<OnlineAgentToolContext> => {
    const principal = { type: 'user', id: userId };
    const subjects = [
      { type: 'authenticated', id: '*' },
      ...(await authorization.subjects.resolveFor(principal)),
    ];
    return {
      user: { id: userId },
      authorization: authorization.for({ principal, subjects }),
      credentials: {},
      sessionId: 'test',
      signal: new AbortController().signal,
    } as unknown as OnlineAgentToolContext;
  };
  return {
    configurator,
    contextOf,
    async run(tool: string, userId: string, input: unknown) {
      const definition = configurator.toolDefinition(tool, app.container);
      expect(definition).toBeDefined();
      return (await definition!.execute!(
        input as never,
        {
          toolCallId: 'x',
          messages: [],
          context: await contextOf(userId),
        } as never,
      )) as any;
    },
  };
}

test('approval_flow_read: for who may read the flows, with the fields, the roles and what the checker finds', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const { run } = runner(app);
  const answer = await run(APPROVAL_TOOLS.read, w.readerId, { type: 'A' });
  expect(answer).toMatchObject({
    type: 'A',
    saved: false,
    graph: { schema: 2 },
    issues: [],
    canPropose: false,
  });
  expect(answer.fields.map((field: { name: string }) => field.name)).toContain(
    'amount',
  );
  const editor = await run(APPROVAL_TOOLS.read, w.editorId, { type: 'A' });
  expect(editor.canPropose).toBe(true);
  // Nobody without the process settings reads a flow, whatever else they hold.
  await expect(
    run(APPROVAL_TOOLS.read, w.plain, { type: 'A' }),
  ).rejects.toThrow('quyền xem luồng duyệt');
  await expect(
    run(APPROVAL_TOOLS.read, w.readerId, { type: 'nope' }),
  ).rejects.toThrow('Không có loại chứng từ');
});

test('approval_flow_propose: only for who edits flows and may use the assistant, checked as a save is, and it saves nothing', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const { run } = runner(app);
  const graph = templateGraph('two', WORDS);
  const input = { type: 'A', graph, changes: ['Thêm bước Cấp trên.'] };
  // Reading the flow is not enough, and neither is editing it without the assistant.
  await expect(run(APPROVAL_TOOLS.propose, w.readerId, input)).rejects.toThrow(
    'không có quyền sửa luồng',
  );
  await expect(
    run(APPROVAL_TOOLS.propose, w.noAssistant, input),
  ).rejects.toThrow('không có quyền sửa luồng');
  await expect(run(APPROVAL_TOOLS.propose, w.plain, input)).rejects.toThrow(
    'quyền xem luồng duyệt',
  );

  const proposed = await run(APPROVAL_TOOLS.propose, w.editorId, {
    ...input,
    baseRevision: 3,
  });
  expect(proposed).toMatchObject({
    type: 'A',
    changes: ['Thêm bước Cấp trên.'],
    baseRevision: 3,
    graph: { schema: 2 },
  });
  expect(proposed.issues).toEqual(expect.any(Array));

  // A role the company does not have, and a field the type lacks, come back as an error for the model to ask about.
  const step = graph.nodes.find((node) => node.kind === 'step')!;
  const withRole = {
    ...graph,
    nodes: graph.nodes.map((node) =>
      node === step
        ? { ...node, who: [{ kind: 'role', role: 'khong-co-vai-tro-nay' }] }
        : node,
    ),
  };
  await expect(
    run(APPROVAL_TOOLS.propose, w.editorId, { ...input, graph: withRole }),
  ).rejects.toThrow('khong-co-vai-tro-nay');
  const byField = templateGraph('ranges', WORDS, {
    field: 'khongCoTruongNay',
    bound: 100,
  });
  await expect(
    run(APPROVAL_TOOLS.propose, w.editorId, { ...input, graph: byField }),
  ).rejects.toThrow(/khongCoTruongNay|field/u);

  // No tool of the scope saves, and the proposal wrote nothing.
  expect(
    Object.values(APPROVAL_TOOLS).some((name) => /save|put/u.test(name)),
  ).toBe(false);
  const saved = await app.container
    .resolve(approvalServiceToken)
    .getTypeFlow('A');
  expect(saved.flowId).toBeNull();
  expect(saved.version).toBe(0);
});

test('approval_route and approval_run_status by document number: a document the person may not view is answered as not found or not allowed, never described', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const { run } = runner(app);
  const route = await run(APPROVAL_TOOLS.route, w.readerId, {
    type: 'A',
    documentNo: NUMBER,
  });
  expect(route).toMatchObject({ type: 'A', document: NUMBER, on: 'saved' });
  expect(route.steps).toEqual([]);
  const status = await run(APPROVAL_TOOLS.runStatus, w.readerId, {
    type: 'A',
    documentNo: NUMBER,
  });
  expect(status).toMatchObject({
    type: 'A',
    document: NUMBER,
    run: null,
    waiting: [],
    failedFollowUps: 0,
  });

  // `blind` reads the flows but has no view on A: both tools answer the same refusal as for a number that does not exist.
  const refusal = 'không có quyền xem chứng từ';
  await expect(
    run(APPROVAL_TOOLS.route, w.blind, { type: 'A', documentNo: NUMBER }),
  ).rejects.toThrow(refusal);
  await expect(
    run(APPROVAL_TOOLS.runStatus, w.blind, { type: 'A', documentNo: NUMBER }),
  ).rejects.toThrow(refusal);
  await expect(
    run(APPROVAL_TOOLS.route, w.readerId, { type: 'A', documentNo: 'NO-SUCH' }),
  ).rejects.toThrow(refusal);
  // Typed values need no document: the same person may try them, over the diagram on the page.
  const typed = await run(APPROVAL_TOOLS.route, w.blind, {
    type: 'A',
    values: { amount: 500 },
    graph: templateGraph('two', WORDS),
  });
  expect(typed).toMatchObject({ type: 'A', on: 'draft', document: null });
  expect(typed.values).toEqual({ amount: 500 });
  // Without a document or values there is nothing to try.
  await expect(
    run(APPROVAL_TOOLS.route, w.readerId, { type: 'A' }),
  ).rejects.toThrow('Cho số chứng từ');
});

test('the scope, the page context kind and the guide: the tools sit in one native scope, the flow resolves for readers only, the guide follows the context', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const { configurator, contextOf } = runner(app);
  const agents = app.container.resolve(agentsToken);
  expect(nativeChatScopes).toContain(APPROVAL_SCOPE);
  const context = await contextOf(w.readerId);
  expect((await configurator.resolve(context, {})).tool).toEqual([]);
  const scoped = await configurator.resolve(context, {
    scope: [APPROVAL_SCOPE],
  });
  expect([...scoped.tool].sort()).toEqual(Object.values(APPROVAL_TOOLS).sort());
  // The guide is told only when the page context names a flow.
  expect(scoped.systemPrompt).not.toContain('KHÔNG BAO GIỜ');
  const onFlow = await configurator.resolve(
    {
      ...context,
      business: { items: [{ kind: APPROVAL_CONTEXT_KIND, id: 'A' }] },
    } as never,
    { scope: [APPROVAL_SCOPE] },
  );
  expect(onFlow.systemPrompt).toContain('KHÔNG BAO GIỜ');
  expect(onFlow.systemPrompt).toContain('Lưu luồng');

  const connection = app.container.resolve(databaseManagerToken).connection();
  const pageOf = (id: string) => ({
    route: '/settings/process/definitions/A',
    items: [{ kind: APPROVAL_CONTEXT_KIND, id }],
  });
  const resolved = await agents.conversations.contextKinds.resolve(
    connection,
    w.readerId,
    pageOf('A'),
  );
  expect(resolved.items.map((item) => item.id)).toEqual(['A']);
  // A person with no right to read the flows, and a type that does not exist, drop without a word.
  const plain = await agents.conversations.contextKinds.resolve(
    connection,
    w.plain,
    pageOf('A'),
  );
  expect(plain.items).toEqual([]);
  const unknown = await agents.conversations.contextKinds.resolve(
    connection,
    w.readerId,
    pageOf('nope'),
  );
  expect(unknown.items).toEqual([]);
  expect(agents.actions.keys()).toContain(APPROVAL_FLOW_ACTION);
  // The plugin has one action source: adding ours must leave the report actions in it.
  expect(agents.actions.keys()).toContain('user/read');
});

test('draft: 401, 403 without approvalFlows, 400 on a bad body; with a model answer a diagram of schema 2, or a question, and nothing saved', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const anonymous = await testApp.request('/process/types/A/draft', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'http://localhost',
    },
    body: JSON.stringify({ text: 'dưới 5 triệu trưởng phòng duyệt' }),
  });
  expect(anonymous.status).toBe(401);
  // Reading the process is not enough: a draft names a flow, so it needs the right to edit it.
  expect(
    (await api(w.reader, '/process/types/A/draft', { text: 'một người duyệt' }))
      .status,
  ).toBe(403);
  expect(
    (await api(w.editor, '/process/types/A/draft', { text: 'x' })).status,
  ).toBe(400);
  // The old body (`roles`) is gone: the server knows the company's roles itself.
  expect(
    (
      await api(w.editor, '/process/types/A/draft', {
        text: 'một người duyệt',
        roles: [{ key: 'a', title: 'A' }],
      })
    ).status,
  ).toBe(400);
  // The test application has no chat model: the answer is a refusal in the standard body, never a 500.
  const refused = await api(w.editor, '/process/types/A/draft', {
    text: 'một người duyệt',
  });
  expect([412, 400, 503]).toContain(refused.status);

  // A model answers (stood in for): the diagram is built and checked as a save would, with one line per change.
  const online = app.container.resolve(agentsToken).onlineAgent;
  const prompts: string[] = [];
  let answer: unknown;
  const spy = vi.spyOn(online, 'background').mockImplementation((() =>
    Promise.resolve({
      run: (messages: { content: string }[]) => {
        prompts.push(messages[0]!.content);
        return Promise.resolve();
      },
      get: () => Promise.resolve(answer),
    })) as never);
  try {
    answer = {
      question: null,
      changes: ['Một bước: Trưởng đơn vị của người lập.'],
      graph: templateGraph('one', WORDS),
    };
    const drawn = await api(w.editor, '/process/types/A/draft', {
      text: 'một người duyệt',
      at: 'đầu luồng',
    });
    expect(drawn.status).toBe(200);
    expect(drawn.body.data).toMatchObject({
      graph: { schema: 2 },
      changes: ['Một bước: Trưởng đơn vị của người lập.'],
      issues: expect.any(Array),
    });
    expect(drawn.body.data.question).toBeUndefined();
    // The position and the page's diagram reach the model, and the person's words go in as data.
    expect(prompts[0]).toContain('đầu luồng');
    expect(prompts[0]).toContain('"nodes"');

    // "Thêm giám đốc khi số tiền lớn": the amount and the role are not said, so the model asks and nothing is drawn.
    answer = {
      question: 'Số tiền lớn là từ bao nhiêu, và giám đốc là vai trò nào?',
      changes: [],
      graph: null,
    };
    const asked = await api(w.editor, '/process/types/A/draft', {
      text: 'thêm giám đốc khi số tiền lớn',
    });
    expect(asked.status).toBe(200);
    expect(asked.body.data.question).toContain('Số tiền lớn');
    expect(asked.body.data.graph).toBeUndefined();

    // A diagram that does not hold together is refused twice, with the reason told to the model the second time.
    prompts.length = 0;
    answer = {
      question: null,
      changes: ['x'],
      graph: 'đây không phải là sơ đồ',
    };
    const broken = await api(w.editor, '/process/types/A/draft', {
      text: 'một người duyệt',
    });
    expect(broken.status).toBe(503);
    expect(broken.body.error?.reason).toBe('AI_FAILED');
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain('previous diagram was refused');
  } finally {
    spy.mockRestore();
  }
  const saved = await app.container
    .resolve(approvalServiceToken)
    .getTypeFlow('A');
  expect(saved.version).toBe(0);
});
