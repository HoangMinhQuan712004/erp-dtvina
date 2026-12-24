// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * Approval flows as a branching diagram (docs/design/luong-duyet-dag.md; .agents/rules/approval.md, "Luồng duyệt là sơ
 * đồ"): the flow API of a type, parallel steps (two people deciding at once), a rejection that goes back to a step,
 * "gửi lại thì duyệt tiếp" along a changed path and `resolve` with `rejectAt`. Each scenario saves its own diagram as the
 * flow of the fake type A, one after the other (the tests of a file run in turn).
 */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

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
const PASSWORD = 'Member-test-123!';
const settle = (app: Application) =>
  app.container.resolve(noticeOutboxToken).idle();

interface Reply {
  status: number;
  body: {
    data?: unknown;
    error?: {
      reason: string;
      metadata?: Record<string, unknown>;
      fieldViolations?: { field: string }[];
    };
  };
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

const PEOPLE = ['maker', 'p1', 'p2', 'p3', 'p4', 'p5'] as const;
type Person = (typeof PEOPLE)[number];
interface World {
  admin: Session;
  as: Record<Person, Session>;
  ids: Record<Person, string>;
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
    const ids = {} as Record<Person, string>;
    const usernames = {} as Record<Person, string>;
    for (const name of PEOPLE) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send({
          name: `Người ${name}`,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      usernames[name] = username;
    }
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'maker',
      grants: [
        {
          resource: { type: 'composite', id: 'doc.A' },
          actions: [
            ['view', 'erp.personal'],
            ['create', null],
            ['update', 'erp.personal'],
            ['submit', 'erp.personal'],
            ['cancel', 'erp.personal'],
            ['group.N1.edit', 'erp.all'],
          ].map(([action, scope]) => ({
            action,
            policy: {
              type: 'composite',
              scopes: scope ? { records: scope } : {},
            },
          })),
        },
      ] as never,
    });
    for (const name of PEOPLE)
      await authz.permissionSets.assign({
        permissionSet: 'maker',
        subject: { type: 'user', id: ids[name] },
      });
    const as = {} as Record<Person, Session>;
    for (const name of PEOPLE)
      as[name] = await signIn(testApp, {
        username: usernames[name],
        password: PASSWORD,
      });
    return { admin, as, ids };
  })();
  return built;
}

// ---------------------------------------------------------------------------------------------------------------------
// Diagrams
// ---------------------------------------------------------------------------------------------------------------------

type Node = Record<string, unknown>;
const stepNode = (
  id: string,
  next: string,
  who: string,
  extra: Node = {},
): Node => ({
  id,
  kind: 'step',
  next,
  title: `Bước ${id}`,
  who: [{ kind: 'user', userIds: [who] }],
  ...extra,
});
const graphOf = (first: string, ...nodes: Node[]) => ({
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: first },
    ...nodes,
    { id: 'end', kind: 'end' },
  ],
});

/** Saves the diagram as the flow of A, on top of whatever version is there. */
async function save(admin: Session, definition: unknown): Promise<number> {
  const now = await api(admin, '/approvals/types/A/flow');
  expect(now.status).toBe(200);
  const reply = await api(
    admin,
    '/approvals/types/A/flow',
    {
      definition,
      expectedVersion: (now.body.data as { version: number }).version,
    },
    'PUT',
  );
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
  return (reply.body.data as { version: number }).version;
}

async function submitted(
  session: Session,
  tag: string,
  values: Record<string, unknown> = {},
): Promise<string> {
  const made = await api(session, '/documents/A/records', {
    values: { title: tag, ...values },
  });
  expect(made.status).toBe(201);
  const id = (made.body.data as { id: string }).id;
  const reply = await api(
    session,
    `/documents/A/records/${id}/transitions/submit`,
    {},
  );
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
  return id;
}
const resubmit = (session: Session, id: string) =>
  api(session, `/documents/A/records/${id}/transitions/submit`, {});

