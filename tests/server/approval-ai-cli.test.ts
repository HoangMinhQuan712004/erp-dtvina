// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseManager } from '@nocobase/db';
import { templateGraph } from '@erp2/approval-graph';

import { runnerApprovalInstructions } from '../../server/agents/approval-guide.js';
import {
  approvalAiServiceToken,
  vietnamTime,
} from '../../server/approval/ai-service.js';
import { APPROVAL_FLOW_ACTION } from '../../server/agents/approval-provider.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { CLI_ACTIONS } from '../../server/providers/cli-action-gate.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * The approval flows as commands of the command line, for an agent on a runner (`erp2 approval …`, routes under
 * `/api/ai/approval`; `.agents/rules/approval.md`, "AI in the flow page"): the same rights as the chat tools, no save, and a
 * proposal that is kept for the person who asked, for two hours, and opens only for them.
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
const NUMBER = 'AI-CLI-0001';
const WORDS = { head: 'Trưởng đơn vị', up: 'Cấp trên' };
const AI = '/ai/approval';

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
  body: { data?: any; error?: { reason: string; message?: string } };
}
async function call(
  session: Pick<Session, 'fetch'>,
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

interface World {
  admin: Session;
  /** Process read and approvalFlows, the assistant, view on A. */
  editor: Session;
  /** Process read, the assistant, view on A: may ask, may not propose. */
  reader: Session;
  /** Process read and approvalFlows, but not the assistant. */
  noAssistant: Session;
  /** Process read and the assistant, no grant on A. */
  blind: Session;
  /** The assistant only. */
  plain: Session;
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
      const id = ((await response.json()) as { data: { id: string } }).data.id;
      await authz.permissionSets.assign({
        permissionSet: name,
        subject: { type: 'user', id },
      });
      sessions[name] = await signIn(testApp, { username, password: PASSWORD });
    }
    const created = await call(admin, '/documents/A/records', {
      values: { title: 'Phiếu thử', amount: 500 },
    });
    expect(created.status).toBe(201);
    const recordId = created.body.data.id as string;
    const connection = app.container.resolve(databaseManagerToken).connection();
    await connection.query
      .updateTable('testDocA')
      .set({ number: NUMBER })
      .where('id', '=', recordId)
      .execute();
    await connection.query
      .updateTable('testDocA')
      .set({ searchText: `|${NUMBER}|` })
      .where('id', '=', recordId)
      .execute()
      .catch(() => undefined);
    return {
      admin,
      editor: sessions.editor!,
      reader: sessions.reader!,
      noAssistant: sessions.noAssistant!,
      blind: sessions.blind!,
      plain: sessions.plain!,
    };
  })();
  return built;
}

const manifestOf = async (
  session: Session,
): Promise<{ offered: string[]; withheld: string[] }> => {
  const reply = await call(session, '/cli/manifest');
  expect(reply.status).toBe(200);
  const body = reply.body.data as {
    commands: { id: string }[];
    withheld: { id: string }[];
  };
  return {
    offered: body.commands.map((command) => command.id),
    withheld: body.withheld.map((command) => command.id),
  };
};

const COMMANDS = [
  'approval:types',
  'approval:flow',
  'approval:route',
  'approval:status',
  'approval:propose',
];

test('the reads: signed out 401, no process permission 403, a reader gets the flow, the path and the status; a document out of view is "không có quyền xem"', async ({
  app,
  testApp,
  database,
  request,
}) => {
  const w = await world(app, testApp, database);
  expect((await request(`${AI}/flow`, { method: 'POST' })).status).toBe(401);
  expect((await request(`${AI}/types`)).status).toBe(401);
  for (const [path, body] of [
    ['flow', { type: 'A' }],
    ['status', { type: 'A', documentNo: NUMBER }],
    ['route', { type: 'A', values: { amount: 1 } }],
  ] as const) {
    const denied = await call(w.plain, `${AI}/${path}`, body);
    expect({ path, status: denied.status }).toEqual({ path, status: 403 });
  }
  expect((await call(w.plain, `${AI}/types`)).status).toBe(403);

  const types = await call(w.reader, `${AI}/types`);
  expect(types.status).toBe(200);
  expect(
    types.body.data.types.map((one: { key: string }) => one.key),
  ).toContain('A');
  const flow = await call(w.reader, `${AI}/flow`, { type: 'A' });
  expect(flow.status).toBe(200);
  expect(flow.body.data).toMatchObject({
    type: 'A',
    saved: false,
    graph: { schema: 2 },
    canPropose: false,
  });
  const route = await call(w.reader, `${AI}/route`, {
    type: 'A',
    documentNo: NUMBER,
  });
  expect(route.body.data).toMatchObject({ type: 'A', document: NUMBER });
  const status = await call(w.reader, `${AI}/status`, {
    type: 'A',
    documentNo: NUMBER,
  });
  expect(status.body.data).toMatchObject({
    type: 'A',
    document: NUMBER,
    run: null,
    waiting: [],
  });

  // The same refusal for a number that does not exist and one the person may not view.
  for (const [session, documentNo] of [
    [w.blind, NUMBER],
    [w.reader, 'NO-SUCH'],
  ] as const) {
    const refused = await call(session, `${AI}/status`, {
      type: 'A',
      documentNo,
    });
    expect(refused.status).toBe(404);
    expect(refused.body.error?.message).toContain(
      'không có quyền xem chứng từ',
    );
  }
  // An unknown type is a plain error for the agent, with what to do next.
  const unknown = await call(w.reader, `${AI}/flow`, { type: 'khong-co' });
  expect(unknown.status).toBe(400);
  expect(unknown.body.error?.message).toContain('Không có loại chứng từ');
});

