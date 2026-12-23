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
import { assignmentServiceToken } from '../../server/assignment/service.js';
import { registerFakeTypes } from './documents-fixture.js';
import { keyed, operationKey } from './submission-fixture.js';

/**
 * Work assignment, "Phân việc" (assignment.md; build-plan.md, phase 10, "Tình huống" and "Hiệu năng"), on the fake
 * types: an approved A makes the work "Lập B", sent to Phòng 1, whose head gives it to the units under it, each taking
 * it its own way. Each test uses its own A, so the work of one never meets another's.
 */
vi.setConfig({ testTimeout: 300_000 });

/** Notices leave through the outbox in a job after the commit (perf-background.md, B1): wait until it is empty. */
const settle = (app: Application) =>
  app.container.resolve(noticeOutboxToken).idle();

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
const okay = (reply: Reply, status = 200) =>
  expect({ status: reply.status, error: reply.body.error }).toMatchObject({
    status,
  });
const refused = (reply: Reply, status: number, reason: string) =>
  expect({ status: reply.status, reason: reply.body.error?.reason }).toEqual({
    status,
    reason,
  });

const PEOPLE = [
  'truong', // head of Phòng 1, where every A's work arrives
  'totruong', // head of Tổ 1
  'hung',
  'lan',
  'dp', // a dispatcher named on Tổ 1
  'mai', // Kho: Giao thẳng to Mai
  'nghi', // Kho 2: Giao thẳng to Nghi, away with a delegation to Thay
  'thay',
  'x',
  'y',
  'z', // RR: round robin
  'q1',
  'q2',
  'q3', // LO: least open work
  's1',
  's2', // Pool: a shared queue
  'to2', // head of Tổ 2
  'r1',
  'r2',
] as const;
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
    const units = [
      { id: 'wp1', title: 'Phòng 1', headId: ids.truong },
      { id: 'wt1', title: 'Tổ 1', parentId: 'wp1', headId: ids.totruong },
      { id: 'wkho', title: 'Kho', parentId: 'wp1' },
      { id: 'wkho2', title: 'Kho 2', parentId: 'wp1' },
      { id: 'wrr', title: 'Xoay vòng', parentId: 'wp1' },
      { id: 'wlo', title: 'Ít việc', parentId: 'wp1' },
      { id: 'wpool', title: 'Hàng chung', parentId: 'wp1' },
      { id: 'wt2', title: 'Tổ 2', parentId: 'wp1', headId: ids.to2 },
    ];
    for (const unit of units)
      expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
    const members: [string, string[]][] = [
      ['wp1', [ids.truong]],
      ['wt1', [ids.totruong, ids.hung, ids.lan, ids.dp]],
      ['wkho', [ids.mai]],
      ['wkho2', [ids.nghi, ids.thay]],
      ['wrr', [ids.x, ids.y, ids.z]],
      ['wlo', [ids.q1, ids.q2, ids.q3]],
      ['wpool', [ids.s1, ids.s2]],
      ['wt2', [ids.to2, ids.r1, ids.r2]],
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
    // How each unit takes work (Tổ chức › Nhận việc).
    const intakes: [string, Record<string, unknown>][] = [
      ['wt1', { mode: 'dispatch', dispatcherIds: [ids.dp] }],
      ['wkho', { mode: 'direct', assigneeId: ids.mai }],
      ['wkho2', { mode: 'direct', assigneeId: ids.nghi }],
      [
        'wrr',
        {
          mode: 'auto',
          autoMode: 'roundRobin',
          autoAssigneeIds: [ids.x, ids.y, ids.z],
        },
      ],
      [
        'wlo',
        {
          mode: 'auto',
          autoMode: 'leastOpen',
          autoAssigneeIds: [ids.q1, ids.q2, ids.q3],
        },
      ],
      ['wpool', { mode: 'pool' }],
    ];
    for (const [unit, intake] of intakes)
      okay(await api(admin, `/work/units/${unit}/intake`, intake, 'PUT'));
    // Lập B is done by whoever the work is assigned to; their role makes B and never views A.
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'worker',
      grants: [
        {
          resource: { type: 'composite', id: 'doc.B' },
          actions: [
            ['view', 'erp.personal'],
            ['create', null],
            ['update', 'erp.personal'],
            ['delete', 'erp.personal'],
            ['submit', 'erp.personal'],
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
        permissionSet: 'worker',
        subject: { type: 'user', id: ids[name] },
      });
    // The step: an approved A sends "Lập B" to Phòng 1; 2 hours to dispatch, 4 to do.
    okay(
      await api(
        admin,
        '/work/steps/A.b',
        {
          enabled: true,
          targetRule: 'fixed',
          targetUnitId: 'wp1',
          dispatchDueHours: 2,
          workDueHours: 4,
          expectedVersion: 0,
        },
        'PUT',
      ),
    );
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

/** An A with `lines` lines of 10, approved at once (no flow); its work waits in Phòng 1's queue. */
async function approvedA(
  admin: Session,
  lines = 1,
): Promise<{ id: string; lineIds: string[] }> {
  const reply = await api(admin, '/documents/A/records', {
    values: { title: `W ${randomUUID().slice(0, 8)}` },
    lines: {
      items: Array.from({ length: lines }, (_, index) => ({
        values: { product: `P${index + 1}`, qty: 10 },
      })),
    },
  });
  okay(reply, 201);
  const id = (reply.body.data as { id: string }).id;
  const submitted = await api(
    admin,
    `/documents/A/records/${id}/transitions/submit`,
    {},
  );
  expect(submitted).toMatchObject({
    status: 200,
    body: { data: { status: 'approved' } },
  });
  const read = await api(admin, `/documents/A/records/${id}`);
  const lineIds = (
    (read.body.data as { lines: { items: { id: string }[] } }).lines.items ?? []
  ).map((line) => String(line.id));
  return { id, lineIds };
}

interface ItemRow {
  id: string;
  status: string;
  queueKind: string | null;
  holderUnitId: string | null;
  assigneeId: string | null;
  unitPath: string | null;
  lineIds: unknown;
  downstreamId: string | null;
  remindedAt: unknown;
  escalatedAt: unknown;
  note: string | null;
}

async function itemsOf(
  connection: DatabaseConnection,
  sourceId: string,
): Promise<ItemRow[]> {
  return connection.query
    .selectFrom('workItems')
    .selectAll()
    .where('sourceId', '=', sourceId)
    .orderBy('createdAt')
    .orderBy('id')
    .execute<ItemRow>();
}
async function only(
  connection: DatabaseConnection,
  sourceId: string,
): Promise<ItemRow> {
  const rows = await itemsOf(connection, sourceId);
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

async function access(
  connection: DatabaseConnection,
  id: string,
): Promise<{ viewerUsers: string; workUnits: string }> {
  const row = await connection.query
    .selectFrom('testDocA')
    .select(['viewerUsers', 'workUnits'])
    .where('id', '=', id)
    .executeTakeFirst<{
      viewerUsers: string | null;
      workUnits: string | null;
    }>();
  return {
    viewerUsers: row?.viewerUsers ?? '',
    workUnits: row?.workUnits ?? '',
  };
}

async function auditActions(
  connection: DatabaseConnection,
  objectId: string,
): Promise<string[]> {
  const rows = await connection.query
    .selectFrom('auditEvents')
    .select(['action'])
    .where('objectId', '=', objectId)
    .orderBy('id')
    .execute<{ action: string }>();
  return rows
    .map((row) => row.action)
    .filter((action) => action.startsWith('work.'));
}

const dispatch = (
  session: Session,
  itemIds: string[],
  to: { userId?: string; unitId?: string },
) => api(session, '/work/items/dispatch', { itemIds, ...to });

/** Xác nhận B: only a confirmed document below finishes the work. */
async function confirmB(session: Session, reply: { body: { data?: unknown } }) {
  const id = (reply.body.data as { id: string }).id;
  okay(await api(session, `/documents/B/records/${id}/transitions/submit`, {}));
}

const createB = (
  session: Session,
  a: string,
  workItemId?: string,
  lines?: unknown,
) =>
  api(session, '/documents/B/records', {
    values: {},
    sources: [{ type: 'A', id: a }],
    ...(workItemId ? { workItemId } : {}),
    ...(lines ? { lines } : {}),
  });

async function creatableB(session: Session, a: string): Promise<boolean> {
  const reply = await api(session, `/documents/A/records/${a}/process`);
  okay(reply);
  const progress = (
    reply.body.data as { progress: { type: string; creatable: boolean }[] }
  ).progress;
  return progress.find((part) => part.type === 'B')!.creatable;
}

test(
  'A-001 → Phòng 1 → Tổ 1 → Hùng: the assignee sees A without Xem, only they get B in "Tạo ▾", B makes it done',
  { timeout: 300_000 },
  async ({ app, testApp, database, connection }) => {
    const { admin, as, ids } = await world(app, testApp, database);
    const notifications = app.container.resolve(notificationServiceToken);
    const sent = vi.spyOn(notifications, 'send');
    const a = await approvedA(admin);
    let item = await only(connection, a.id);
    expect(item).toMatchObject({
      status: 'queued',
      queueKind: 'dispatch',
      holderUnitId: 'wp1',
      assigneeId: null,
      unitPath: '|wp1|',
    });
    expect(await access(connection, a.id)).toEqual({
      viewerUsers: '',
      workUnits: '|wp1|',
    });
    // Phòng 1's head is told and finds it in Hàng chờ; Hùng does not see it.
    await settle(app);
    expect(sent.mock.calls.map(([input]) => input.idempotencyKey)).toContain(
      `work:${item.id}:1:queued:${ids.truong}`,
    );
    const queue = await api(as.truong, '/work/items?view=queue');
    okay(queue);
    expect(
      (queue.body.data as { items: { id: string }[] }).items.map(
        (row) => row.id,
      ),
    ).toContain(item.id);
    expect(
      (queue.body.data as { units: { id: string }[] }).units.map((u) => u.id),
    ).toContain('wp1');
    refused(
      await api(as.hung, `/work/items/${item.id}`),
      404,
      'ITEM_NOT_FOUND',
    );
    // Chia cho…: the units under Phòng 1 with their intake.
    const candidates = await api(as.truong, '/work/units/wp1/candidates');
    okay(candidates);
    expect(
      (candidates.body.data as { units: { id: string; mode: string }[] }).units,
    ).toEqual(
      expect.arrayContaining([
        { id: 'wt1', title: 'Tổ 1', mode: 'dispatch' },
        { id: 'wrr', title: 'Xoay vòng', mode: 'auto' },
      ]),
    );
    refused(
      await api(as.hung, '/work/units/wp1/candidates'),
      403,
      'NOT_ALLOWED',
    );
    okay(await dispatch(as.truong, [item.id], { unitId: 'wt1' }));
    item = await only(connection, a.id);
    expect(item).toMatchObject({
      status: 'queued',
      holderUnitId: 'wt1',
      unitPath: '|wp1|wt1|',
    });
    // Tổ 1's head and its named dispatcher both see the queue, and A.
    for (const who of [as.totruong, as.dp]) {
      const list = await api(who, '/work/items?view=queue&unitId=wt1');
      expect(
        (list.body.data as { items: { id: string }[] }).items.map(
          (row) => row.id,
        ),
      ).toContain(item.id);
      okay(await api(who, `/documents/A/records/${a.id}`));
    }
    // While it waits in Tổ 1, its dispatcher may Tự làm, so B is in their "Tạo ▾".
    expect(await creatableB(as.totruong, a.id)).toBe(true);
    const people = await api(as.totruong, '/work/units/wt1/candidates');
    expect(
      (people.body.data as { people: { id: string; open: number }[] }).people,
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: ids.hung, open: 0 }),
        expect.objectContaining({ id: ids.lan, open: 0 }),
      ]),
    );
    okay(await dispatch(as.totruong, [item.id], { userId: ids.hung }));
    item = await only(connection, a.id);
    expect(item).toMatchObject({ status: 'assigned', assigneeId: ids.hung });
    expect(await access(connection, a.id)).toEqual({
      viewerUsers: `|${ids.hung}|`,
      workUnits: '|wp1|wt1|',
    });
    // Hùng views A though his role has no Xem of A; Lan, in the same unit, does not.
    okay(await api(as.hung, `/documents/A/records/${a.id}`));
    expect((await api(as.lan, `/documents/A/records/${a.id}`)).status).toBe(
      404,
    );
    // "Tạo ▾": B for Hùng, not for the head any more.
    expect(await creatableB(as.hung, a.id)).toBe(true);
    expect(await creatableB(as.totruong, a.id)).toBe(false);
    refused(await createB(as.totruong, a.id), 403, 'WORK_NOT_ASSIGNED');
    const count = await api(as.hung, '/work/count');
    expect(count.body.data).toEqual({ assigned: 1, queue: 0 });
    const detail = await api(as.hung, `/work/items/${item.id}`);
    okay(detail);
    expect(detail.body.data).toMatchObject({
      sourceStatus: 'approved',
      actions: { create: true, giveBack: true, dispatch: false, claim: false },
    });
    // Lập B: a draft keeps the work open; confirmed, it is done, and Hùng's view of A was the work's and goes with it.
    const b = await createB(as.hung, a.id, item.id);
    okay(b, 201);
    expect(await only(connection, a.id)).toMatchObject({
      status: 'assigned',
      downstreamId: (b.body.data as { id: string }).id,
    });
    await confirmB(as.hung, b);
    item = await only(connection, a.id);
    expect(item).toMatchObject({
      status: 'done',
      downstreamId: (b.body.data as { id: string }).id,
    });
    expect(await access(connection, a.id)).toEqual({
      viewerUsers: '',
      workUnits: '',
    });
    expect((await api(as.hung, '/work/count')).body.data).toEqual({
      assigned: 0,
      queue: 0,
    });
    const done = await api(as.hung, '/work/items?view=done');
    expect(
      (done.body.data as { items: { id: string }[] }).items.map(
        (row) => row.id,
      ),
    ).toContain(item.id);
    expect(await auditActions(connection, a.id)).toEqual([
      'work.create',
      'work.dispatch',
      'work.dispatch',
      'work.done',
    ]);
    sent.mockRestore();
  },
);