interface InboxItem {
  taskId: string;
  recordId: string;
}
async function pending(session: Session, recordId: string) {
  const reply = await api(session, '/approvals/tasks?view=pending&limit=100');
  expect(reply.status).toBe(200);
  return (reply.body.data as { items: InboxItem[] }).items.filter(
    (item) => item.recordId === recordId,
  );
}
async function taskOf(session: Session, recordId: string): Promise<string> {
  const items = await pending(session, recordId);
  expect(items).toHaveLength(1);
  return items[0]!.taskId;
}
const act = (
  session: Session,
  taskId: string,
  action: string,
  body: Record<string, unknown> = {},
) => api(session, `/approvals/tasks/${taskId}/${action}`, body);
async function approves(session: Session, recordId: string): Promise<void> {
  const reply = await act(session, await taskOf(session, recordId), 'approve');
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
}
const rejects = async (
  session: Session,
  recordId: string,
  extra: Record<string, unknown> = {},
) =>
  act(session, await taskOf(session, recordId), 'reject', {
    reason: 'không đạt',
    ...extra,
  });

async function statusOf(
  connection: DatabaseConnection,
  id: string,
): Promise<string> {
  const row = await connection.query
    .selectFrom('testDocA')
    .select(['status'])
    .where('id', '=', id)
    .executeTakeFirst<{ status: string }>();
  return String(row?.status);
}

interface Progress {
  round: number;
  status: string;
  active: number[];
  levels: {
    index: number;
    node: string | null;
    after: number[];
    status: string;
    skipReason: string | null;
  }[];
}
async function progress(session: Session, id: string): Promise<Progress[]> {
  const reply = await api(session, `/approvals/documents/A/${id}/progress`);
  expect(reply.status).toBe(200);
  return reply.body.data as Progress[];
}
const statuses = (run: Progress) =>
  Object.fromEntries(run.levels.map((level) => [level.node, level.status]));

// ---------------------------------------------------------------------------------------------------------------------
// The flow of a type
// ---------------------------------------------------------------------------------------------------------------------

test('the flow of a type: read, save as the next version, refuse a stale version and a flow that cannot run', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const empty = await api(w.admin, '/approvals/types/A/flow');
  expect(empty.status).toBe(200);
  expect(empty.body.data).toMatchObject({
    version: 0,
    flowId: null,
    graph: { schema: 2 },
  });
  // Reading a flow takes the right to read the process, which an ordinary approver has not.
  expect((await api(w.as.p1, '/approvals/types/A/flow')).status).toBe(403);

  const graph = graphOf('s1', stepNode('s1', 'end', w.ids.p1));
  const first = await api(
    w.admin,
    '/approvals/types/A/flow',
    { definition: graph, expectedVersion: 0 },
    'PUT',
  );
  expect({ status: first.status, error: first.body.error }).toMatchObject({
    status: 200,
  });
  expect(first.body.data).toMatchObject({ version: 1 });
  // The same version again is stale now: 409 FLOW_CONFLICT.
  const stale = await api(
    w.admin,
    '/approvals/types/A/flow',
    { definition: graph, expectedVersion: 0 },
    'PUT',
  );
  expect(stale.status).toBe(409);
  expect(stale.body.error?.reason).toBe('FLOW_CONFLICT');
  const read = await api(w.admin, '/approvals/types/A/flow');
  expect(read.body.data).toMatchObject({
    version: 1,
    legacy: false,
    graph: { schema: 2 },
  });
  // A step with nobody to ask when nobody is found, wrongly joined: 400 FLOW_INVALID naming the node and the rule.
  const broken = graphOf('s1', stepNode('s1', 'nowhere', w.ids.p1));
  const refused = await api(
    w.admin,
    '/approvals/types/A/flow',
    { definition: broken, expectedVersion: 1 },
    'PUT',
  );
  expect(refused.status).toBe(400);
  expect(refused.body.error?.reason).toBe('FLOW_INVALID');
  expect(refused.body.error?.metadata).toMatchObject({
    code: expect.any(String),
  });
  // Saving needs the right to change flows; reading does not.
  expect(
    (
      await api(
        w.as.p1,
        '/approvals/types/A/flow',
        { definition: graph, expectedVersion: 1 },
        'PUT',
      )
    ).status,
  ).toBe(403);
  expect(
    (await api(w.admin, '/process/types/A/valueCounts?field=amount')).status,
  ).toBe(404);
});

