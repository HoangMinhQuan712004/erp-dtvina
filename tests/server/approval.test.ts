// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import { noticeOutboxToken } from '../../server/approval/outbox.js';
import { approvalServiceToken } from '../../server/approval/service.js';
import { registerFakeTypes } from './documents-fixture.js';
import { keyed, operationKey } from './submission-fixture.js';

/**
 * The approval engine (approval.md; build-plan.md, phase 9, "Tình huống" and "Hiệu năng") on the fake type A. Every
 * scenario has its own flow, chosen by a condition on the document's title, so the flows of one test never apply to
 * another; the default flow of A has no level.
 */
// The world (45 people with units and sessions) is built by the first test that runs; slow on a loaded machine, either dialect.
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    // The approval notices go to the Inbox (approval.md, "Thông báo"); push and email are not configured here.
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
/** Notices leave through the outbox in a job after the commit (perf-background.md, B1): wait until it is empty. */
const settle = (app: Application) =>
  app.container.resolve(noticeOutboxToken).idle();
const HOUR = 60 * 60 * 1000;

interface Reply {
  status: number;
  body: {
    data?: unknown;
    error?: { reason: string; fieldViolations?: { field: string }[] };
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

const PEOPLE = [
  // Phòng 1 > Phòng 2 > Phòng 4 > Phòng 5, Phòng 3 under Phòng 1 (approval.md, "Nhóm trong cấp").
  'an',
  'chi',
  'cong',
  'cam',
  'cuong',
  'dung',
  'dat',
  // Phòng Kỹ thuật and the council of the 80-million example.
  'anh',
  'binh',
  'lan',
  'minh',
  'gd',
  'pgd',
  'ktt',
  'hung',
  // Approvers of the smaller scenarios, each used by one test.
  ...Array.from({ length: 37 }, (_, index) => `p${index + 1}`),
] as const;
type Person = (typeof PEOPLE)[number];

interface World {
  admin: Session;
  as: Record<Person, Session>;
  ids: Record<Person, string>;
  names: Map<string, string>;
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
    const names = new Map<string, string>();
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
      names.set(ids[name], `Người ${name}`);
    }
    const units = [
      { id: 'g1', title: 'Phòng 1', headId: ids.an },
      { id: 'g2', title: 'Phòng 2', parentId: 'g1' },
      { id: 'g3', title: 'Phòng 3', parentId: 'g1', headId: ids.cuong },
      {
        id: 'g4',
        title: 'Phòng 4',
        parentId: 'g2',
        headId: ids.chi,
        deputyIds: [ids.cong, ids.cam],
      },
      { id: 'g5', title: 'Phòng 5', parentId: 'g4', headId: ids.dung },
      { id: 'kt', title: 'Phòng Kỹ thuật', headId: ids.binh },
    ];
    for (const unit of units)
      expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
    const members: [string, string[]][] = [
      ['g1', [ids.an]],
      ['g3', [ids.cuong]],
      ['g4', [ids.chi, ids.cong, ids.cam]],
      ['g5', [ids.dung, ids.dat]],
      ['kt', [ids.binh, ids.anh]],
    ];
    for (const [unit, userIds] of members)
      expect(
        (
          await admin.fetch(
            `/org/units/${unit}/members`,
            send({ userIds, primary: true }),
          )
        ).status,
      ).toBe(200);
    const authz = app.container.resolve(authorizationToken);
    // Everybody may write and send their own A; approving needs no role.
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
    // The council of the 80-million example: approvers by role.
    await authz.permissionSets.create({ key: 'council', grants: [] });
    for (const name of PEOPLE)
      await authz.permissionSets.assign({
        permissionSet: 'maker',
        subject: { type: 'user', id: ids[name] },
      });
    for (const name of ['gd', 'pgd', 'ktt'] as const)
      await authz.permissionSets.assign({
        permissionSet: 'council',
        subject: { type: 'user', id: ids[name] },
      });
    const as = {} as Record<Person, Session>;
    for (const name of PEOPLE)
      as[name] = await signIn(testApp, {
        username: usernames[name],
        password: PASSWORD,
      });
    const service = app.container.resolve(approvalServiceToken);
    flowMaker = {
      create: (tag, levels) =>
        service.createFlow(ids.dat, {
          type: 'A',
          title: tag,
          definition: {
            conditions: [{ field: 'title', op: 'eq', value: tag }],
            levels,
          },
        }),
    };
    return { admin, as, ids, names };
  })();
  return built;
}

interface Level {
  readonly title: string;
  readonly [key: string]: unknown;
}

/**
 * A flow of the first shape (levels) for the documents titled `tag`. The routes that made them left with the diagram
 * editor (docs/design/luong-duyet-dag.md, 8), but the engine still runs the flows of the first shape that open runs and
 * unconverted types carry, and these scenarios are about that engine: the flow is made through the service, as the
 * conversion migration leaves it.
 */
let flowMaker: { create: (tag: string, levels: Level[]) => Promise<string> };
async function flow(_admin: Session, tag: string, levels: Level[]) {
  return flowMaker.create(tag, levels);
}

const users = (...userIds: string[]) => ({ kind: 'user', userIds });

async function draft(
  session: Session,
  tag: string,
  values: Record<string, unknown> = {},
): Promise<string> {
  const reply = await api(session, '/documents/A/records', {
    values: { title: tag, ...values },
  });
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 201,
  });
  return (reply.body.data as { id: string }).id;
}

const step = (
  session: Session,
  id: string,
  transition: string,
  input: Record<string, unknown> = {},
) =>
  api(session, `/documents/A/records/${id}/transitions/${transition}`, input);

async function submitted(
  session: Session,
  tag: string,
  values: Record<string, unknown> = {},
): Promise<string> {
  const id = await draft(session, tag, values);
  const reply = await step(session, id, 'submit');
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status: 200,
  });
  return id;
}

interface InboxItem {
  taskId: string;
  recordId: string;
  kind: string;
  status: string;
  delegatedFrom: { id: string } | null;
  amount?: number | null;
}

async function inbox(
  session: Session,
  recordId: string,
  view = 'pending',
): Promise<InboxItem[]> {
  const reply = await api(session, `/approvals/tasks?view=${view}&limit=100`);
  expect(reply.status).toBe(200);
  return (reply.body.data as { items: InboxItem[] }).items.filter(
    (item) => item.recordId === recordId,
  );
}

/** The one task waiting for this person on the document. */
async function taskOf(session: Session, recordId: string): Promise<string> {
  const items = await inbox(session, recordId);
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

interface TaskRow {
  id: string;
  runId: string;
  assigneeId: string;
  status: string;
  kind: string;
  level: number;
  pass: number;
  auto: string | null;
  delegatedFromId: string | null;
  parentId: string | null;
  comment: string | null;
}

async function tasks(
  connection: DatabaseConnection,
  recordId: string,
): Promise<TaskRow[]> {
  return connection.query
    .selectFrom('approvalTasks')
    .selectAll()
    .where('recordId', '=', recordId)
    .orderBy('createdAt')
    .orderBy('id')
    .execute<TaskRow>();
}

/** Who holds which task, by name, in a form a scenario reads like the design's. */
async function holders(
  connection: DatabaseConnection,
  world: World,
  recordId: string,
  level?: number,
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const task of await tasks(connection, recordId))
    if (level === undefined || task.level === level)
      result[
        world.names.get(task.assigneeId)?.replace('Người ', '') ??
          task.assigneeId
      ] = task.status;
  return result;
}

async function runs(connection: DatabaseConnection, recordId: string) {
  return connection.query
    .selectFrom('approvalRuns')
    .selectAll()
    .where('recordId', '=', recordId)
    .orderBy('round')
    .execute<{ id: string; round: number; status: string; state: unknown }>();
}

const auditRows = (connection: DatabaseConnection, objectId: string) =>
  connection.query
    .selectFrom('auditEvents')
    .select(['action', 'actorType', 'actorId', 'onBehalfOfId', 'reason'])
    .where('objectId', '=', objectId)
    .orderBy('occurredAt')
    .orderBy('id')
    .execute<{
      action: string;
      actorType: string;
      actorId: string | null;
      onBehalfOfId: string | null;
      reason: string | null;
    }>();