test('Giao thẳng to Mai; to a person away, their approval delegate, one step', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const a = await approvedA(admin);
  const item = await only(connection, a.id);
  okay(await dispatch(as.truong, [item.id], { unitId: 'wkho' }));
  expect(await only(connection, a.id)).toMatchObject({
    status: 'assigned',
    holderUnitId: 'wkho',
    assigneeId: ids.mai,
    unitPath: '|wp1|wkho|',
  });
  // Nghi is away: his approvals go to Thay, and so does his new work.
  const now = Date.now();
  okay(
    await api(as.nghi, '/approvals/delegations', {
      toUserId: ids.thay,
      startsAt: new Date(now + 1000).toISOString(),
      endsAt: new Date(now + 24 * HOUR).toISOString(),
    }),
  );
  await new Promise((resolve) => setTimeout(resolve, 1500));
  const away = await approvedA(admin);
  const second = await only(connection, away.id);
  okay(await dispatch(as.truong, [second.id], { unitId: 'wkho2' }));
  expect(await only(connection, away.id)).toMatchObject({
    status: 'assigned',
    assigneeId: ids.thay,
  });
});

test('Chia tự động xoay vòng: x, y, z, x, the turn kept on the unit', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const given: string[] = [];
  for (let round = 0; round < 4; round += 1) {
    const a = await approvedA(admin);
    const item = await only(connection, a.id);
    okay(await dispatch(as.truong, [item.id], { unitId: 'wrr' }));
    given.push(String((await only(connection, a.id)).assigneeId));
  }
  expect(given).toEqual([ids.x, ids.y, ids.z, ids.x]);
  const unit = await connection.query
    .selectFrom('orgUnits')
    .select(['intakeCursor'])
    .where('id', '=', 'wrr')
    .executeTakeFirst<{ intakeCursor: string }>();
  expect(unit?.intakeCursor).toBe(ids.x);
});