test('the list and the helpers of the flow screens: summary per type, versions, the four templates, people who hold a role, people locked out', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const current = await api(w.admin, '/approvals/types/A/flow');
  const saved = await api(
    w.admin,
    '/approvals/types/A/flow',
    {
      definition: graphOf('s1', stepNode('s1', 'end', w.ids.p1)),
      expectedVersion: (current.body.data as { version: number }).version,
    },
    'PUT',
  );
  expect(saved.status).toBe(200);
  // The list of Luồng duyệt: a summary of the flow of each type (no query per type).
  const listed = await api(w.admin, '/process/types');
  const flow = (
    listed.body.data as { type: string; flow: Record<string, unknown> | null }[]
  ).find((item) => item.type === 'A')?.flow;
  expect(flow).toMatchObject({
    steps: 1,
    summary: { kind: 'chain' },
    issues: { errors: expect.any(Number) },
  });
  // The versions of the flow, newest first, for the Nhật ký tab.
  const versions = await api(w.admin, '/approvals/types/A/flowVersions');
  expect(versions.status).toBe(200);
  expect((versions.body.data as unknown[]).length).toBeGreaterThanOrEqual(1);
  expect((await api(w.as.p1, '/approvals/types/A/flowVersions')).status).toBe(
    403,
  );
  // The four templates are fixed; the client draws them.
  const suggestions = await api(w.admin, '/process/suggestions?type=A');
  expect((suggestions.body.data as { id: string }[]).map((x) => x.id)).toEqual([
    'one',
    'two',
    'ranges',
    'copy',
  ]);
  // People locked out of a flow: needs the right on delegations, never the ordinary approver.
  expect((await api(w.as.p1, '/approvals/admin/lockedApprovers')).status).toBe(
    403,
  );
  expect((await api(w.admin, '/approvals/admin/lockedApprovers')).status).toBe(
    200,
  );
});

// ---------------------------------------------------------------------------------------------------------------------
// Parallel steps
// ---------------------------------------------------------------------------------------------------------------------

function parallelDiagram(ids: Record<Person, string>, b: Node = {}) {
  return graphOf(
    's0',
    stepNode('s0', 'p', ids.p1, { returnTo: 'submitter' }),
    {
      id: 'p',
      kind: 'parallel',
      join: 'pj',
      whenAllEmpty: 'error',
      branches: [
        { key: 'a', active: true, next: 'sa' },
        { key: 'b', active: true, next: 'sb' },
      ],
    },
    stepNode('sa', 'pj', ids.p2),
    stepNode('sb', 'pj', ids.p3, b),
    { id: 'pj', kind: 'join', of: 'p', next: 's3' },
    stepNode('s3', 'end', ids.p4),
  );
}

test('two people deciding at once: the join opens the next step once, whoever comes last', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const connection = database.connection();
  await save(w.admin, parallelDiagram(w.ids));
  const id = await submitted(w.as.maker, 'parallel');
  await approves(w.as.p1, id);
  // Both branches wait at once.
  const [run] = await progress(w.as.maker, id);
  expect(run!.active.slice().sort()).toEqual([1, 2]);
  expect(statuses(run!)).toMatchObject({
    s0: 'passed',
    sa: 'active',
    sb: 'active',
    s3: 'waiting',
  });
  expect(run!.levels.find((level) => level.node === 's3')!.after).toEqual([
    1, 2,
  ]);
  // The two approvals arrive at the same moment.
  const [x, y] = await Promise.all([
    act(w.as.p2, await taskOf(w.as.p2, id), 'approve'),
    act(w.as.p3, await taskOf(w.as.p3, id), 'approve'),
  ]);
  expect([x.status, y.status]).toEqual([200, 200]);
  await settle(app);
  // The step after the join has one task, not two.
  const tasks = await connection.query
    .selectFrom('approvalTasks')
    .select(['id', 'assigneeId', 'status'])
    .where('recordId', '=', id)
    .where('assigneeId', '=', w.ids.p4)
    .execute<{ id: string; status: string }>();
  expect(tasks).toHaveLength(1);
  expect(tasks[0]!.status).toBe('pending');
  const [after] = await progress(w.as.maker, id);
  expect(after!.active).toEqual([3]);
  await approves(w.as.p4, id);
  expect(await statusOf(connection, id)).toBe('approved');
});