test(
  'the 80-million type-A example, step by step',
  {
    // The first test builds the world: 45 people, their units and sessions.
    timeout: 300_000,
  },
  async ({ app, testApp, database, connection }) => {
    const w = await world(app, testApp, database);
    const { admin, as, ids } = w;
    await flow(admin, 'S80', [
      {
        title: 'Trưởng phòng',
        groups: [{ sources: [{ kind: 'head', level: 1 }] }],
      },
      {
        title: 'Kế toán',
        groups: [{ sources: [users(ids.lan, ids.minh)], mode: 'one' }],
      },
      {
        title: 'Hội đồng',
        conditions: [{ field: 'amount', op: 'gt', value: 50_000_000 }],
        groups: [
          {
            sources: [{ kind: 'role', role: 'council' }],
            mode: 'quorum',
            quorum: 2,
          },
        ],
        returnTo: 'choose',
        resubmit: 'resume',
        allowAdd: true,
      },
      {
        title: 'Giám đốc',
        conditions: [{ field: 'amount', op: 'gt', value: 500_000_000 }],
        groups: [{ sources: [users(ids.gd)] }],
      },
    ]);
    // 1. An sends it; Bình, head of Phòng Kỹ thuật, gets the task and approves.
    const a = await submitted(as.anh, 'S80', { amount: 80_000_000 });
    expect(await statusOf(connection, a)).toBe('review');
    expect(await holders(connection, w, a)).toEqual({ binh: 'pending' });
    await approves(as.binh, a);
    // 2. Lan is away; Minh approves and Lan's task is no longer needed.
    expect(await holders(connection, w, a, 1)).toEqual({
      lan: 'pending',
      minh: 'pending',
    });
    // The list rows carry the document's money (inbox-redo.md, "Duyệt hàng loạt"): Hộp thư totals them without opening each.
    expect((await inbox(as.lan, a)).map((item) => Number(item.amount))).toEqual(
      [80_000_000],
    );
    await approves(as.minh, a);
    expect(await holders(connection, w, a, 1)).toEqual({
      lan: 'notNeeded',
      minh: 'approved',
    });
    // 3. The council: the director approves, the deputy asks Hùng first, Hùng disagrees; two rejections fail 2/3.
    expect(await holders(connection, w, a, 2)).toEqual({
      gd: 'pending',
      pgd: 'pending',
      ktt: 'pending',
    });
    await approves(as.gd, a);
    const pgdTask = await taskOf(as.pgd, a);
    expect(
      (await act(as.pgd, pgdTask, 'consult', { userIds: [ids.hung] })).status,
    ).toBe(200);
    expect((await holders(connection, w, a, 2)).pgd).toBe('waiting');
    // Waiting for the opinion, the deputy cannot decide.
    expect(
      (await act(as.pgd, pgdTask, 'reject', { reason: 'x' })).body.error
        ?.reason,
    ).toBe('TASK_NOT_PENDING');
    const consult = await inbox(as.hung, a);
    expect(consult).toMatchObject([{ kind: 'consult' }]);
    // A consultation is answered, not approved.
    expect(
      (await act(as.hung, consult[0]!.taskId, 'approve')).body.error?.reason,
    ).toBe('NOT_ALLOWED');
    expect(
      (
        await act(as.hung, consult[0]!.taskId, 'answer', {
          agree: false,
          comment: 'sai mã ở dòng 2',
        })
      ).status,
    ).toBe(200);
    expect(await holders(connection, w, a, 2)).toMatchObject({
      pgd: 'pending',
      hung: 'disagreed',
    });
    expect(
      (await act(as.pgd, pgdTask, 'reject', { reason: 'sai mã ở dòng 2' }))
        .status,
    ).toBe(200);
    expect(await statusOf(connection, a)).toBe('review');
    // The chief accountant, the last to reject, may choose where it goes back: the levels it passed, or the submitter.
    const kttTask = await taskOf(as.ktt, a);
    const detail = await api(as.ktt, `/approvals/tasks/${kttTask}`);
    expect(detail.body.data).toMatchObject({
      actions: { approve: true, reject: true, consult: true, transfer: false },
      returnTargets: [
        { index: 0, title: 'Trưởng phòng' },
        { index: 1, title: 'Kế toán' },
      ],
      document: { id: a },
    });
    expect(
      (
        await act(as.ktt, kttTask, 'reject', {
          reason: 'sai mã ở dòng 2',
          returnTo: 'submitter',
        })
      ).status,
    ).toBe(200);
    // 4. Bị trả lại; An resubmits: round 2 goes straight to the council, levels 1 and 2 keep their results.
    expect(await statusOf(connection, a)).toBe('returned');
    expect((await step(as.anh, a, 'submit')).status).toBe(200);
    const [round1, round2] = await runs(connection, a);
    expect(round1).toMatchObject({ round: 1, status: 'returned' });
    expect(round2).toMatchObject({ round: 2, status: 'running' });
    const round2Tasks = (await tasks(connection, a)).filter(
      (task) => task.runId === round2!.id,
    );
    expect(
      round2Tasks.map((task) => w.names.get(task.assigneeId)).sort(),
    ).toEqual(['Người gd', 'Người ktt', 'Người pgd']);
    // 5. The director and the chief accountant approve: 2/3, the deputy's task is no longer needed; level 4 is skipped.
    await approves(as.gd, a);
    await approves(as.ktt, a);
    expect(await statusOf(connection, a)).toBe('approved');
    const progress = await api(as.anh, `/approvals/documents/A/${a}/progress`);
    expect(progress.status).toBe(200);
    const [latest, first] = progress.body.data as {
      round: number;
      status: string;
      levels: {
        status: string;
        skipReason: string | null;
        tasks: { status: string }[];
      }[];
    }[];
    expect(latest).toMatchObject({ round: 2, status: 'approved' });
    expect(latest!.levels.map((level) => level.status)).toEqual([
      'carried',
      'carried',
      'passed',
      'skipped',
    ]);
    expect(latest!.levels[3]!.skipReason).toBe('condition');
    expect(latest!.levels[2]!.tasks.map((task) => task.status).sort()).toEqual([
      'approved',
      'approved',
      'notNeeded',
    ]);
    expect(first).toMatchObject({ round: 1, status: 'returned' });
    // The audit trail of the document: the decisions with their reasons, the consultation and its answer.
    const actions = (await auditRows(connection, a)).map((row) => row.action);
    expect(actions.filter((action) => action.startsWith('approval.'))).toEqual([
      'approval.approve',
      'approval.approve',
      'approval.approve',
      'approval.consult',
      'approval.answer',
      'approval.reject',
      'approval.reject',
      'approval.approve',
      'approval.approve',
    ]);
    // Hùng held a task on it, so he sees it; somebody outside the approval does not.
    expect(
      (await api(as.hung, `/approvals/documents/A/${a}/progress`)).status,
    ).toBe(200);
    expect(
      (await api(as.p30, `/approvals/documents/A/${a}/progress`)).status,
    ).toBe(404);
  },
);

test('the four groups of "Nhóm trong cấp": parallel groups, one task each, then the next level', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as } = w;
  await flow(admin, 'S4G', [
    {
      title: 'Cấp 1',
      groups: [
        { title: 'Trưởng bậc 2', sources: [{ kind: 'head', level: 2 }] },
        { title: 'Phó bậc 2', sources: [{ kind: 'deputy', level: 2 }] },
        { sources: [{ kind: 'unitHead', unitId: 'g3' }] },
      ],
    },
    {
      title: 'Cấp 2',
      groups: [{ sources: [{ kind: 'unitHead', unitId: 'g1' }] }],
    },
  ]);
  const a = await submitted(as.dat, 'S4G');
  // 1. Chi, Công, Cẩm and Cường get the task at once.
  expect(await holders(connection, w, a)).toEqual({
    chi: 'pending',
    cong: 'pending',
    cam: 'pending',
    cuong: 'pending',
  });
  // 2. Công approves: group 2 passes, Cẩm's task is no longer needed.
  await approves(as.cong, a);
  expect((await holders(connection, w, a)).cam).toBe('notNeeded');
  // 3, 4. Cường, then Chi.
  await approves(as.cuong, a);
  expect(await holders(connection, w, a, 1)).toEqual({});
  await approves(as.chi, a);
  // 5. Level 1 is done: An's turn.
  expect(await holders(connection, w, a, 1)).toEqual({ an: 'pending' });
  await approves(as.an, a);
  expect(await statusOf(connection, a)).toBe('approved');
});

test('no level, or every level skipped, approves at once; "Xác nhận" while no flow of the type has a level', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const approval = app.container.resolve(approvalServiceToken);
  // C has no flow: Gửi duyệt reads "Xác nhận".
  expect(await approval.submitLabel('C')).toBe('confirm');
  // A flow with no level, made as the first shape leaves it, keeps the default beside it, last and without condition.
  await approval.createFlow(ids.dat, {
    type: 'C',
    title: 'none',
    definition: { levels: [] },
  });
  const flows = await api(admin, '/approvals/flows?type=C');
  expect(
    (flows.body.data as { title: string; isDefault: boolean }[]).map((item) => [
      item.title,
      item.isDefault,
    ]),
  ).toEqual([
    ['none', false],
    [expect.any(String), true],
  ]);
  expect(await approval.submitLabel('C')).toBe('confirm');
  const view = await api(admin, '/process/types/C');
  expect(view.body.data).toMatchObject({
    approval: { submitLabel: 'confirm' },
  });
  // A of these scenarios: a flow without levels approves at once.
  await flow(admin, 'SNONE', []);
  const a = await submitted(as.dat, 'SNONE');
  expect(await statusOf(connection, a)).toBe('approved');
  expect(await runs(connection, a)).toMatchObject([{ status: 'approved' }]);
  // Every level skipped by its condition approves at once too.
  await flow(admin, 'SSKIP', [
    {
      title: 'Lớn',
      conditions: [{ field: 'amount', op: 'gt', value: 1_000_000_000 }],
      groups: [{ sources: [users(ids.p1)] }],
    },
  ]);
  const b = await submitted(as.dat, 'SSKIP', { amount: 10 });
  expect(await statusOf(connection, b)).toBe('approved');
  expect(await tasks(connection, b)).toEqual([]);
  // A has flows with levels: "Gửi duyệt".
  expect(await approval.submitLabel('A')).toBe('submit');
});