test('ít việc nhất counts every unfinished item; a tie goes to the first in the fixed order', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const deal = async () => {
    const a = await approvedA(admin);
    const item = await only(connection, a.id);
    okay(await dispatch(as.truong, [item.id], { unitId: 'wlo' }));
    const after = await only(connection, a.id);
    return { a: a.id, item: after.id, to: String(after.assigneeId) };
  };
  // All at 0: q1 first; then q2 (q1 has one).
  const first = await deal();
  const second = await deal();
  expect([first.to, second.to]).toEqual([ids.q1, ids.q2]);
  // Q1 does hers: q1 0, q2 1, q3 0. A tie of q1 and q3 goes to q1 (round robin would give q3).
  const hers = await createB(as.q1, first.a, first.item);
  okay(hers, 201);
  await confirmB(as.q1, hers);
  expect((await deal()).to).toBe(ids.q1);
});

test('Hàng chờ chung: two people press Nhận at once, the second is told someone has it', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const a = await approvedA(admin);
  const item = await only(connection, a.id);
  okay(await dispatch(as.truong, [item.id], { unitId: 'wpool' }));
  expect(await only(connection, a.id)).toMatchObject({
    status: 'queued',
    queueKind: 'pool',
    holderUnitId: 'wpool',
  });
  for (const who of [as.s1, as.s2]) {
    const list = await api(who, '/work/items?view=queue');
    expect(
      (list.body.data as { items: { id: string }[] }).items.map(
        (row) => row.id,
      ),
    ).toContain(item.id);
    expect((await api(who, `/work/items/${item.id}`)).body.data).toMatchObject({
      actions: { claim: true, dispatch: false },
    });
  }
  const replies = await Promise.all([
    api(as.s1, `/work/items/${item.id}/claim`, {}),
    api(as.s2, `/work/items/${item.id}/claim`, {}),
  ]);
  const statuses = replies.map((reply) => reply.status).sort();
  expect(statuses).toEqual([200, 409]);
  expect(
    replies.find((reply) => reply.status === 409)!.body.error?.reason,
  ).toBe('ITEM_TAKEN');
  const winner = replies[0]!.status === 200 ? ids.s1 : ids.s2;
  expect(await only(connection, a.id)).toMatchObject({
    status: 'assigned',
    assigneeId: winner,
    // Taken, not handed out: the road of the item names the person, not the machine.
    assignedById: winner,
  });
  // Someone outside the pool may not claim.
  refused(
    await api(as.lan, `/work/items/${item.id}/claim`, {}),
    404,
    'ITEM_NOT_FOUND',
  );
});