test('a rejection beside a parallel branch: back to the submitter closes the other branch; back to a step above the fork starts both again', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const connection = database.connection();

  // To the submitter: the whole run is returned and the open task of the other branch is no longer needed.
  await save(w.admin, parallelDiagram(w.ids));
  const a = await submitted(w.as.maker, 'return-submitter');
  await approves(w.as.p1, a);
  expect((await rejects(w.as.p3, a)).status).toBe(200);
  expect(await statusOf(connection, a)).toBe('returned');
  expect(await pending(w.as.p2, a)).toHaveLength(0);

  // To a step above the fork (`returnTo: step`): that step and everything after it, the other branch too, start again.
  await save(
    w.admin,
    parallelDiagram(w.ids, { returnTo: 'step', returnStep: 's0' }),
  );
  const b = await submitted(w.as.maker, 'return-step');
  await approves(w.as.p1, b);
  await approves(w.as.p2, b);
  expect((await rejects(w.as.p3, b)).status).toBe(200);
  expect(await statusOf(connection, b)).toBe('review');
  const [run] = await progress(w.as.maker, b);
  expect(run!.active).toEqual([0]);
  expect(statuses(run!)).toMatchObject({
    s0: 'active',
    sa: 'waiting',
    sb: 'waiting',
    s3: 'waiting',
  });
  // Round two of the step: p1 approves again and both branches open again, p2's earlier approval no longer counts.
  await approves(w.as.p1, b);
  expect(await pending(w.as.p2, b)).toHaveLength(1);
  expect(await pending(w.as.p3, b)).toHaveLength(1);
});