test('a sequential group gives the task to one person at a time', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  await flow(admin, 'SSEQ', [
    {
      title: 'Lần lượt',
      groups: [
        { sources: [users(ids.p1, ids.p2, ids.p3)], mode: 'sequential' },
      ],
    },
  ]);
  // The type list carries a summary of the type's flow: the list of Luồng duyệt reads "n bước" and the titles from it.
  const listed = await api(admin, '/process/types');
  const summary = (
    listed.body.data as {
      type: string;
      flow: { steps: number; summary: { kind: string; titles: string[] } };
    }[]
  ).find((item) => item.type === 'A')?.flow;
  expect(summary).toMatchObject({ steps: expect.any(Number) });
  const a = await submitted(as.dat, 'SSEQ');
  expect(await holders(connection, w, a)).toEqual({ p1: 'pending' });
  await approves(as.p1, a);
  expect(await holders(connection, w, a)).toEqual({
    p1: 'approved',
    p2: 'pending',
  });
  await approves(as.p2, a);
  expect((await holders(connection, w, a)).p3).toBe('pending');
  await approves(as.p3, a);
  expect(await statusOf(connection, a)).toBe('approved');
});

test('quorum 2/3 with two rejections rejects the level; a person in two groups gets one task', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  await flow(admin, 'SQ', [
    {
      title: 'Đủ số',
      groups: [
        {
          sources: [users(ids.p4, ids.p5, ids.p6)],
          mode: 'quorum',
          quorum: 2,
        },
      ],
    },
  ]);
  const a = await submitted(as.dat, 'SQ');
  const reject = async (session: Session) =>
    expect(
      (
        await act(session, await taskOf(session, a), 'reject', {
          reason: 'không',
        })
      ).status,
    ).toBe(200);
  // A reason is required.
  expect(
    (await act(as.p4, await taskOf(as.p4, a), 'reject', { reason: ' ' })).body
      .error?.reason,
  ).toBe('REASON_REQUIRED');
  await reject(as.p4);
  expect(await statusOf(connection, a)).toBe('review');
  await reject(as.p5);
  expect(await statusOf(connection, a)).toBe('returned');
  expect(await holders(connection, w, a)).toEqual({
    p4: 'rejected',
    p5: 'rejected',
    p6: 'notNeeded',
  });

  // p7 is in both groups: one task, counted for both. p7 also approves level 2, where "Tất cả" still needs p9.
  await flow(admin, 'SDUP', [
    {
      title: 'Hai nhóm',
      groups: [
        { sources: [users(ids.p7, ids.p8)], mode: 'all' },
        { sources: [users(ids.p7, ids.p10)], mode: 'one' },
      ],
    },
    {
      title: 'Cấp sau',
      groups: [{ sources: [users(ids.p7, ids.p9)], mode: 'all' }],
    },
  ]);
  const b = await submitted(as.dat, 'SDUP');
  expect(await holders(connection, w, b)).toEqual({
    p7: 'pending',
    p8: 'pending',
    p10: 'pending',
  });
  await approves(as.p7, b);
  expect(await holders(connection, w, b, 0)).toEqual({
    p7: 'approved',
    p8: 'pending',
    p10: 'notNeeded',
  });
  await approves(as.p8, b);
  // "Người duyệt trùng": p7 approved level 1, so level 2 records it at once, noted, and waits for p9.
  const level2 = (await tasks(connection, b)).filter(
    (task) => task.level === 1,
  );
  // Tasks of one level share their creation time, so their order is not part of the contract: compare by name.
  expect(
    level2
      .map((task) => [w.names.get(task.assigneeId), task.status, task.auto])
      .sort((left, right) => String(left[0]).localeCompare(String(right[0]))),
  ).toEqual([
    ['Người p7', 'approved', 'previousLevel'],
    ['Người p9', 'pending', null],
  ]);
  await approves(as.p9, b);
  expect(await statusOf(connection, b)).toBe('approved');
});

test('a submitter who is the only approver is "nobody found": Gửi duyệt is refused', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  await flow(admin, 'SSELF', [
    { title: 'Tự duyệt', groups: [{ sources: [users(ids.dat)] }] },
  ]);
  const a = await draft(as.dat, 'SSELF');
  const reply = await step(as.dat, a, 'submit');
  expect({ status: reply.status, reason: reply.body.error?.reason }).toEqual({
    status: 400,
    reason: 'APPROVERS_NOT_FOUND',
  });
  expect(await statusOf(connection, a)).toBe('draft');
  expect(await runs(connection, a)).toEqual([]);
  // Somebody else sends the same: dat approves it.
  const b = await submitted(as.p11, 'SSELF');
  expect(await statusOf(connection, b)).toBe('review');
});

test('delegation goes one hop, never to the submitter, and can move the tasks already waiting', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  const now = Date.now();
  const window = {
    startsAt: new Date(now - HOUR).toISOString(),
    endsAt: new Date(now + 24 * HOUR).toISOString(),
  };
  const delegate = async (session: Session, toUserId: string, extra = {}) => {
    const reply = await api(session, '/approvals/delegations', {
      toUserId,
      ...window,
      ...extra,
    });
    expect({ status: reply.status, error: reply.body.error }).toMatchObject({
      status: 200,
    });
    return (reply.body.data as { id: string }).id;
  };
  // X (p12) → Y (p13), and Y → Z (p14): X's task stops at Y.
  const xy = await delegate(as.p12, ids.p13);
  const yz = await delegate(as.p13, ids.p14);
  // Two delegations of one person never overlap.
  expect(
    (
      await api(as.p12, '/approvals/delegations', {
        toUserId: ids.p15,
        ...window,
      })
    ).body.error?.reason,
  ).toBe('DELEGATION_OVERLAP');
  await flow(admin, 'SDEL', [
    { title: 'Uỷ quyền', groups: [{ sources: [users(ids.p12)] }] },
  ]);
  const a = await submitted(as.dat, 'SDEL');
  expect(await holders(connection, w, a)).toEqual({ p13: 'pending' });
  const [item] = await inbox(as.p13, a);
  expect(item!.delegatedFrom).toEqual({ id: ids.p12, name: 'Người p12' });
  await approves(as.p13, a);
  expect(await statusOf(connection, a)).toBe('approved');
  // The decision is Y's, on behalf of X.
  const row = (await auditRows(connection, a)).find(
    (entry) => entry.action === 'approval.approve',
  )!;
  expect(row).toMatchObject({ actorId: ids.p13, onBehalfOfId: ids.p12 });

  // X's delegate is the submitter: the task stays with X.
  const xs = await delegate(as.p16, ids.dat);
  await flow(admin, 'SDEL2', [
    { title: 'Giữ lại', groups: [{ sources: [users(ids.p16)] }] },
  ]);
  const b = await submitted(as.dat, 'SDEL2');
  expect(await holders(connection, w, b)).toEqual({ p16: 'pending' });

  // Delegating with "move the waiting tasks": p17's pending task moves to p18 at once, noted.
  await flow(admin, 'SDEL3', [
    { title: 'Chuyển việc', groups: [{ sources: [users(ids.p17)] }] },
  ]);
  const c = await submitted(as.dat, 'SDEL3');
  const moved = await delegate(as.p17, ids.p18, { moveExisting: true });
  expect(await holders(connection, w, c)).toEqual({
    p17: 'transferred',
    p18: 'pending',
  });
  expect((await inbox(as.p18, c))[0]!.delegatedFrom?.id).toBe(ids.p17);
  // Listed for both people; another person's delegation cannot be ended by me.
  expect(
    (
      (await api(as.p18, '/approvals/delegations')).body.data as {
        id: string;
      }[]
    ).map((entry) => entry.id),
  ).toContain(moved);
  expect(
    (await api(as.p18, `/approvals/delegations/${moved}/cancel`, {})).status,
  ).toBe(404);
  // Ended now; the moved task stays with p18.
  for (const [session, id] of [
    [as.p12, xy],
    [as.p13, yz],
    [as.p16, xs],
    [as.p17, moved],
  ] as const)
    expect(
      (await api(session, `/approvals/delegations/${id}/cancel`, {})).status,
    ).toBe(200);
  expect((await holders(connection, w, c)).p18).toBe('pending');
  // The administrator sets one for someone else, with `delegations`; an ordinary person cannot.
  expect(
    (
      await api(as.p19, '/approvals/admin/delegations', {
        fromUserId: ids.p20,
        toUserId: ids.p19,
        ...window,
      })
    ).status,
  ).toBe(403);
  const byAdmin = await api(admin, '/approvals/admin/delegations', {
    fromUserId: ids.p20,
    toUserId: ids.p19,
    ...window,
  });
  expect(byAdmin.status).toBe(200);
  expect(
    (
      await api(
        admin,
        `/approvals/delegations/${(byAdmin.body.data as { id: string }).id}/cancel`,
        {},
      )
    ).status,
  ).toBe(200);
  const admins = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('objectType', '=', 'approval.delegation')
    .execute<{ action: string }>();
  expect(admins.map((entry) => entry.action)).toContain(
    'approval.delegationCreate',
  );
  expect(admins.map((entry) => entry.action)).toContain(
    'approval.delegationCancel',
  );
});