test('Trả lại goes back to the queue of the unit that gave it; Chia lại takes it back from below', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const a = await approvedA(admin);
  const { id } = await only(connection, a.id);
  okay(await dispatch(as.truong, [id], { unitId: 'wt1' }));
  okay(await dispatch(as.totruong, [id], { userId: ids.hung }));
  // A reason is required.
  expect(
    (await api(as.hung, `/work/items/${id}/return`, { reason: ' ' })).status,
  ).toBe(400);
  okay(
    await api(as.hung, `/work/items/${id}/return`, { reason: 'Thiếu hàng' }),
  );
  expect(await only(connection, a.id)).toMatchObject({
    status: 'queued',
    queueKind: 'dispatch',
    holderUnitId: 'wt1',
    assigneeId: null,
    note: 'Thiếu hàng',
  });
  expect(await access(connection, a.id)).toEqual({
    viewerUsers: '',
    workUnits: '|wp1|wt1|',
  });
  await settle(app);
  const keys = sent.mock.calls.map(([input]) => input.idempotencyKey);
  expect(keys.some((key) => key.endsWith(`:returned:${ids.totruong}`))).toBe(
    true,
  );
  expect(await auditActions(connection, a.id)).toContain('work.return');
  // Tổ 1 gives it to Lan; Phòng 1's head takes it back to give it again.
  okay(await dispatch(as.totruong, [id], { userId: ids.lan }));
  expect((await api(as.truong, `/work/items/${id}`)).body.data).toMatchObject({
    actions: { takeBack: true },
  });
  okay(await api(as.truong, `/work/items/${id}/takeBack`, {}));
  expect(await only(connection, a.id)).toMatchObject({
    status: 'queued',
    holderUnitId: 'wp1',
    assigneeId: null,
    unitPath: '|wp1|',
  });
  await settle(app);
  expect(
    sent.mock.calls.some(([input]) =>
      input.idempotencyKey.endsWith(`:takenBack:${ids.lan}`),
    ),
  ).toBe(true);
  refused(await api(as.lan, `/work/items/${id}`), 404, 'ITEM_NOT_FOUND');
  // Already in Phòng 1's own queue: nothing to take back.
  refused(
    await api(as.truong, `/work/items/${id}/takeBack`, {}),
    403,
    'NOT_ALLOWED',
  );
  sent.mockRestore();
});

