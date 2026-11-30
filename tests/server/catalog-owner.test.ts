// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * The owner of catalog records (docs/design/catalogs.md, "Đợt 2"): the bulk `PUT /documents/:type/owner`, the picker's
 * `GET /documents/:type/ownerOptions`, the comment counts a list asks for, and the customer's wider search.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const key = () => `${Date.now()}.${randomUUID()}`;
const send = (body: unknown, method = 'POST', idempotency = key()) => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': idempotency,
  },
  body: body === undefined ? undefined : JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';

interface World {
  admin: Session;
  /** Views every customer and may change the owner of any. */
  lead: Session;
  leadId: string;
  /** Views every customer, creates, and changes the owner of their own only. */
  own: Session;
  ownId: string;
  /** Views customers and nothing else: a fine new owner, and no right to hand records over. */
  viewer: Session;
  viewerId: string;
  /** No role: cannot be named an owner. */
  nobody: Session;
  nobodyId: string;
  tag: string;
}
let built: Promise<World> | undefined;
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  _database: DatabaseManager,
) {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    const tag = randomUUID().replaceAll('-', '').slice(0, 6);
    const grant = (actions: [string, string | null][]) => [
      {
        resource: { type: 'composite', id: 'doc.customer' },
        actions: actions.map(([action, scope]) => ({
          action,
          policy: {
            type: 'composite',
            scopes: scope ? { records: scope } : {},
          },
        })),
      },
    ];
    for (const [role, actions] of [
      [
        'ownerLead',
        [
          ['view', 'erp.all'],
          ['changeOwner', 'erp.all'],
        ],
      ],
      [
        'ownerOwn',
        [
          ['view', 'erp.all'],
          ['create', null],
          ['update', 'erp.all'],
          ['changeOwner', 'erp.personal'],
        ],
      ],
      ['ownerViewer', [['view', 'erp.all']]],
    ] as [string, [string, string | null][]][])
      await authz.permissionSets.create({
        key: role,
        grants: grant(actions) as never,
      });
    const person = async (name: string, role?: string) => {
      const username = `${name}${tag}`;
      const response = await admin.fetch(
        '/users',
        send({
          name: `${name} ${tag}`,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(response.status).toBe(201);
      const { data } = (await response.json()) as { data: { id: string } };
      if (role)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return {
        id: data.id,
        session: await signIn(testApp, { username, password: PASSWORD }),
      };
    };
    const lead = await person('lead', 'ownerLead');
    const own = await person('own', 'ownerOwn');
    const viewer = await person('viewer', 'ownerViewer');
    const nobody = await person('nobody');
    return {
      admin,
      lead: lead.session,
      leadId: lead.id,
      own: own.session,
      ownId: own.id,
      viewer: viewer.session,
      viewerId: viewer.id,
      nobody: nobody.session,
      nobodyId: nobody.id,
      tag,
    };
  })();
  return built;
}

interface Reply<T = Record<string, unknown>> {
  status: number;
  body: {
    data?: T;
    meta?: { hiddenMatches?: boolean };
    error?: { reason: string };
  };
}
async function call<T = Record<string, unknown>>(
  session: Session,
  path: string,
  init?: ReturnType<typeof send>,
): Promise<Reply<T>> {
  const response = await session.fetch(path, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply<T>['body']) : {},
  };
}
interface Changes {
  changed: number;
  unchanged: number;
  rejected: { id: string; reason: string }[];
}
const hand = (
  session: Session,
  ids: string[],
  ownerId: string,
  idempotency?: string,
) =>
  call<Changes>(
    session,
    '/documents/customer/owner',
    send({ ids, ownerId }, 'PUT', idempotency),
  );