test('withdraw works while nobody decided and is refused after a decision; cancel ends the tasks', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  await flow(admin, 'SWD', [
    { title: 'Một', groups: [{ sources: [users(ids.p21)] }] },
    { title: 'Hai', groups: [{ sources: [users(ids.p22)] }] },
  ]);
  const a = await submitted(as.dat, 'SWD');
  expect((await step(as.dat, a, 'withdraw')).status).toBe(200);
  expect(await statusOf(connection, a)).toBe('draft');
  expect(await holders(connection, w, a)).toEqual({ p21: 'notNeeded' });
  expect(await runs(connection, a)).toMatchObject([{ status: 'withdrawn' }]);
  expect((await step(as.dat, a, 'submit')).status).toBe(200);
  // Only the submitter withdraws, even an administrator may not.
  const byAdmin = await step(admin, a, 'withdraw');
  expect({
    status: byAdmin.status,
    reason: byAdmin.body.error?.reason,
  }).toEqual({ status: 403, reason: 'NOT_SUBMITTER' });
  await approves(as.p21, a);
  const late = await step(as.dat, a, 'withdraw');
  expect({ status: late.status, reason: late.body.error?.reason }).toEqual({
    status: 400,
    reason: 'APPROVAL_DECIDED',
  });

  // Huỷ during review: every pending task becomes Đã huỷ, and deciding it is 409.
  await flow(admin, 'SCAN', [
    {
      title: 'Tất cả',
      groups: [{ sources: [users(ids.p21, ids.p22)], mode: 'all' }],
    },
  ]);
  const b = await submitted(as.dat, 'SCAN');
  const task = await taskOf(as.p21, b);
  expect(
    (await step(as.dat, b, 'cancel', { reason: 'không cần' })).status,
  ).toBe(200);
  expect(await statusOf(connection, b)).toBe('cancelled');
  expect(await holders(connection, w, b)).toEqual({
    p21: 'cancelled',
    p22: 'cancelled',
  });
  expect(await runs(connection, b)).toMatchObject([{ status: 'cancelled' }]);
  expect((await act(as.p21, task, 'approve')).status).toBe(409);
});

test('editing a flow while a run is live does not change that run', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  const flowId = await flow(admin, 'SEDIT', [
    { title: 'Cũ', groups: [{ sources: [users(ids.p23)] }] },
  ]);
  const a = await submitted(as.dat, 'SEDIT');
  const approval = app.container.resolve(approvalServiceToken);
  const current = await api(admin, `/approvals/flows/${flowId}`);
  const saved = await approval.updateFlow(ids.dat, flowId, {
    expectedVersion: (current.body.data as { version: number }).version,
    definition: {
      conditions: [{ field: 'title', op: 'eq', value: 'SEDIT' }],
      levels: [
        { title: 'Mới', groups: [{ sources: [users(ids.p24)] }] },
        { title: 'Thêm', groups: [{ sources: [users(ids.p25)] }] },
      ],
    },
  });
  expect(saved).toEqual({ version: 2 });
  // A stale version is refused.
  await expect(
    approval.updateFlow(ids.dat, flowId, { expectedVersion: 1, title: 'x' }),
  ).rejects.toMatchObject({ reason: 'FLOW_CONFLICT' });
  await approves(as.p23, a);
  expect(await statusOf(connection, a)).toBe('approved');
  expect(Object.keys(await holders(connection, w, a))).toEqual(['p23']);
  // The next document takes version 2.
  const b = await submitted(as.dat, 'SEDIT');
  expect(await holders(connection, w, b)).toEqual({ p24: 'pending' });
  const versions = await api(admin, `/approvals/flows/${flowId}`);
  expect(
    (versions.body.data as { versions: { version: number }[]; used: boolean })
      .versions.length,
  ).toBe(2);
  // Used: it can only be turned off; the default never goes.
  await expect(approval.deleteFlow(ids.dat, flowId)).rejects.toMatchObject({
    reason: 'FLOW_USED',
  });
  const audit = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('objectType', '=', 'approval.flow')
    .where('objectId', '=', flowId)
    .execute<{ action: string }>();
  expect(audit.map((row) => row.action)).toEqual([
    'approval.flowCreate',
    'approval.flowUpdate',
  ]);
});

test('overdue: nothing, escalate to the head, approve or reject; reminders before', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  const approval = app.container.resolve(approvalServiceToken);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const docs: Record<string, string> = {};
  for (const action of ['none', 'escalate', 'approve', 'reject']) {
    const tag = `SOD-${action}`;
    await flow(admin, tag, [
      {
        title: 'Hạn',
        groups: [{ sources: [users(ids.cong)] }],
        remindAfterHours: 1,
        dueAfterHours: 2,
        onOverdue: action,
      },
    ]);
    docs[action] = await submitted(as.dat, tag);
  }
  try {
    const result = await approval.sweep(new Date(Date.now() + 3 * HOUR));
    expect(result.overdue).toBeGreaterThanOrEqual(4);
    expect(result.reminded).toBeGreaterThanOrEqual(4);
    // Nothing: still Công's, handled once and written down.
    expect(await holders(connection, w, docs.none!)).toEqual({
      cong: 'pending',
    });
    expect(
      (await auditRows(connection, docs.none!)).map((row) => row.action),
    ).toContain('approval.overdue');
    // Escalate: to the head of Công's main unit, Chi.
    expect(await holders(connection, w, docs.escalate!)).toEqual({
      cong: 'transferred',
      chi: 'pending',
    });
    // Approve and reject, by the system.
    expect(await statusOf(connection, docs.approve!)).toBe('approved');
    expect(await statusOf(connection, docs.reject!)).toBe('returned');
    const auto = (await tasks(connection, docs.reject!))[0]!;
    expect([auto.status, auto.auto]).toEqual(['rejected', 'overdue']);
    const system = (await auditRows(connection, docs.approve!)).find(
      (row) => row.action === 'approval.approve',
    )!;
    expect(system.actorType).toBe('system');
    // The reminders went out, once each.
    await settle(app);
    const keys = sent.mock.calls.map(([input]) => input.idempotencyKey);
    for (const id of Object.values(docs)) {
      const [task] = await tasks(connection, id);
      expect(keys).toContain(`approval:task:${task!.id}:remind`);
    }
    // A second sweep handles each of them once only (Chi's escalated task has its own deadline).
    await approval.sweep(new Date(Date.now() + 3 * HOUR));
    expect(
      (await auditRows(connection, docs.none!)).filter(
        (row) => row.action === 'approval.overdue',
      ),
    ).toHaveLength(1);
  } finally {
    sent.mockRestore();
  }
});

test('two people approving the same task at once: only one takes effect', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  await flow(admin, 'SCC', [
    {
      title: 'Một',
      groups: [{ sources: [users(ids.p26, ids.p27)], mode: 'all' }],
    },
  ]);
  const a = await submitted(as.dat, 'SCC');
  const task = await taskOf(as.p26, a);
  const replies = await Promise.all([
    act(as.p26, task, 'approve'),
    act(as.p26, task, 'approve'),
  ]);
  expect(replies.map((reply) => reply.status).sort()).toEqual([200, 409]);
  // Both people at once on their own tasks of one run take turns, and the run ends once.
  const other = await taskOf(as.p27, a);
  expect((await act(as.p27, other, 'approve')).status).toBe(200);
  expect(
    (await auditRows(connection, a)).filter(
      (row) => row.action === 'approval.approve',
    ),
  ).toHaveLength(2);
  expect(await statusOf(connection, a)).toBe('approved');
  // Someone else's task reads as not found, whoever asks.
  expect((await api(admin, `/approvals/tasks/${task}`)).status).toBe(404);
});

test('notices carry the type, number, submitter and what to do: never a field of an information group', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const approval = app.container.resolve(approvalServiceToken);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    await flow(admin, 'SNOTE', [
      { title: 'Một', groups: [{ sources: [users(ids.p28)] }] },
    ]);
    const a = await submitted(as.dat, 'SNOTE', {
      amount: 80_000_000,
      price: 123_456,
      note: 'bí mật',
    });
    const task = await taskOf(as.p28, a);
    await settle(app);
    const assigned = sent.mock.calls.find(
      ([input]) => input.idempotencyKey === `approval:task:${task}`,
    )![0];
    expect(assigned.messages).toEqual({
      inbox: {
        to: ids.p28,
        title: expect.any(String),
        body: expect.stringContaining('Người dat'),
        target: { type: 'route', path: `/inbox?approvalTask=${task}` },
      },
    });
    const text = JSON.stringify(assigned);
    for (const secret of ['80000000', '80,000,000', '123456', 'bí mật'])
      expect(text).not.toContain(secret);
    // The push hook lets a task notice through only while it is still the recipient's to decide.
    expect(await approval.stillPending(task, ids.p28)).toBe(true);
    expect(await approval.stillPending(task, ids.p29)).toBe(false);
    await approves(as.p28, a);
    expect(await approval.stillPending(task, ids.p28)).toBe(false);
    await settle(app);
    const run = sent.mock.calls.find(([input]) =>
      input.idempotencyKey.endsWith(':approved'),
    );
    expect(run![0].messages).toMatchObject({
      inbox: { to: ids.dat, target: { type: 'route' } },
    });
    // The Inbox count of a person: one indexed query.
    expect(await approval.pendingCount(ids.p28)).toBe(0);
  } finally {
    sent.mockRestore();
  }
  // The scenarios are in the kind directory of the notification plugin (`/notifications/kinds`, was `/notifications/templates` before template 2.0.0-beta.11), with a synthetic preview.
  const directory = await api(admin, '/notifications/kinds');
  expect(directory.status).toBe(200);
  expect(JSON.stringify(directory.body.data)).toContain(
    'erp2.approval.assigned',
  );
});