test('Tách dòng: a piece of its own; B takes only its lines; a paused source cannot be made; closing cancels the rest', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const a = await approvedA(admin, 3);
  const { id } = await only(connection, a.id);
  const [l1, l2, l3] = a.lineIds as [string, string, string];
  refused(
    await api(as.truong, `/work/items/${id}/split`, { lineIds: [l1, l2, l3] }),
    400,
    'LINES_INVALID',
  );
  refused(
    await api(as.hung, `/work/items/${id}/split`, { lineIds: [l1] }),
    404,
    'ITEM_NOT_FOUND',
  );
  const split = await api(as.truong, `/work/items/${id}/split`, {
    lineIds: [l1],
  });
  okay(split);
  const piece = (split.body.data as { itemId: string }).itemId;
  const rows = await itemsOf(connection, a.id);
  expect(rows).toHaveLength(2);
  const lines = (row: ItemRow) =>
    typeof row.lineIds === 'string' ? JSON.parse(row.lineIds) : row.lineIds;
  expect(lines(rows.find((row) => row.id === id)!)).toEqual([l2, l3]);
  expect(lines(rows.find((row) => row.id === piece)!)).toEqual([l1]);
  okay(await dispatch(as.truong, [piece], { unitId: 'wt1' }));
  okay(await dispatch(as.totruong, [piece], { userId: ids.hung }));
  // The form of "Lập B" holds the piece's line only.
  const draft = await api(as.hung, '/documents/B/draft', {
    sources: [{ type: 'A', id: a.id }],
    workItemId: piece,
  });
  okay(draft);
  const drafted = (
    draft.body.data as {
      lines: { items: { source: { lineId: string } }[] };
    }
  ).lines.items;
  expect(drafted.map((line) => line.source.lineId)).toEqual([l1]);
  // A line outside the piece is refused; without lines, B takes the piece's.
  refused(
    await createB(as.hung, a.id, piece, {
      items: [
        {
          values: { product: 'P2', qty: 1 },
          source: { type: 'A', id: a.id, lineId: l2 },
        },
      ],
    }),
    403,
    'WORK_NOT_ASSIGNED',
  );
  const b = await createB(as.hung, a.id, piece);
  okay(b, 201);
  const bId = (b.body.data as { id: string }).id;
  const links = await connection.query
    .selectFrom('docLinks')
    .select(['sourceLineId'])
    .where('targetKey', '=', `B:${bId}`)
    .execute<{ sourceLineId: string | null }>();
  expect(links.map((link) => link.sourceLineId).filter(Boolean)).toEqual([l1]);
  await confirmB(as.hung, b);
  // A is in progress now; paused, its rest stays in Phòng 1 but cannot be made.
  okay(await api(admin, `/documents/A/records/${a.id}/transitions/pause`, {}));
  expect(
    (await itemsOf(connection, a.id)).find((row) => row.id === id),
  ).toMatchObject({ status: 'queued', holderUnitId: 'wp1' });
  const paused = await api(as.truong, `/work/items/${id}`);
  expect(paused.body.data).toMatchObject({
    sourceStatus: 'paused',
    actions: { create: false, selfAssign: true },
  });
  okay(await api(as.truong, '/work/items/selfAssign', { itemIds: [id] }));
  expect((await createB(as.truong, a.id, id)).status).toBeGreaterThanOrEqual(
    400,
  );
  okay(await api(admin, `/documents/A/records/${a.id}/transitions/resume`, {}));
  // Closed: the unfinished rest is cancelled and its holder told.
  okay(
    await api(admin, `/documents/A/records/${a.id}/transitions/close`, {
      reason: 'đủ rồi',
    }),
  );
  expect(
    (await itemsOf(connection, a.id)).map((row) => [row.id, row.status]),
  ).toEqual(
    expect.arrayContaining([
      [id, 'cancelled'],
      [piece, 'done'],
    ]),
  );
  expect(await access(connection, a.id)).toEqual({
    viewerUsers: '',
    workUnits: '',
  });
});

test('a cancelled source cancels its work; B deleted or cancelled gives the work back to its assignee', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const cancelled = await approvedA(admin);
  const first = await only(connection, cancelled.id);
  okay(
    await api(
      admin,
      `/documents/A/records/${cancelled.id}/transitions/cancel`,
      { reason: 'khách huỷ' },
    ),
  );
  expect(await only(connection, cancelled.id)).toMatchObject({
    status: 'cancelled',
  });
  await settle(app);
  expect(
    sent.mock.calls.some(([input]) =>
      input.idempotencyKey.endsWith(`:cancelled:${ids.truong}`),
    ),
  ).toBe(true);
  refused(
    await dispatch(as.truong, [first.id], { unitId: 'wt1' }),
    400,
    'ITEM_NOT_OPEN',
  );

  const a = await approvedA(admin);
  const { id } = await only(connection, a.id);
  okay(await dispatch(as.truong, [id], { unitId: 'wt1' }));
  okay(await dispatch(as.totruong, [id], { userId: ids.hung }));
  const b = await createB(as.hung, a.id, id);
  okay(b, 201);
  const bId = (b.body.data as { id: string }).id;
  expect((await only(connection, a.id)).status).toBe('assigned');
  // The draft B is deleted: Hùng's again.
  expect(
    (await api(as.hung, `/documents/B/records/${bId}`, undefined, 'DELETE'))
      .status,
  ).toBe(204);
  expect(await only(connection, a.id)).toMatchObject({
    status: 'assigned',
    assigneeId: ids.hung,
    downstreamId: null,
  });
  expect(await access(connection, a.id)).toMatchObject({
    viewerUsers: `|${ids.hung}|`,
  });
  // A second B, approved, then cancelled: Hùng's again.
  const again = await createB(as.hung, a.id, id);
  okay(again, 201);
  const b2 = (again.body.data as { id: string }).id;
  okay(await api(as.hung, `/documents/B/records/${b2}/transitions/submit`, {}));
  expect((await only(connection, a.id)).status).toBe('done');
  okay(
    await api(admin, `/documents/B/records/${b2}/transitions/cancel`, {
      reason: 'sai',
    }),
  );
  expect(await only(connection, a.id)).toMatchObject({
    status: 'assigned',
    assigneeId: ids.hung,
  });
  expect(await auditActions(connection, a.id)).toEqual(
    expect.arrayContaining(['work.done', 'work.reopen']),
  );
  sent.mockRestore();
});