async function customer(
  session: Session,
  values: Record<string, unknown> = {},
): Promise<string> {
  const reply = await call<{ id: string }>(
    session,
    '/documents/customer/records',
    send({
      values: {
        name: `Khách ${randomUUID().slice(0, 6)}`,
        customerType: 'company',
        ...values,
      },
    }),
  );
  expect(reply.status).toBe(201);
  return reply.body.data!.id;
}
async function ownerOf(
  session: Session,
  id: string,
): Promise<string | undefined> {
  const reply = await call<{ ownerId?: string }>(
    session,
    `/documents/customer/records/${id}`,
  );
  return reply.body.data?.ownerId;
}
const trail = (connection: DatabaseConnection, objectId: string) =>
  connection.query
    .selectFrom('auditEvents')
    .select(['action', 'objectLabel', 'changes', 'actorId'])
    .where('objectId', '=', objectId)
    .where('action', '=', 'record.changeOwner')
    .execute<{
      action: string;
      objectLabel: string | null;
      changes: unknown;
      actorId: string | null;
    }>();

test('the bulk owner change needs a session and the action on the type', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const id = await customer(w.admin);
  const unsigned = await testApp.request('/documents/customer/owner', {
    ...send({ ids: [id], ownerId: w.viewerId }, 'PUT'),
  });
  expect(unsigned.status).toBe(401);
  // The viewer sees customers but holds no changeOwner on them.
  const denied = await hand(w.viewer, [id], w.leadId);
  expect(denied.status).toBe(403);
  expect(denied.body.error?.reason).toBe('ACTION_DENIED');
  // No role at all cannot even read the type.
  expect((await hand(w.nobody, [id], w.leadId)).status).toBe(403);
  // The list of ids is bounded.
  const many = await hand(
    w.lead,
    Array.from({ length: 501 }, (_, index) => `x${index}`),
    w.viewerId,
  );
  expect(many.status).toBe(400);
  expect((await hand(w.lead, [], w.viewerId)).status).toBe(400);
  expect(await ownerOf(w.admin, id)).not.toBe(w.leadId);
});

test('hands several customers to one person and writes each record its own trail row', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const w = await world(app, testApp, database);
  const ids = [
    await customer(w.admin),
    await customer(w.admin),
    await customer(w.admin),
  ];
  const before = await ownerOf(w.admin, ids[0]!);
  const key1 = key();
  const done = await hand(w.lead, ids, w.viewerId, key1);
  expect(done).toMatchObject({
    status: 200,
    body: { data: { changed: 3, unchanged: 0, rejected: [] } },
  });
  for (const id of ids) expect(await ownerOf(w.admin, id)).toBe(w.viewerId);
  await expect
    .poll(async () => (await trail(connection, ids[1]!)).length, {
      timeout: 15_000,
    })
    .toBe(1);
  const [row] = await trail(connection, ids[1]!);
  expect(row?.actorId).toBe(w.leadId);
  // A customer is named by its name (Selling Settings: Customer Name), so its label is that name.
  expect(row?.objectLabel).toMatch(/^Khách /u);
  const changes =
    typeof row?.changes === 'string' ? JSON.parse(row.changes) : row?.changes;
  expect(changes).toMatchObject({
    fields: { ownerId: { from: before, to: w.viewerId } },
  });
  // The record's Nhật ký names both people of the change, not only the one it now has.
  const activity = await call<{
    items: { action: string; people?: Record<string, string> }[];
  }>(w.admin, `/documents/customer/records/${ids[1]}/activity`);
  expect(activity.status).toBe(200);
  const moved = activity.body.data!.items.find(
    (item) => item.action === 'record.changeOwner',
  );
  expect(Object.keys(moved?.people ?? {})).toEqual(
    expect.arrayContaining([w.viewerId, before!]),
  );
  // The same key again answers the first result and changes nothing a second time.
  const again = await hand(w.lead, ids, w.viewerId, key1);
  expect(again).toMatchObject({
    status: 200,
    body: { data: { changed: 3, rejected: [] } },
  });
  expect((await trail(connection, ids[1]!)).length).toBe(1);
  // A new call finds them already theirs.
  const second = await hand(w.lead, ids, w.viewerId);
  expect(second.body.data).toMatchObject({ changed: 0, unchanged: 3 });
});