test('routes: a session is required, settings need their action, and someone else’s task is 404', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  for (const path of [
    '/approvals/tasks',
    '/approvals/tasks/count',
    '/approvals/flows?type=A',
    '/approvals/delegations',
  ])
    expect((await testApp.request(path)).status).toBe(401);
  expect((await api(as.p29, '/approvals/flows?type=A')).status).toBe(403);
  // The routes that made flows of the first shape left with the diagram editor: saving is `PUT .../types/:type/flow`.
  expect(
    (
      await api(as.p29, '/approvals/flows', {
        type: 'A',
        title: 'x',
        definition: { levels: [] },
      })
    ).status,
  ).toBeGreaterThanOrEqual(404);
  expect(
    (
      await api(
        as.p29,
        '/approvals/types/A/flow',
        { definition: { schema: 2, nodes: [] }, expectedVersion: 0 },
        'PUT',
      )
    ).status,
  ).toBe(403);
  expect((await api(as.p29, '/approvals/admin/delegations')).status).toBe(403);
  expect((await api(as.p29, '/approvals/tasks/count')).body.data).toEqual({
    pending: 0,
  });
  expect((await api(as.p29, '/approvals/tasks/nope')).status).toBe(404);
  // A diagram is checked against the type, naming the node and the rule that is wrong.
  const before = await api(admin, '/approvals/types/A/flow');
  const invalid = await api(
    admin,
    '/approvals/types/A/flow',
    {
      expectedVersion: (before.body.data as { version: number }).version,
      definition: {
        schema: 2,
        nodes: [
          { id: 'start', kind: 'start', next: 's1' },
          {
            id: 's1',
            kind: 'step',
            next: 'end',
            title: 'x',
            who: [{ kind: 'field', field: 'title' }],
            decide: 'one',
            whenEmpty: 'error',
            remindAfterHours: null,
            dueAfterHours: null,
            onOverdue: 'none',
            returnTo: 'submitter',
            resubmit: 'restart',
            allowAdd: false,
            allowTransfer: false,
          },
          { id: 'end', kind: 'end' },
        ],
      },
    },
    'PUT',
  );
  expect(invalid.body.error).toMatchObject({
    reason: 'FLOW_INVALID',
  });
  // The field source: the person named on the document.
  await flow(admin, 'SFIELD', [
    {
      title: 'Người xem xét',
      groups: [{ sources: [{ kind: 'field', field: 'reviewerId' }] }],
    },
  ]);
  const a = await submitted(as.dat, 'SFIELD', { reviewerId: ids.p29 });
  expect(await inbox(as.p29, a)).toHaveLength(1);
  expect((await api(as.p29, '/approvals/tasks/count')).body.data).toEqual({
    pending: 1,
  });
  // Comments come from the people of the approval only.
  expect(
    (
      await api(as.p29, `/approvals/documents/A/${a}/comments`, {
        comment: 'xem lại',
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await api(as.p30, `/approvals/documents/A/${a}/comments`, {
        comment: 'x',
      })
    ).status,
  ).toBe(404);
});

test('UI routes: fields, people, the record summary, names in a flow and the run notice link', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    // The fields a condition or a field source may name, with their kind and titles.
    const fields = await api(admin, '/approvals/types/A/fields');
    expect(fields.status).toBe(200);
    expect(fields.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'amount', kind: 'decimal' }),
        expect.objectContaining({ name: 'reviewerId', ref: 'user' }),
        expect.objectContaining({ name: 'unitId', ref: 'unit' }),
      ]),
    );
    expect((await api(admin, '/approvals/types/NOPE/fields')).status).toBe(404);
    expect((await api(as.p29, '/approvals/types/A/fields')).status).toBe(403);
    // Anyone signed in may search people for a decision (add, transfer, delegate).
    const people = await api(
      as.p29,
      '/approvals/userOptions?search=Ng%C6%B0%E1%BB%9Di%20lan',
    );
    expect(people.status).toBe(200);
    expect(people.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: ids.lan })]),
    );
    expect((await testApp.request('/approvals/userOptions')).status).toBe(401);
    // A flow reads back with the names of the people it names.
    const before = await api(admin, '/approvals/types/B/flow');
    const named = await api(
      admin,
      '/approvals/types/B/flow',
      {
        expectedVersion: (before.body.data as { version: number }).version,
        definition: {
          schema: 2,
          nodes: [
            { id: 'start', kind: 'start', next: 's1' },
            {
              id: 's1',
              kind: 'step',
              next: 'end',
              title: 'Một',
              who: [users(ids.p28)],
              decide: 'one',
              whenEmpty: 'error',
              remindAfterHours: null,
              dueAfterHours: null,
              onOverdue: 'none',
              returnTo: 'submitter',
              resubmit: 'restart',
              allowAdd: false,
              allowTransfer: false,
            },
            { id: 'end', kind: 'end' },
          ],
        },
      },
      'PUT',
    );
    expect(named.status).toBe(200);
    const read = await api(admin, '/approvals/types/B/flow');
    expect(read.body.data).toMatchObject({
      refs: { users: { [ids.p28]: 'Người p28' } },
    });
    // Type B takes the diagram; type A keeps the flow of the first shape this scenario's documents go through.
    await flow(admin, 'SUI', [
      { title: 'Một', groups: [{ sources: [users(ids.p28)] }] },
    ]);
    // The record page's summary: never sent, then the approver's own pending task.
    const a = await draft(as.dat, 'SUI');
    expect(
      (await api(as.dat, `/approvals/documents/A/${a}/summary`)).body.data,
    ).toEqual({ hasRuns: false, taskId: null });
    expect((await step(as.dat, a, 'submit')).status).toBe(200);
    const task = await taskOf(as.p28, a);
    expect(
      (await api(as.p28, `/approvals/documents/A/${a}/summary`)).body.data,
    ).toEqual({ hasRuns: true, taskId: task });
    expect(
      (await api(as.dat, `/approvals/documents/A/${a}/summary`)).body.data,
    ).toEqual({ hasRuns: true, taskId: null });
    // The task carries the type title and who sent it, for the Inbox pane.
    expect(
      (await api(as.p28, `/approvals/tasks/${task}`)).body.data,
    ).toMatchObject({
      typeTitle: expect.any(String),
      submitter: { id: ids.dat },
      round: 1,
    });
    await approves(as.p28, a);
    // The submitter's notice opens the round in the Inbox's approval view.
    await settle(app);
    const approved = sent.mock.calls.find(([input]) =>
      input.idempotencyKey.endsWith(':approved'),
    )![0] as { messages: { inbox: { target: { path: string } } } };
    expect(approved.messages.inbox.target.path).toMatch(
      new RegExp(`^/inbox\\?kind=approval&approvalItem=run%3AA%3A${a}%3A`, 'u'),
    );
    // And says how it ended, so the Inbox draws its icon without reading the words (inbox.md rule 22).
    expect(approved.messages.inbox.target.path).toMatch(/&result=approved$/u);
  } finally {
    sent.mockRestore();
  }
});