test('people who leave the unit or are disabled: their work goes back to the queue', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const service = app.container.resolve(assignmentServiceToken);
  const a = await approvedA(admin);
  const { id } = await only(connection, a.id);
  okay(await dispatch(as.truong, [id], { unitId: 'wt2' }));
  okay(await dispatch(as.to2, [id], { userId: ids.r1 }));
  expect(
    (
      await admin.fetch(
        `/org/units/wt2/members/${ids.r1}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
  expect(await service.requeueDeparted()).toBeGreaterThanOrEqual(1);
  expect(await only(connection, a.id)).toMatchObject({
    status: 'queued',
    holderUnitId: 'wt2',
    assigneeId: null,
  });
  okay(await dispatch(as.to2, [id], { userId: ids.r2 }));
  expect(
    (await admin.fetch(`/users/${ids.r2}/disable`, send(undefined))).status,
  ).toBe(200);
  expect(await service.requeueDeparted()).toBeGreaterThanOrEqual(1);
  expect(await only(connection, a.id)).toMatchObject({
    status: 'queued',
    assigneeId: null,
  });
  // Nobody gives work to a disabled person.
  refused(
    await dispatch(as.to2, [id], { userId: ids.r2 }),
    400,
    'TARGET_INVALID',
  );
  expect(await auditActions(connection, a.id)).toEqual(
    expect.arrayContaining(['work.requeue']),
  );
});

test('deadlines: past the dispatch deadline the dispatchers are reminded, one more and the head above; the same for the work', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const service = app.container.resolve(assignmentServiceToken);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  const keys = () => sent.mock.calls.map(([input]) => input.idempotencyKey);
  const queued = await approvedA(admin);
  const wait = await only(connection, queued.id);
  okay(await dispatch(as.truong, [wait.id], { unitId: 'wt1' }));
  const working = await approvedA(admin);
  const work = await only(connection, working.id);
  okay(await dispatch(as.truong, [work.id], { unitId: 'wt1' }));
  okay(await dispatch(as.totruong, [work.id], { userId: ids.lan }));
  const now = Date.now();
  // 2 hours: Tổ 1 has not dispatched; its dispatchers are reminded.
  await service.sweep(new Date(now + 2 * HOUR + 60_000));
  expect((await only(connection, queued.id)).remindedAt).toBeTruthy();
  expect((await only(connection, working.id)).remindedAt).toBeFalsy();
  await settle(app);
  expect(
    keys().some(
      (key) =>
        key.startsWith(`work:${wait.id}:`) &&
        key.endsWith(`:dispatchOverdue:${ids.totruong}`),
    ),
  ).toBe(true);
  // 4 hours: one more deadline, to the head of Phòng 1; Lan's work is past its own.
  await service.sweep(new Date(now + 4 * HOUR + 60_000));
  expect((await only(connection, queued.id)).escalatedAt).toBeTruthy();
  await settle(app);
  expect(
    keys().some(
      (key) =>
        key.startsWith(`work:${wait.id}:`) &&
        key.endsWith(`:escalated:${ids.truong}`),
    ),
  ).toBe(true);
  expect((await only(connection, working.id)).remindedAt).toBeTruthy();
  await settle(app);
  expect(
    keys().some(
      (key) =>
        key.startsWith(`work:${work.id}:`) &&
        key.endsWith(`:workOverdue:${ids.lan}`),
    ),
  ).toBe(true);
  // 8 hours: Lan's work goes to Tổ 1's dispatchers.
  await service.sweep(new Date(now + 8 * HOUR + 60_000));
  expect((await only(connection, working.id)).escalatedAt).toBeTruthy();
  await settle(app);
  expect(
    keys().some(
      (key) =>
        key.startsWith(`work:${work.id}:`) &&
        key.endsWith(`:escalated:${ids.totruong}`),
    ),
  ).toBe(true);
  // Once each.
  await settle(app);
  const before = sent.mock.calls.length;
  await service.sweep(new Date(now + 8 * HOUR + 60_000));
  await settle(app);
  expect(
    sent.mock.calls
      .slice(before)
      .some(
        ([input]) =>
          input.idempotencyKey.startsWith(`work:${wait.id}:`) ||
          input.idempotencyKey.startsWith(`work:${work.id}:`),
      ),
  ).toBe(false);
  expect(await auditActions(connection, working.id)).toEqual(
    expect.arrayContaining(['work.overdue', 'work.escalate']),
  );
  sent.mockRestore();
});

test('routes: 401 signed out; Quy trình › Phân việc and Nhận việc need their settings; a step is versioned', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  for (const path of ['/work/count', '/work/items', '/work/steps'])
    expect((await testApp.request(path)).status).toBe(401);
  expect((await api(as.lan, '/work/steps')).status).toBe(403);
  expect(
    (await api(as.lan, '/work/units/wt1/intake', { mode: 'pool' }, 'PUT'))
      .status,
  ).toBe(403);
  expect((await api(as.lan, '/work/units/wt1/intake')).status).toBe(403);
  const steps = await api(admin, '/work/steps?type=A');
  okay(steps);
  expect(steps.body.data).toEqual([
    expect.objectContaining({
      id: 'A.b',
      targetType: 'B',
      enabled: true,
      targetRule: 'fixed',
      targetUnitId: 'wp1',
      splitLines: true,
      version: 1,
    }),
  ]);
  // A stale save is refused; a new one is version 2, and the items made before keep version 1's deadlines.
  refused(
    await api(
      admin,
      '/work/steps/A.b',
      {
        enabled: true,
        targetRule: 'fixed',
        targetUnitId: 'wp1',
        expectedVersion: 0,
      },
      'PUT',
    ),
    409,
    'STEP_CONFLICT',
  );
  refused(
    await api(
      admin,
      '/work/steps/A.b',
      { enabled: true, targetRule: 'fixed', targetUnitId: 'nowhere' },
      'PUT',
    ),
    400,
    'STEP_INVALID',
  );
  const intake = await api(admin, '/work/units/wt1/intake');
  okay(intake);
  expect(intake.body.data).toMatchObject({
    mode: 'dispatch',
    dispatchers: expect.arrayContaining([
      expect.objectContaining({ id: ids.totruong, default: true }),
      expect.objectContaining({ id: ids.dp, default: false }),
    ]),
  });
  // Giao thẳng needs its person; Chia tự động deals only to members.
  refused(
    await api(admin, '/work/units/wt1/intake', { mode: 'direct' }, 'PUT'),
    400,
    'INTAKE_INVALID',
  );
  refused(
    await api(
      admin,
      '/work/units/wt1/intake',
      { mode: 'auto', autoMode: 'roundRobin', autoAssigneeIds: [ids.mai] },
      'PUT',
    ),
    400,
    'INTAKE_INVALID',
  );
  const audit = await connection.query
    .selectFrom('auditEvents')
    .select(['action', 'objectId'])
    .where('action', 'in', ['work.stepUpdate', 'org.intake'])
    .execute<{ action: string; objectId: string }>();
  expect(audit.map((row) => `${row.action}:${row.objectId}`)).toEqual(
    expect.arrayContaining(['work.stepUpdate:A.b', 'org.intake:wt1']),
  );
});

test('performance: the Inbox count is one statement, ít việc nhất one GROUP BY, the sweep 500 at a time', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { ids } = await world(app, testApp, database);
  const service = app.container.resolve(assignmentServiceToken);
  const knex = await connection.client<{
    on(event: 'query', listener: (query: { sql: string }) => void): void;
    off(event: 'query', listener: (query: { sql: string }) => void): void;
  }>();
  const metadata =
    /sqlite_schema|pragma_|__nocobase_collection_metadata|information_schema|pg_catalog|pg_class|pg_index|pg_attribute/u;
  const statements = async (run: () => Promise<unknown>) => {
    const seen: string[] = [];
    const listener = (query: { sql: string }) => {
      // The switched-off list is read outside a request here; a real request has it from the middleware already.
      if (/feature_?toggles/iu.test(query.sql)) return;
      if (!metadata.test(query.sql)) seen.push(query.sql);
    };
    knex.on('query', listener);
    try {
      await run();
    } finally {
      knex.off('query', listener);
    }
    return seen;
  };
  // Warm: the organisation snapshot and the table metadata.
  await service.counts(ids.totruong);
  const count = await statements(() => service.counts(ids.totruong));
  expect(count.filter((sql) => /work_items/u.test(sql))).toHaveLength(1);
  expect(count.length).toBeLessThanOrEqual(2);
  const least = await statements(() =>
    service.openCounts(connection, [ids.q1, ids.q2, ids.q3]),
  );
  expect(least).toHaveLength(1);
  expect(least[0]).toMatch(/group by/iu);

  // 505 items past their deadline in a unit nobody dispatches: two sweeps, 500 then 5.
  const past = new Date(Date.now() - HOUR);
  const rows = Array.from({ length: 505 }, (_, index) => ({
    id: `perf-${index}-${randomUUID().slice(0, 8)}`,
    stepId: 'A.b',
    stepVersionId: 'perf',
    sourceType: 'A',
    sourceId: `perf-${index}`,
    sourceNumber: null,
    targetType: 'B',
    lineIds: null,
    status: 'queued',
    queueKind: 'dispatch',
    holderUnitId: 'perf-nowhere',
    assigneeId: null,
    unitPath: '|perf-nowhere|',
    seq: 0,
    arrivedAt: past,
    assignedAt: null,
    dueAt: past,
    escalateAt: null,
    remindedAt: null,
    escalatedAt: null,
    downstreamType: null,
    downstreamId: null,
    doneById: null,
    doneAt: null,
    cancelledAt: null,
    note: null,
    createdAt: past,
    updatedAt: past,
  }));
  for (let at = 0; at < rows.length; at += 100)
    await connection.query
      .insertInto('workItems')
      .values(rows.slice(at, at + 100))
      .execute();
  try {
    // The application's own minute sweep may take some meanwhile; no pass takes more than 500, and two take all.
    const first = (await service.sweep()).reminded;
    expect(first).toBeLessThanOrEqual(500);
    const second = (await service.sweep()).reminded;
    expect(first + second).toBeLessThanOrEqual(505);
    const left = await connection.query
      .selectFrom('workItems')
      .select((eb) => [eb.fn.countAll().as('count')])
      .where('holderUnitId', '=', 'perf-nowhere')
      .where('remindedAt', 'is', null)
      .executeTakeFirst<{ count: unknown }>();
    expect(Number(left?.count)).toBe(0);
  } finally {
    await connection.query
      .deleteFrom('workItems')
      .where('holderUnitId', '=', 'perf-nowhere')
      .execute();
  }
});

test('one operation key moves work once: Chia cho, Trả lại, Tách dòng and a step saved', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const a = await approvedA(admin, 2);
  const { id } = await only(connection, a.id);
  const count = async (action: string) =>
    (await auditActions(connection, a.id)).filter((name) => name === action)
      .length;

  // Without a key nothing moves.
  const give = { itemIds: [id], unitId: 'wt1' };
  const bare = await keyed(as.truong, '/work/items/dispatch', give, null);
  expect([bare.status, bare.body.error?.reason]).toEqual([
    400,
    'OPERATION_KEY_REQUIRED',
  ]);
  expect(await only(connection, a.id)).toMatchObject({ holderUnitId: 'wp1' });

  // Tách dòng retried: one piece, the same piece answered.
  const split = `/work/items/${id}/split`;
  const cut = operationKey();
  const first = await keyed(as.truong, split, { lineIds: [a.lineIds[0]] }, cut);
  const again = await keyed(as.truong, split, { lineIds: [a.lineIds[0]] }, cut);
  expect([first.status, again.status, again.replayed]).toEqual([
    200,
    200,
    'true',
  ]);
  expect(again.body).toEqual(first.body);
  expect(await itemsOf(connection, a.id)).toHaveLength(2);
  expect(await count('work.split')).toBe(1);
  // A new key is a second split, refused: one line is left, not some of them.
  const twice = await keyed(
    as.truong,
    split,
    { lineIds: [a.lineIds[1]] },
    operationKey(),
  );
  expect([twice.status, twice.body.error?.reason]).toEqual([
    400,
    'LINES_INVALID',
  ]);

  // Chia cho retried: one move, one audit row; a new key finds the work gone from Phòng 1's queue.
  const sent = operationKey();
  const moved = await keyed(as.truong, '/work/items/dispatch', give, sent);
  const removed = await keyed(as.truong, '/work/items/dispatch', give, sent);
  expect([moved.status, removed.status, removed.replayed]).toEqual([
    200,
    200,
    'true',
  ]);
  expect(await count('work.dispatch')).toBe(1);
  const moveAgain = await keyed(
    as.truong,
    '/work/items/dispatch',
    give,
    operationKey(),
  );
  expect(moveAgain.status).toBeGreaterThanOrEqual(400);
  expect(await count('work.dispatch')).toBe(1);

  // Trả lại retried: one return, and its notice to the dispatchers once.
  okay(await dispatch(as.totruong, [id], { userId: ids.hung }));
  const notifications = app.container.resolve(notificationServiceToken);
  const sentNotices = vi.spyOn(notifications, 'send');
  const back = operationKey();
  const reason = { reason: 'Thiếu hàng' };
  const returned = await keyed(
    as.hung,
    `/work/items/${id}/return`,
    reason,
    back,
  );
  const reReturned = await keyed(
    as.hung,
    `/work/items/${id}/return`,
    reason,
    back,
  );
  expect([returned.status, reReturned.status, reReturned.replayed]).toEqual([
    200,
    200,
    'true',
  ]);
  expect(await count('work.return')).toBe(1);
  await settle(app);
  const returnNotices = sentNotices.mock.calls.filter(([input]) =>
    input.idempotencyKey.includes(':returned:'),
  );
  expect(returnNotices.length).toBeGreaterThan(0);
  const calls = sentNotices.mock.calls.length;
  await keyed(as.hung, `/work/items/${id}/return`, reason, back);
  await settle(app);
  expect(sentNotices.mock.calls.length).toBe(calls);
  sentNotices.mockRestore();

  // A step saved twice under one key is one version; a new key is refused as stale.
  const steps = await api(admin, '/work/steps?type=A');
  const step = (steps.body.data as { id: string; version: number }[]).find(
    (row) => row.id === 'A.b',
  )!;
  const body = {
    enabled: true,
    targetRule: 'fixed',
    targetUnitId: 'wp1',
    workDueHours: 72,
    expectedVersion: step.version,
  };
  const saved = operationKey();
  const one = await keyed(admin, '/work/steps/A.b', body, saved, 'PUT');
  const two = await keyed(admin, '/work/steps/A.b', body, saved, 'PUT');
  expect([one.status, two.status, two.replayed]).toEqual([200, 200, 'true']);
  const versions = await connection.query
    .selectFrom('workStepVersions')
    .select(['version'])
    .where('stepId', '=', 'A.b')
    .execute<{ version: number }>();
  expect(Math.max(...versions.map((row) => Number(row.version)))).toBe(
    step.version + 1,
  );
  const stale = await keyed(
    admin,
    '/work/steps/A.b',
    body,
    operationKey(),
    'PUT',
  );
  expect([stale.status, stale.body.error?.reason]).toEqual([
    409,
    'STEP_CONFLICT',
  ]);
});

test('a work notice is not lost when the process dies after the commit: the outbox sweep sends it once (perf B1)', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { admin, ids } = await world(app, testApp, database);
  const outbox = app.container.resolve(noticeOutboxToken);
  await settle(app);
  // No job after the commit, as when the process dies between COMMIT and the hand-over.
  const enqueue = vi.spyOn(outbox, 'enqueue').mockResolvedValue(undefined);
  const notifications = app.container.resolve(notificationServiceToken);
  const sent = vi.spyOn(notifications, 'send');
  try {
    const a = await approvedA(admin);
    enqueue.mockRestore();
    const item = await only(connection, a.id);
    const key = `work:${item.id}:1:queued:${ids.truong}`;
    const count = () =>
      sent.mock.calls.filter(([input]) => input.idempotencyKey === key).length;
    expect(count()).toBe(0);
    const [row] = await connection.query
      .selectFrom('noticeOutbox')
      .select(['status', 'source'])
      .where('scope', '=', `work:${item.id}`)
      .execute<{ status: string; source: string }>();
    expect(row).toEqual({ status: 'pending', source: 'assignment' });
    await outbox.sweep(new Date(Date.now() + 3 * 60_000 + 1_000));
    await settle(app);
    expect(count()).toBe(1);
    await outbox.sweep(new Date(Date.now() + 10 * 60_000));
    await settle(app);
    expect(count()).toBe(1);
  } finally {
    enqueue.mockRestore();
    sent.mockRestore();
  }
});