test('refuses a record at a time: what the caller may not change, cannot see or does not exist', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const mine = await customer(w.own);
  const theirs = await customer(w.admin);
  const missing = randomUUID();
  const reply = await hand(w.own, [mine, theirs, missing], w.viewerId);
  expect(reply.status).toBe(200);
  expect(reply.body.data).toMatchObject({ changed: 1, unchanged: 0 });
  expect(
    [...reply.body.data!.rejected].sort((a, b) => a.id.localeCompare(b.id)),
  ).toEqual(
    [
      { id: theirs, reason: 'ACTION_DENIED' },
      { id: missing, reason: 'DOC_NOT_FOUND' },
    ].sort((a, b) => a.id.localeCompare(b.id)),
  );
  expect(await ownerOf(w.admin, mine)).toBe(w.viewerId);
  expect(await ownerOf(w.admin, theirs)).not.toBe(w.viewerId);
});

test('refuses everything when the new owner could not open the records, or is not a person', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const id = await customer(w.admin);
  const hidden = await hand(w.lead, [id], w.nobodyId);
  expect(hidden.status).toBe(400);
  expect(hidden.body.error?.reason).toBe('OWNER_CANNOT_VIEW');
  const stranger = await hand(w.admin, [id], randomUUID());
  expect(stranger.status).toBe(400);
  expect(await ownerOf(w.admin, id)).not.toBe(w.nobodyId);
});

test('the bulk picker offers people with a role that views the type and says when it left some out', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const path = `/documents/customer/ownerOptions?search=${encodeURIComponent(w.tag)}`;
  expect((await testApp.request(path)).status).toBe(401);
  expect((await call(w.viewer, path)).status).toBe(403);
  const found = await call<{ id: string; name: string }[]>(w.lead, path);
  expect(found.status).toBe(200);
  const ids = (found.body.data ?? []).map((person) => person.id);
  expect(ids).toEqual(expect.arrayContaining([w.leadId, w.ownId, w.viewerId]));
  expect(ids).not.toContain(w.nobodyId);
  expect(found.body.meta).toEqual({ hiddenMatches: true });
});

test('a list asked for comment counts gets them in one read, and only then', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const noisy = await customer(w.admin);
  const quiet = await customer(w.admin);
  for (const body of ['một', 'hai']) {
    const written = await call(
      w.admin,
      `/documents/customer/records/${noisy}/comments`,
      send({ body }),
    );
    expect(written.status).toBe(201);
  }
  const withCounts = await call<{
    items: { id: string }[];
    commentCounts?: Record<string, number>;
  }>(w.admin, '/documents/customer/records?limit=200&comments=true');
  expect(withCounts.status).toBe(200);
  expect(withCounts.body.data?.commentCounts?.[noisy]).toBe(2);
  // A record with none is absent, not zero.
  expect(withCounts.body.data?.commentCounts).not.toHaveProperty(quiet);
  const without = await call<{ commentCounts?: unknown }>(
    w.admin,
    '/documents/customer/records?limit=200',
  );
  expect(without.body.data?.commentCounts).toBeUndefined();
  expect(
    (await testApp.request('/documents/customer/records?comments=true')).status,
  ).toBe(401);
});

test('a customer is found by phone, address, contact, email or tax id', async ({
  app,
  testApp,
  database,
}) => {
  const w = await world(app, testApp, database);
  const mark = randomUUID().replaceAll('-', '').slice(0, 8);
  const id = await customer(w.admin, {
    name: 'Công ty Hoàng Long',
    phone: `0901${mark.slice(0, 4)}`,
    address: `12 Nguyễn Huệ, Quận ${mark}`,
    contactName: `Trần Thị ${mark}`,
    email: `mua${mark}@longhoang.test`,
    taxId: `03${mark}`,
  });
  const other = await customer(w.admin, { name: 'Công ty Khác' });
  const find = async (q: string) =>
    (
      await call<{ items: { id: string }[] }>(
        w.admin,
        `/documents/customer/records?q=${encodeURIComponent(q)}`,
      )
    ).body.data?.items.map((row) => row.id) ?? [];
  for (const q of [
    `0901${mark.slice(0, 4)}`,
    `Quận ${mark}`,
    `tran thi ${mark}`,
    `mua${mark}@longhoang`,
    `03${mark}`,
  ]) {
    const hits = await find(q);
    expect(hits.includes(id)).toBe(true);
    expect(hits.includes(other)).toBe(false);
  }
});