test('performance: Gửi duyệt with 4 levels and 10 approvers, the Inbox count, the sweep in batches of 500', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const approval = app.container.resolve(approvalServiceToken);
  await flow(admin, 'SPERF', [
    { title: 'Một', groups: [{ sources: [{ kind: 'head', level: 1 }] }] },
    {
      title: 'Hai',
      groups: [{ sources: [users(ids.p1, ids.p2)], mode: 'one' }],
    },
    {
      title: 'Ba',
      groups: [
        { sources: [users(ids.p3, ids.p4, ids.p5)], mode: 'quorum', quorum: 2 },
      ],
    },
    {
      title: 'Bốn',
      groups: [
        { sources: [users(ids.p6, ids.p7, ids.p8, ids.p9)], mode: 'all' },
      ],
    },
  ]);
  const knex = await connection.client<{
    on(event: 'query', listener: (query: { sql: string }) => void): void;
    off(event: 'query', listener: (query: { sql: string }) => void): void;
  }>();
  let depth = 0;
  let count = 0;
  // The database layer reads a table's schema once into its metadata cache; those reads are not the submit's.
  const metadata =
    /sqlite_schema|pragma_|__nocobase_collection_metadata|information_schema|pg_catalog|pg_class|pg_index|pg_attribute/u;
  // The switched-off list is read outside a request here; a real request has it from the middleware already.
  const listener = (query: { sql: string }) => {
    if (/feature_?toggles/iu.test(query.sql)) return;
    if (depth > 0 && !metadata.test(query.sql)) count += 1;
  };
  const counted = <K extends 'prepareSubmit' | 'openRun'>(name: K) => {
    const original = approval[name].bind(approval) as (
      ...args: unknown[]
    ) => Promise<unknown>;
    (approval as unknown as Record<string, unknown>)[name] = async (
      ...args: unknown[]
    ) => {
      depth += 1;
      try {
        return await original(...args);
      } finally {
        depth -= 1;
      }
    };
    return () => {
      delete (approval as unknown as Record<string, unknown>)[name];
    };
  };
  // The notices are not sent: the notification plugin's Delivery jobs run beside the submit, and their queries are not
  // the submit's.
  const notifications = app.container.resolve(notificationServiceToken);
  const unsent = vi
    .spyOn(notifications, 'send')
    .mockResolvedValue({} as Awaited<ReturnType<typeof notifications.send>>);
  // Warm: the first submit of the process fills the caches (flow versions, table metadata).
  await submitted(as.dat, 'SPERF');
  const a = await draft(as.dat, 'SPERF');
  // The notices of the warm-up leave in a job; its queries are not the submit's.
  await settle(app);
  const restore = [counted('prepareSubmit'), counted('openRun')];
  knex.on('query', listener);
  try {
    expect((await step(as.dat, a, 'submit')).status).toBe(200);
  } finally {
    knex.off('query', listener);
    for (const undo of restore) undo();
  }
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(15);

  // The Inbox count is one query, on the (assigneeId, status) index.
  await settle(app);
  count = 0;
  depth = 1;
  knex.on('query', listener);
  try {
    expect(await approval.pendingCount(ids.dung)).toBe(2);
  } finally {
    knex.off('query', listener);
    depth = 0;
  }
  expect(count).toBe(1);
  const raw = await connection.client<{
    raw(sql: string, bindings?: unknown[]): Promise<unknown>;
    transaction<T>(
      run: (trx: {
        raw(sql: string, bindings?: unknown[]): Promise<unknown>;
      }) => Promise<T>,
    ): Promise<T>;
  }>();

  // The sweep reads 500 at a time: 520 reminders take two passes.
  unsent.mockRestore();
  const quiet = vi
    .spyOn(notifications, 'send')
    .mockResolvedValue({} as Awaited<ReturnType<typeof notifications.send>>);
  try {
    const [run] = await runs(connection, a);
    const past = new Date(Date.now() - HOUR);
    const rows = Array.from({ length: 520 }, (_, index) => ({
      id: randomUUID(),
      runId: run!.id,
      type: 'A',
      recordId: a,
      level: 3,
      pass: 0,
      assigneeId: `ghost-${index}`,
      kind: 'original',
      parentId: null,
      addedById: null,
      delegatedFromId: null,
      status: 'pending',
      comment: null,
      auto: null,
      decidedAt: null,
      dueAt: null,
      remindAt: past,
      remindedAt: null,
      overdueHandledAt: null,
      notifiedAt: past,
      createdAt: past,
    }));
    for (let at = 0; at < rows.length; at += 100)
      await connection.query
        .insertInto('approvalTasks')
        .values(rows.slice(at, at + 100))
        .execute();
    const plan =
      connection.dialect === 'sqlite'
        ? JSON.stringify(
            await raw.raw(
              'EXPLAIN QUERY PLAN SELECT count(*) FROM approval_tasks WHERE assignee_id = ? AND status = ?',
              [ids.dung, 'pending'],
            ),
          )
        : await raw.transaction(async (trx) => {
            // With 520 pending tasks of other people in the table, the planner has a real choice to make.
            await trx.raw('ANALYZE approval_tasks');
            await trx.raw('SET LOCAL enable_seqscan = off');
            return JSON.stringify(
              await trx.raw(
                'EXPLAIN SELECT count(*) FROM approval_tasks WHERE assignee_id = ? AND status = ?',
                [ids.dung, 'pending'],
              ),
            );
          });
    expect(plan).toContain('ix_approval_tasks_assignee');
    expect((await approval.sweep()).reminded).toBe(500);
    expect((await approval.sweep()).reminded).toBe(20);
    expect((await approval.sweep()).reminded).toBe(0);
  } finally {
    quiet.mockRestore();
  }
});

test('one operation key decides, comments, delegates and saves a flow once', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  await flow(admin, 'SKEY', [
    { title: 'Cấp 1', groups: [{ sources: [users(ids.p31)] }] },
  ]);
  const id = await submitted(as.dat, 'SKEY');
  const taskId = await taskOf(as.p31, id);
  const approve = `/approvals/tasks/${taskId}/approve`;
  const actions = async (action: string) =>
    (await auditRows(connection, id)).filter((row) => row.action === action)
      .length;

  // Without a key nothing is decided.
  const bare = await keyed(as.p31, approve, {}, null);
  expect([bare.status, bare.body.error?.reason]).toEqual([
    400,
    'OPERATION_KEY_REQUIRED',
  ]);
  expect(await statusOf(connection, id)).toBe('review');

  // The same click sent twice decides once and answers the same, and notifies once: the replay sends nothing.
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const key = operationKey();
  const first = await keyed(as.p31, approve, { comment: 'Đồng ý' }, key);
  await settle(app);
  const notified = sent.mock.calls.length;
  const again = await keyed(as.p31, approve, { comment: 'Đồng ý' }, key);
  await settle(app);
  expect(notified).toBeGreaterThan(0);
  expect(sent.mock.calls.length).toBe(notified);
  sent.mockRestore();
  expect([first.status, first.replayed]).toEqual([200, null]);
  expect([again.status, again.replayed]).toEqual([200, 'true']);
  expect(again.body).toEqual(first.body);
  expect(await statusOf(connection, id)).toBe('approved');
  expect(await actions('approval.approve')).toBe(1);
  // The same key with another request is refused; a new key is a second decision, refused by the task's state.
  const changed = await keyed(as.p31, approve, { comment: 'Khác' }, key);
  expect([changed.status, changed.body.error?.reason]).toEqual([
    409,
    'OPERATION_CONFLICT',
  ]);
  const second = await keyed(as.p31, approve, {}, operationKey());
  expect([second.status, second.body.error?.reason]).toEqual([
    409,
    'TASK_NOT_PENDING',
  ]);
  expect(await actions('approval.approve')).toBe(1);

  // "Cho ý kiến": one row per key.
  const comment = `/approvals/documents/A/${id}/comments`;
  const noted = operationKey();
  expect(
    (await keyed(as.p31, comment, { comment: 'Ghi chú' }, noted)).status,
  ).toBe(200);
  expect(
    (await keyed(as.p31, comment, { comment: 'Ghi chú' }, noted)).replayed,
  ).toBe('true');
  expect(await actions('approval.comment')).toBe(1);
  expect(
    (await keyed(as.p31, comment, { comment: 'Ghi chú' }, operationKey()))
      .status,
  ).toBe(200);
  expect(await actions('approval.comment')).toBe(2);

  // A delegation: the retry answers the same one; a new key is a second request, refused as overlapping.
  const window = {
    toUserId: ids.p33,
    startsAt: new Date(Date.now() + HOUR).toISOString(),
    endsAt: new Date(Date.now() + 24 * HOUR).toISOString(),
  };
  const delegated = operationKey();
  const made = await keyed(as.p32, '/approvals/delegations', window, delegated);
  const remade = await keyed(
    as.p32,
    '/approvals/delegations',
    window,
    delegated,
  );
  expect([made.status, remade.status, remade.replayed]).toEqual([
    200,
    200,
    'true',
  ]);
  expect(remade.body).toEqual(made.body);
  const delegationsOf = () =>
    connection.query
      .selectFrom('approvalDelegations')
      .select(['id', 'cancelledAt'])
      .where('fromUserId', '=', ids.p32)
      .execute<{ id: string; cancelledAt: unknown }>();
  expect(await delegationsOf()).toHaveLength(1);
  const overlap = await keyed(
    as.p32,
    '/approvals/delegations',
    window,
    operationKey(),
  );
  expect([overlap.status, overlap.body.error?.reason]).toEqual([
    409,
    'DELEGATION_OVERLAP',
  ]);
  // Ending it: twice under one key is one end; a new key finds it ended.
  const delegationId = (made.body.data as { id: string }).id;
  const cancel = `/approvals/delegations/${delegationId}/cancel`;
  const ended = operationKey();
  expect((await keyed(as.p32, cancel, {}, ended)).status).toBe(200);
  expect((await keyed(as.p32, cancel, {}, ended)).replayed).toBe('true');
  expect((await keyed(as.p32, cancel, {}, operationKey())).status).toBe(404);
  const cancels = await connection.query
    .selectFrom('auditEvents')
    .select(['id'])
    .where('objectId', '=', delegationId)
    .where('action', '=', 'approval.delegationCancel')
    .execute();
  expect(cancels).toHaveLength(1);

  // A flow: saved once per key although the first save moved its version; a stale version is refused.
  const diagram = {
    schema: 2,
    nodes: [
      { id: 'start', kind: 'start', next: 's1' },
      {
        id: 's1',
        kind: 'step',
        next: 'end',
        title: 'Cấp 1',
        who: [users(ids.p31)],
        decide: 'one',
        whenEmpty: 'error',
        remindAfterHours: null,
        dueAfterHours: null,
        onOverdue: 'none',
        returnTo: 'submitter',
        resubmit: 'restart',
        allowAdd: false,
        allowTransfer: false,
      },
      { id: 'end', kind: 'end' },
    ],
  };
  const read = await api(admin, '/approvals/types/B/flow');
  const version = (read.body.data as { version: number }).version;
  const save = { definition: diagram, expectedVersion: version };
  const saved = operationKey();
  const savedA = await keyed(admin, '/approvals/types/B/flow', save, saved, 'PUT');
  const savedB = await keyed(admin, '/approvals/types/B/flow', save, saved, 'PUT');
  expect([savedA.status, savedB.status, savedB.replayed]).toEqual([
    200,
    200,
    'true',
  ]);
  expect(savedB.body).toEqual(savedA.body);
  const flowId = (savedA.body.data as { flowId: string }).flowId;
  const versions = await connection.query
    .selectFrom('approvalFlowVersions')
    .select(['id'])
    .where('flowId', '=', flowId)
    .execute();
  expect(versions).toHaveLength(version + 1);
  const stale = await keyed(
    admin,
    '/approvals/types/B/flow',
    save,
    operationKey(),
    'PUT',
  );
  expect([stale.status, stale.body.error?.reason]).toEqual([
    409,
    'FLOW_CONFLICT',
  ]);
});