test('the step to go back to is skipped at run time: back to the nearest step passed before it, else to the submitter', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const connection = database.connection();
  // s1 (p1) -> s2 (nobody, skipped: whenEmpty skip) -> s3 (p3, goes back to s2).
  const diagram = graphOf(
    's1',
    stepNode('s1', 's2', w.ids.p1),
    {
      id: 's2',
      kind: 'step',
      next: 's3',
      title: 'Bước s2',
      who: [{ kind: 'role', role: 'nobody-holds-this' }],
      whenEmpty: 'skip',
    },
    stepNode('s3', 'end', w.ids.p3, { returnTo: 'step', returnStep: 's2' }),
  );
  await save(w.admin, diagram);
  const a = await submitted(w.as.maker, 'skipped-target');
  await approves(w.as.p1, a);
  expect((await rejects(w.as.p3, a)).status).toBe(200);
  // s2 was skipped: the nearest passed step before it, s1, is the place.
  expect(await statusOf(connection, a)).toBe('review');
  const [run] = await progress(w.as.maker, a);
  expect(run!.active).toEqual([0]);
  expect(statuses(run!)).toMatchObject({
    s1: 'active',
    s2: 'skipped',
    s3: 'waiting',
  });

  // Nothing passed before the skipped target: the submitter.
  await save(
    w.admin,
    graphOf(
      's2',
      {
        id: 's2',
        kind: 'step',
        next: 's3',
        title: 'Bước s2',
        who: [{ kind: 'role', role: 'nobody-holds-this' }],
        whenEmpty: 'skip',
      },
      stepNode('s3', 'end', w.ids.p3, { returnTo: 'step', returnStep: 's2' }),
    ),
  );
  const b = await submitted(w.as.maker, 'skipped-first');
  expect((await rejects(w.as.p3, b)).status).toBe(200);
  expect(await statusOf(connection, b)).toBe('returned');

  // The target passed: back to it.
  await save(
    w.admin,
    graphOf(
      's1',
      stepNode('s1', 's2', w.ids.p1),
      stepNode('s2', 's3', w.ids.p2),
      stepNode('s3', 'end', w.ids.p3, { returnTo: 'step', returnStep: 's1' }),
    ),
  );
  const c = await submitted(w.as.maker, 'passed-target');
  await approves(w.as.p1, c);
  await approves(w.as.p2, c);
  expect((await rejects(w.as.p3, c)).status).toBe(200);
  const [back] = await progress(w.as.maker, c);
  expect(back!.active).toEqual([0]);
  expect(statuses(back!)).toMatchObject({
    s1: 'active',
    s2: 'waiting',
    s3: 'waiting',
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Gửi lại thì duyệt tiếp
// ---------------------------------------------------------------------------------------------------------------------

test('resume: the steps before the rejected one stay passed; a changed path that no longer holds it starts from the top', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const connection = database.connection();
  // s0 (p1) -> by amount: big (>= 100): sb (p2, resume) | rest: sr (p3) -> s9 (p4).
  const diagram = graphOf(
    's0',
    stepNode('s0', 'c', w.ids.p1, { resubmit: 'resume' }),
    {
      id: 'c',
      kind: 'condition',
      join: 'cj',
      rule: { kind: 'rules' },
      branches: [
        {
          key: 'big',
          active: true,
          next: 'sb',
          when: [{ field: 'amount', op: 'gte', value: 100 }],
        },
        { key: 'rest', active: true, next: 'sr' },
      ],
    },
    stepNode('sb', 'cj', w.ids.p2, { resubmit: 'resume' }),
    stepNode('sr', 'cj', w.ids.p3, { resubmit: 'resume' }),
    { id: 'cj', kind: 'join', of: 'c', next: 's9' },
    stepNode('s9', 'end', w.ids.p4, { resubmit: 'resume' }),
  );
  await save(w.admin, diagram);

  // 1. Rejected at the last step, same path: s0 and sb stay passed, only s9 waits.
  const a = await submitted(w.as.maker, 'resume-same', { amount: 150 });
  await approves(w.as.p1, a);
  await approves(w.as.p2, a);
  expect((await rejects(w.as.p4, a)).status).toBe(200);
  expect(await statusOf(connection, a)).toBe('returned');
  expect((await resubmit(w.as.maker, a)).status).toBe(200);
  const [run2] = await progress(w.as.maker, a);
  expect(run2!.round).toBe(2);
  expect(statuses(run2!)).toMatchObject({
    s0: 'carried',
    sb: 'carried',
    s9: 'active',
  });

  // 2. Rejected inside the big branch, then the amount drops: the rejected step is not on the new path, so the run
  //    starts from the top and says why.
  const b = await submitted(w.as.maker, 'resume-path', { amount: 150 });
  await approves(w.as.p1, b);
  expect((await rejects(w.as.p2, b)).status).toBe(200);
  const patched = await api(
    w.as.maker,
    `/documents/A/records/${b}`,
    { values: { amount: 10 } },
    'PATCH',
  );
  expect({ status: patched.status, error: patched.body.error }).toMatchObject({
    status: 200,
  });
  expect((await resubmit(w.as.maker, b)).status).toBe(200);
  const [run] = await progress(w.as.maker, b);
  expect(run!.round).toBe(2);
  expect(run!.active).toEqual([0]);
  expect(statuses(run!)).toMatchObject({
    s0: 'active',
    sr: 'waiting',
    s9: 'waiting',
  });
  const row = await connection.query
    .selectFrom('approvalRuns')
    .select(['state'])
    .where('recordId', '=', b)
    .where('round', '=', 2)
    .executeTakeFirst<{ state: unknown }>();
  const state =
    typeof row!.state === 'string' ? JSON.parse(row!.state) : row!.state;
  expect((state as { route: { restartReason?: string } }).route).toMatchObject({
    restartReason: 'pathChanged',
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// Resolve
// ---------------------------------------------------------------------------------------------------------------------

test('resolve: the path, the approvers of each step and where a rejection goes; the diagram may be the one being edited', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const diagram = graphOf(
    's1',
    stepNode('s1', 'c', w.ids.p1),
    {
      id: 'c',
      kind: 'condition',
      join: 'cj',
      rule: { kind: 'rules' },
      branches: [
        {
          key: 'big',
          active: true,
          next: 's2',
          when: [{ field: 'amount', op: 'gte', value: 100 }],
        },
        { key: 'rest', active: true, next: 'cj' },
      ],
    },
    stepNode('s2', 'cj', w.ids.p2, { returnTo: 'step', returnStep: 's1' }),
    { id: 'cj', kind: 'join', of: 'c', next: 's3' },
    stepNode('s3', 'end', w.ids.p3, { returnTo: 'previous' }),
  );
  const resolve = (body: Record<string, unknown>) =>
    api(w.admin, '/process/types/A/resolve', {
      definition: diagram,
      submitterId: w.ids.maker,
      ...body,
    });
  const big = await resolve({ values: { amount: 500 } });
  expect(big.status).toBe(200);
  const bigData = big.body.data as {
    steps: { node: string; status: string; members: { id: string }[] }[];
    rejected: unknown;
  };
  expect(bigData.steps.map((step) => step.node)).toEqual(['s1', 's2', 's3']);
  expect(bigData.steps[1]!.members.map((member) => member.id)).toEqual([
    w.ids.p2,
  ]);
  expect(bigData.rejected).toBeNull();
  const small = await resolve({ values: { amount: 5 } });
  expect(
    (small.body.data as { steps: { node: string }[] }).steps.map(
      (step) => step.node,
    ),
  ).toEqual(['s1', 's3']);

  // Rejected at s2 (goes back to s1): s1 is the target and s1 .. s3 start again.
  const at2 = await resolve({ values: { amount: 500 }, rejectAt: 's2' });
  expect((at2.body.data as { rejected: unknown }).rejected).toMatchObject({
    target: 's1',
    resubmit: 'restart',
    reset: ['s1', 's2', 's3'],
  });
  // Rejected at s3 (the step before it, s2): only s2 and s3 start again.
  const at3 = await resolve({ values: { amount: 500 }, rejectAt: 's3' });
  expect((at3.body.data as { rejected: unknown }).rejected).toMatchObject({
    target: 's2',
    reset: ['s2', 's3'],
  });
  // The same on a small document: s2 is not on its path, the step before s3 is s1.
  const small3 = await resolve({ values: { amount: 5 }, rejectAt: 's3' });
  expect((small3.body.data as { rejected: unknown }).rejected).toMatchObject({
    target: 's1',
    reset: ['s1', 's3'],
  });
  // A diagram that cannot be saved is refused before any work.
  expect(
    (
      await api(w.admin, '/process/types/A/resolve', {
        definition: { schema: 2, nodes: [] },
        values: {},
      })
    ).status,
  ).toBe(400);
});

test('the label of the send step follows the road of this document: nobody on it, "confirm"', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  await save(
    w.admin,
    graphOf(
      'c',
      {
        id: 'c',
        kind: 'condition',
        join: 'cj',
        rule: { kind: 'rules' },
        branches: [
          {
            key: 'big',
            active: true,
            next: 's1',
            when: [{ field: 'amount', op: 'gte', value: 100 }],
          },
          { key: 'rest', active: true, next: 'cj' },
        ],
      },
      stepNode('s1', 'cj', w.ids.p1),
      { id: 'cj', kind: 'join', of: 'c', next: 'end' },
    ),
  );
  const label = async (amount: number) => {
    const made = await api(w.as.maker, '/documents/A/records', {
      values: { title: `road-${amount}`, amount },
    });
    const { id } = made.body.data as { id: string };
    const seen = await api(w.as.maker, `/documents/A/records/${id}/process`);
    return (seen.body.data as { submitLabel: string }).submitLabel;
  };
  expect(await label(10)).toBe('confirm');
  expect(await label(150)).toBe('submit');
});