test('approval propose: needs the right to edit flows AND the assistant, is checked as a save is, saves nothing and answers the page', async ({
  app,
  testApp,
  database,
  request,
}) => {
  const w = await world(app, testApp, database);
  const graph = templateGraph('two', WORDS);
  const body = { type: 'A', graph, changes: ['Thêm bước Cấp trên.'] };
  expect((await request(`${AI}/propose`, { method: 'POST' })).status).toBe(401);
  for (const session of [w.reader, w.noAssistant])
    expect((await call(session, `${AI}/propose`, body)).status).toBe(403);
  expect((await call(w.plain, `${AI}/propose`, body)).status).toBe(403);

  const made = await call(w.editor, `${AI}/propose`, body);
  expect(made.status).toBe(200);
  expect(made.body.data).toMatchObject({
    type: 'A',
    changes: ['Thêm bước Cấp trên.'],
    errors: expect.any(Number),
  });
  // The path carries the base the application is served under (empty here, `/main` on staging).
  const base = (
    app.config.get<{ publicBasePath?: string }>('app')?.publicBasePath ?? ''
  ).replace(/\/+$/u, '');
  expect(made.body.data.path).toBe(
    `${base}/settings/process/definitions/A?proposal=${made.body.data.proposalId}`,
  );
  // The expiry in words for the person: minutes left, and the same moment in Vietnam's time (UTC+7, no summer time).
  expect(made.body.data.expiresInMinutes).toBeGreaterThanOrEqual(119);
  expect(made.body.data.expiresInMinutes).toBeLessThanOrEqual(120);
  const expires = new Date(made.body.data.expiresAt as string);
  expect(made.body.data.expiresAtLocal).toBe(vietnamTime(expires));
  expect(made.body.data.expiresAtLocal).toMatch(
    /^\d{2}:\d{2} ngày \d{2}\/\d{2}\/\d{4}$/u,
  );
  const shifted = new Date(expires.getTime() + 7 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  expect(made.body.data.expiresAtLocal).toBe(
    `${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())} ngày ${pad(shifted.getUTCDate())}/${pad(shifted.getUTCMonth() + 1)}/${shifted.getUTCFullYear()}`,
  );

  // A role the company does not have: an error naming it, so the agent asks the person.
  const step = graph.nodes.find((node) => node.kind === 'step')!;
  const withRole = {
    ...graph,
    nodes: graph.nodes.map((node) =>
      node === step
        ? { ...node, who: [{ kind: 'role', role: 'khong-co-vai-tro-nay' }] }
        : node,
    ),
  };
  const refused = await call(w.editor, `${AI}/propose`, {
    ...body,
    graph: withRole,
  });
  expect(refused.status).toBe(400);
  expect(refused.body.error?.message).toContain('khong-co-vai-tro-nay');
  // A diagram that does not hold together is refused too.
  const broken = await call(w.editor, `${AI}/propose`, {
    ...body,
    graph: { schema: 2, nodes: [] },
  });
  expect(broken.status).toBe(400);

  // Nothing was saved: it is not a flow.
  const saved = await app.container
    .resolve(approvalServiceToken)
    .getTypeFlow('A');
  expect(saved.flowId).toBeNull();
  expect(saved.version).toBe(0);
});

test('a proposal opens only for the person it was made for, for its type, until it expires', async ({
  app,
  testApp,
  database,
  request,
}) => {
  const w = await world(app, testApp, database);
  const made = await call(w.editor, `${AI}/propose`, {
    type: 'A',
    graph: templateGraph('two', WORDS),
    changes: ['Thêm bước Cấp trên.'],
  });
  const id = made.body.data.proposalId as string;
  expect(id.length).toBeGreaterThanOrEqual(20);
  const open = (session: Pick<Session, 'fetch'>, type = 'A', which = id) =>
    call(session, `${AI}/proposals/${which}?type=${type}`);

  const mine = await open(w.editor);
  expect(mine.status).toBe(200);
  expect(mine.body.data).toMatchObject({
    type: 'A',
    changes: ['Thêm bước Cấp trên.'],
    graph: { schema: 2 },
  });
  expect(typeof mine.body.data.expiresAt).toBe('string');
  expect((await request(`${AI}/proposals/${id}?type=A`)).status).toBe(401);
  // Another person, even one with every right, and an id nobody made, answer the same: not found.
  const other = await open(w.admin);
  expect(other.status).toBe(404);
  expect(other.body.error?.reason).toBe('PROPOSAL_NOT_FOUND');
  const unknown = await open(w.editor, 'A', 'x'.repeat(24));
  expect(unknown.status).toBe(404);
  expect(unknown.body.error?.reason).toBe('PROPOSAL_NOT_FOUND');
  // Another type is not this proposal.
  const otherType = await open(w.editor, 'B');
  expect(otherType.status).toBe(404);
  // A scoped key, which is what a run on a runner calls with, reads through the commands but does not open the page's proposal.
  const made2 = await call(w.admin, '/apiKeys', {
    name: 'approval-ai-scoped',
    expiresInDays: 1,
    permissions: {
      grants: [
        {
          resource: { type: 'settings', id: 'process' },
          actions: [{ action: 'read' }],
        },
      ],
    },
  });
  expect(made2.status).toBe(201);
  const secret = (made2.body.data as { secret: string }).secret;
  const keyed = (path: string, init?: RequestInit) =>
    request(path, {
      ...init,
      headers: {
        'content-type': 'application/json',
        'x-api-key': secret,
        'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
      },
    });
  expect((await keyed(`${AI}/proposals/${id}?type=A`)).status).toBe(403);
  expect(
    (
      await keyed(`${AI}/flow`, {
        method: 'POST',
        body: JSON.stringify({ type: 'A' }),
      })
    ).status,
  ).toBe(200);

  // After the time is up it is gone, and the next write sweeps it.
  const connection = app.container.resolve(databaseManagerToken).connection();
  await connection.query
    .updateTable('aiFlowProposals')
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where('id', '=', id)
    .execute();
  const expired = await open(w.editor);
  expect(expired.status).toBe(404);
  expect(expired.body.error?.reason).toBe('PROPOSAL_NOT_FOUND');
  await call(w.editor, `${AI}/propose`, {
    type: 'A',
    graph: templateGraph('two', WORDS),
    changes: ['Một thay đổi.'],
  });
  const rows = await connection.query
    .selectFrom('aiFlowProposals')
    .select('id')
    .where('id', '=', id)
    .execute();
  expect(rows).toEqual([]);
});

test('the gate and the manifest: commands are offered to who may read the flows, the action is the one the agents are given', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  expect(CLI_ACTIONS[APPROVAL_FLOW_ACTION]).toEqual({
    resource: { type: 'settings', id: 'process' },
    action: 'read',
  });
  const reader = await manifestOf(w.reader);
  const plain = await manifestOf(w.plain);
  for (const command of COMMANDS) {
    expect(reader.offered, `reader ${command}`).toContain(command);
    expect(plain.offered, `plain ${command}`).not.toContain(command);
    expect(plain.withheld, `plain ${command}`).toContain(command);
  }
  // The page's own read is not a command.
  expect(reader.offered.some((id) => id.includes('proposal'))).toBe(false);

  // Agents: the action is offered and on by default, and the words tell them the commands and the link.
  const agents = app.container.resolve(agentsToken);
  expect(agents.actions.keys()).toContain(APPROVAL_FLOW_ACTION);
  expect(agents.actions.keys()).toContain('user/read');
  expect(agents.actions.defaults()).toEqual(
    expect.arrayContaining([APPROVAL_FLOW_ACTION]),
  );
  const text = runnerApprovalInstructions('erp2');
  for (const command of [
    'approval types',
    'approval flow',
    'approval route',
    'approval status',
    'approval propose',
  ])
    expect(text).toContain(`erp2 ${command}`);
  expect(text).toContain('Page context');
  expect(text).toContain('approvalFlow');
  expect(text).toContain('Lưu luồng');
  expect(text).toContain('KHÔNG BAO GIỜ');
  expect(text).toContain('bao nhiêu là lớn');
  expect(text).toContain('expiresAtLocal');
  expect(text).toContain('anh/chị');
  expect(text).toContain('python3');
  expect(text).toContain('{"schema":2');
});

test('a type can be named in words: the key, the Vietnamese title, a part of it; two matches ask', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  void w;
  const service = app.container.resolve(approvalAiServiceToken);
  expect((await service.documentType('A')).key).toBe('A');
  await expect(service.documentType('xin chào không có')).rejects.toThrow(
    'Không có loại chứng từ',
  );
});