test('a group approval answers without waiting for its notices, which then leave once per person (perf B1)', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const outbox = app.container.resolve(noticeOutboxToken);
  // Only the first people of the crowd: this run stays open until the end of the file, and the later tests
  // (p28 and above) count the pending tasks of their own people.
  const group = PEOPLE.filter(
    (name) => /^p\d+$/u.test(name) && Number(name.slice(1)) < 20,
  ).map((name) => ids[name]);
  await flow(admin, 'SOUTBOX', [
    { title: 'Một', groups: [{ sources: [users(...group)], mode: 'all' }] },
  ]);
  await settle(app);
  const notifications = app.container.resolve(notificationServiceToken);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Every send waits until released: a request that waited for its notices would never answer.
  const sent = vi.spyOn(notifications, 'send').mockImplementation(async () => {
    await held;
    return {} as Awaited<ReturnType<typeof notifications.send>>;
  });
  try {
    const id = await draft(as.dat, 'SOUTBOX');
    const reply = await Promise.race([
      step(as.dat, id, 'submit'),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error('Gửi duyệt waited for its notices')),
          20_000,
        ),
      ),
    ]);
    expect(reply.status).toBe(200);
    const [run] = await runs(connection, id);
    // The notices were written with the step, in one row (at most 200 to a row), and nothing has been sent yet.
    const rows = await connection.query
      .selectFrom('noticeOutbox')
      .selectAll()
      .where('scope', '=', `approval:run:${run!.id}`)
      .execute<{ id: string; status: string; notices: string }>();
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.notices)).toHaveLength(group.length);
    expect(sent.mock.calls.length).toBeLessThanOrEqual(1);

    release();
    await settle(app);
    const keys = sent.mock.calls.map(([input]) => input.idempotencyKey);
    const taskRows = await connection.query
      .selectFrom('approvalTasks')
      .select(['id', 'notifiedAt'])
      .where('recordId', '=', id)
      .execute<{ id: string; notifiedAt: unknown }>();
    expect(taskRows).toHaveLength(group.length);
    for (const task of taskRows) {
      expect(
        keys.filter((key) => key === `approval:task:${task.id}`),
      ).toHaveLength(1);
      expect(task.notifiedAt).toBeTruthy();
    }
    // Done once: the row again, from two processes at once, and the sweep send nothing more.
    const before = sent.mock.calls.length;
    expect(
      await Promise.all([outbox.run(rows[0]!.id), outbox.run(rows[0]!.id)]),
    ).toEqual([false, false]);
    expect(
      (await outbox.sweep(new Date(Date.now() + 5 * 60_000))).requeued,
    ).toBe(0);
    await settle(app);
    expect(sent.mock.calls.length).toBe(before);
    const [row] = await connection.query
      .selectFrom('noticeOutbox')
      .select(['status', 'attempts'])
      .where('id', '=', rows[0]!.id)
      .execute<{ status: string; attempts: unknown }>();
    expect([row!.status, Number(row!.attempts)]).toEqual(['done', 1]);
  } finally {
    release();
    sent.mockRestore();
  }
});

test('two processes taking one outbox row at once send each notice once (perf B1)', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const outbox = app.container.resolve(noticeOutboxToken);
  await flow(admin, 'STWICE', [
    {
      title: 'Một',
      groups: [{ sources: [users(ids.p30, ids.p31, ids.p32)], mode: 'all' }],
    },
  ]);
  await settle(app);
  // No job after the commit: the row waits, as after a crash, and three "processes" take it together.
  const enqueue = vi.spyOn(outbox, 'enqueue').mockResolvedValue(undefined);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    const id = await submitted(as.dat, 'STWICE');
    enqueue.mockRestore();
    const [run] = await runs(connection, id);
    const [row] = await connection.query
      .selectFrom('noticeOutbox')
      .select(['id'])
      .where('scope', '=', `approval:run:${run!.id}`)
      .execute<{ id: string }>();
    const taken = await Promise.all([
      outbox.run(row!.id),
      outbox.run(row!.id),
      outbox.run(row!.id),
    ]);
    expect(taken.filter(Boolean)).toHaveLength(1);
    await settle(app);
    const keys = sent.mock.calls.map(([input]) => input.idempotencyKey);
    for (const task of await tasks(connection, id))
      expect(
        keys.filter((key) => key === `approval:task:${task.id}`),
      ).toHaveLength(1);
  } finally {
    enqueue.mockRestore();
    sent.mockRestore();
  }
});

test('notices of a process that died after the commit are sent by the outbox sweep, never twice by the resend sweep (perf B1)', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const outbox = app.container.resolve(noticeOutboxToken);
  const approval = app.container.resolve(approvalServiceToken);
  await flow(admin, 'SCRASH', [
    { title: 'Một', groups: [{ sources: [users(ids.p32)] }] },
  ]);
  await settle(app);
  const enqueue = vi.spyOn(outbox, 'enqueue').mockResolvedValue(undefined);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    const id = await submitted(as.dat, 'SCRASH');
    enqueue.mockRestore();
    const [task] = await tasks(connection, id);
    const key = `approval:task:${task!.id}`;
    const count = () =>
      sent.mock.calls.filter(([input]) => input.idempotencyKey === key).length;
    expect(count()).toBe(0);
    // The resend sweep, past its minute, leaves the run to its outbox row.
    await approval.sweep(new Date(Date.now() + 2 * 60_000));
    expect(count()).toBe(0);
    // The outbox sweep takes the row only once it is 3 minutes old and its job never came: a row whose job is still
    // waiting in Redis behind others is left to that job.
    expect((await outbox.sweep(new Date())).requeued).toBe(0);
    expect(
      (await outbox.sweep(new Date(Date.now() + 2 * 60_000))).requeued,
    ).toBe(0);
    expect(
      (await outbox.sweep(new Date(Date.now() + 3 * 60_000 + 1_000))).requeued,
    ).toBeGreaterThanOrEqual(1);
    await settle(app);
    expect(count()).toBe(1);
    await approval.sweep(new Date(Date.now() + 2 * 60_000));
    expect(count()).toBe(1);
  } finally {
    enqueue.mockRestore();
    sent.mockRestore();
  }
});

test('a notice already in the notification log with other content counts as sent: no endless resend (perf B1a)', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const approval = app.container.resolve(approvalServiceToken);
  const notifications = app.container.resolve(notificationServiceToken);

  // The real plugin: the same key with other words is a conflict, and the notifier takes it as queued.
  const notice = {
    key: `approval:test:${randomUUID()}`,
    kind: 'approved' as const,
    userId: ids.p33,
    path: '/inbox',
    variables: { type: 'A', number: 'A-1', submitter: 'Người dat' },
  };
  expect(await approval.notifier.deliver([notice])).toEqual([notice.key]);
  const conflict = vi.spyOn(notifications, 'send');
  try {
    expect(
      await approval.notifier.deliver([
        { ...notice, variables: { ...notice.variables, number: 'A-2' } },
      ]),
    ).toEqual([notice.key]);
    await expect(conflict.mock.results[0]!.value).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_CONFLICT',
    });
  } finally {
    conflict.mockRestore();
  }

  // The sweep: a task whose mark was lost after its Delivery, sent again and answered with a conflict, is marked.
  await flow(admin, 'SCONFLICT', [
    { title: 'Một', groups: [{ sources: [users(ids.p33)] }] },
  ]);
  const id = await submitted(as.dat, 'SCONFLICT');
  await settle(app);
  const [task] = await tasks(connection, id);
  const key = `approval:task:${task!.id}`;
  await connection.query
    .updateTable('approvalTasks')
    .set({ notifiedAt: null, createdAt: new Date(Date.now() - 5 * 60_000) })
    .where('id', '=', task!.id)
    .execute();
  const sent = vi
    .spyOn(notifications, 'send')
    .mockImplementation(async (input) => {
      if (input.idempotencyKey === key)
        throw Object.assign(new Error('conflict'), {
          code: 'IDEMPOTENCY_KEY_CONFLICT',
        });
      return {} as Awaited<ReturnType<typeof notifications.send>>;
    });
  try {
    const count = () =>
      sent.mock.calls.filter(([input]) => input.idempotencyKey === key).length;
    await approval.sweep();
    expect(count()).toBe(1);
    const [marked] = await connection.query
      .selectFrom('approvalTasks')
      .select(['notifiedAt'])
      .where('id', '=', task!.id)
      .execute<{ notifiedAt: unknown }>();
    expect(marked!.notifiedAt).toBeTruthy();
    await approval.sweep();
    await approval.sweep();
    expect(count()).toBe(1);
  } finally {
    sent.mockRestore();
  }
});

test('the end of a round: the notices of "bị trả lại" and "đã duyệt" and what the Inbox pane reads for them (inbox.md rule 22)', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    await flow(admin, 'SEND', [
      { title: 'Trưởng phòng', groups: [{ sources: [users(ids.p28)] }] },
    ]);
    const returned = await submitted(as.dat, 'SEND', { amount: 12_500_000 });
    const reject = await act(as.p28, await taskOf(as.p28, returned), 'reject', {
      reason: 'thiếu chữ ký của kế toán',
      returnTo: 'submitter',
    });
    expect(reject.status).toBe(200);
    // A second document of the same flow, approved with a remark.
    const approved = await submitted(as.dat, 'SEND', { amount: 3_000_000 });
    const yes = await act(as.p28, await taskOf(as.p28, approved), 'approve', {
      comment: 'đã đối chiếu hợp đồng',
    });
    expect(yes.status).toBe(200);
    await settle(app);

    for (const [recordId, outcome] of [
      [returned, 'returned'],
      [approved, 'approved'],
    ] as const) {
      // The submitter is told once, in the Inbox, with the outcome in the route (the client draws the tile from it).
      const notice = sent.mock.calls.find(
        ([input]) =>
          input.idempotencyKey.endsWith(`:${outcome}`) &&
          (
            input.messages as { inbox?: { target?: { path?: string } } }
          ).inbox?.target?.path?.includes(`${recordId}`),
      )?.[0] as {
        messages: {
          inbox: { to: string; title: string; target: { path: string } };
        };
      };
      expect(notice).toBeDefined();
      expect(notice.messages.inbox.to).toBe(ids.dat);
      const path = notice.messages.inbox.target.path;
      expect(path).toMatch(
        new RegExp(
          `^/inbox\\?kind=approval&approvalItem=run%3AA%3A${recordId}%3A[^&]+&result=${outcome}$`,
          'u',
        ),
      );
      const runId = decodeURIComponent(
        new URLSearchParams(path.split('?')[1]).get('approvalItem')!,
      ).split(':')[3]!;

      // What the pane reads when it opens: the round with that run id, the person, their level and their remark.
      const progress = await api(
        as.dat,
        `/approvals/documents/A/${recordId}/progress`,
      );
      expect(progress.status).toBe(200);
      const round = (
        progress.body.data as {
          runId: string;
          status: string;
          submitter: { id: string } | null;
          levels: {
            title: string;
            tasks: {
              status: string;
              decidedAt: string | null;
              comment: string | null;
              assignee: { name: string } | null;
            }[];
          }[];
        }[]
      ).find((item) => item.runId === runId)!;
      expect(round).toMatchObject({
        status: outcome,
        submitter: { id: ids.dat },
      });
      const decided = round.levels
        .flatMap((level) =>
          level.tasks.map((task) => ({ task, level: level.title })),
        )
        .find(({ task }) => task.decidedAt);
      expect(decided).toMatchObject({
        level: 'Trưởng phòng',
        task: {
          status: outcome === 'returned' ? 'rejected' : 'approved',
          assignee: { name: 'Người p28' },
          comment:
            outcome === 'returned'
              ? 'thiếu chữ ký của kế toán'
              : 'đã đối chiếu hợp đồng',
        },
      });

      // The document card: the record page bundle for the submitter, with the status and the money field.
      const bundle = await api(as.dat, `/documents/A/records/${recordId}/page`);
      expect(bundle.status).toBe(200);
      expect(bundle.body.data).toMatchObject({
        type: { title: expect.any(String) },
        record: {
          id: recordId,
          status: outcome,
          amount: expect.anything(),
        },
      });
    }
  } finally {
    sent.mockRestore();
  }
});

test('locking an account moves its pending approvals to the delegate or the head, one trail row each, and keeps what nobody takes', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const { admin, as, ids } = w;
  const now = Date.now();
  // p34 and p36 sit in Phòng 4 (head: chi); p35 has a delegate in force (p36); p37 is in no unit and has none.
  expect(
    (
      await admin.fetch(
        '/org/units/g4/members',
        send({ userIds: [ids.p34, ids.p36], primary: true }),
      )
    ).status,
  ).toBe(200);
  for (const [tag, who] of [
    ['SLK1', ids.p34],
    ['SLK2', ids.p35],
    ['SLK3', ids.p37],
  ] as const)
    await flow(admin, tag, [
      { title: tag, groups: [{ sources: [users(who)] }] },
    ]);
  const a = await submitted(as.dat, 'SLK1');
  const b = await submitted(as.dat, 'SLK2');
  const c = await submitted(as.dat, 'SLK3');
  const delegated = await api(as.p35, '/approvals/delegations', {
    toUserId: ids.p36,
    startsAt: new Date(now - HOUR).toISOString(),
    endsAt: new Date(now + 24 * HOUR).toISOString(),
  });
  expect(delegated.status).toBe(200);
  const lock = (session: Session, userId: string) =>
    api(session, `/erp/users/${userId}/lock`, {});

  // 401 without a session, 403 for a person who may not disable accounts, 404 for nobody.
  expect(
    (await testApp.request(`/erp/users/${ids.p34}/lock`, send({}))).status,
  ).toBe(401);
  expect((await lock(as.p11, ids.p34)).status).toBe(403);
  expect((await lock(admin, 'no-such-account')).status).toBe(404);
  expect(await holders(connection, w, a)).toEqual({ p34: 'pending' });

  // The dialog's preview and the lock use one rule: the same people with the same counts.
  const preview = await api(
    admin,
    `/erp/settingsFigures/lockPreview?userId=${ids.p35}`,
  );
  expect(preview.status).toBe(200);
  const previewed = (
    preview.body.data as {
      approvals: {
        destinations: { kind: string; user: { id: string }; count: number }[];
      };
    }
  ).approvals.destinations;
  expect(previewed).toEqual([
    expect.objectContaining({
      kind: 'delegate',
      user: expect.objectContaining({ id: ids.p36 }),
      count: 1,
    }),
  ]);

  const head = await lock(admin, ids.p34);
  expect(head.status).toBe(200);
  expect(head.body.data).toMatchObject({
    moved: {
      total: 1,
      destinations: [{ kind: 'head', user: { id: ids.chi }, count: 1 }],
    },
    kept: 0,
  });
  expect(await holders(connection, w, a)).toEqual({
    p34: 'transferred',
    chi: 'pending',
  });
  // Locking it again finds nothing left to move.
  expect((await lock(admin, ids.p34)).body.data).toMatchObject({
    moved: { total: 0 },
    kept: 0,
  });

  const toDelegate = await lock(admin, ids.p35);
  expect(toDelegate.body.data).toMatchObject({
    moved: {
      total: 1,
      destinations: previewed.map((row) => ({
        kind: row.kind,
        user: { id: row.user.id },
        count: row.count,
      })),
    },
  });
  expect(await holders(connection, w, b)).toEqual({
    p35: 'transferred',
    p36: 'pending',
  });
  expect((await inbox(as.p36, b))[0]!.delegatedFrom?.id).toBe(ids.p35);

  // Nobody takes it: the task stays, and the answer says so before and after.
  const stays = await lock(admin, ids.p37);
  expect(stays.body.data).toMatchObject({ moved: { total: 0 }, kept: 1 });
  expect(await holders(connection, w, c)).toEqual({ p37: 'pending' });

  // One trail row on each document that moved, by the one who locked, and none on the one that stayed.
  const moved = await connection.query
    .selectFrom('auditEvents')
    .select(['objectId', 'action', 'actorType'])
    .where('action', '=', 'approval.lockTransfer')
    .where('objectId', 'in', [a, b, c])
    .execute<{ objectId: string; action: string; actorType: string }>();
  expect(moved.map((row) => row.objectId).sort()).toEqual([a, b].sort());
  expect(moved.every((row) => row.actorType === 'user')).toBe(true);
  // The accounts are locked.
  const locked = await connection.query
    .selectFrom('user')
    .select(['id', 'disabledAt'])
    .where('id', 'in', [ids.p34, ids.p35, ids.p37])
    .execute<{ id: string; disabledAt: unknown }>();
  expect(locked.every((row) => row.disabledAt)).toBe(true);
  // The plugin's own disable route moves the tasks too: p36 sits in Phòng 4, so what p35 delegated goes up to its head.
  expect(
    (await admin.fetch(`/users/${ids.p36}/disable`, send(undefined))).status,
  ).toBe(200);
  expect(await holders(connection, w, b)).toEqual({
    p35: 'transferred',
    p36: 'transferred',
    chi: 'pending',
  });
});
