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
import {
  FAKE_TYPES,
  registerFakeTypes,
  setStatus,
} from './documents-fixture.js';

/**
 * Advanced filters on `GET /api/documents/:type/records` (build-plan.md, phase 6g; table.md, "Lọc nâng cao"): `in` and
 * `notIn`, `@me`, units with their sub-units, line-table conditions, and the refusal of fields not declared filterable.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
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
const typeA = FAKE_TYPES[0]!;

interface World {
  ids: Record<string, string>;
  as: Record<string, Session>;
  /** Document ids by name. */
  docs: Record<string, string>;
}
let built: Promise<World> | undefined;

/**
 * Units p2 > p4 > p5 and p3. Lan sees every A and its group N1; Hùng sees every A but not N1; Bình sees only his own.
 * Documents a1…a5, one per unit, owned alternately by Lan and Hùng, with lines.
 */
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
  connection: DatabaseConnection,
) {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const ids: Record<string, string> = {};
    const usernames: Record<string, string> = {};
    for (const name of ['lan', 'hung', 'binh']) {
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
      usernames[name] = username;
    }
    for (const unit of [
      { id: 'p2', title: 'Phòng 2' },
      { id: 'p3', title: 'Phòng 3' },
      { id: 'p4', title: 'Phòng 4', parentId: 'p2' },
      { id: 'p5', title: 'Phòng 5', parentId: 'p4' },
    ])
      expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
    for (const [unit, userIds] of [
      ['p2', [ids.lan!, ids.hung!, ids.binh!]],
    ] as const)
      expect(
        (await admin.fetch(`/org/units/${unit}/members`, send({ userIds })))
          .status,
      ).toBe(200);
    const authz = app.container.resolve(authorizationToken);
    const grant = (actions: Record<string, string | null>) => ({
      resource: { type: 'composite', id: 'doc.A' },
      actions: Object.entries(actions).map(([action, scope]) => ({
        action,
        policy: { type: 'composite', scopes: scope ? { records: scope } : {} },
      })),
    });
    await authz.permissionSets.create({
      key: 'filterAll',
      grants: [
        grant({ view: 'erp.all', create: null, 'group.N1.edit': 'erp.all' }),
      ] as never,
    });
    await authz.permissionSets.create({
      key: 'filterNoGroup',
      grants: [grant({ view: 'erp.all', create: null })] as never,
    });
    await authz.permissionSets.create({
      key: 'filterPersonal',
      grants: [grant({ view: 'erp.personal', create: null })] as never,
    });
    for (const [set, user] of [
      ['filterAll', ids.lan!],
      ['filterNoGroup', ids.hung!],
      ['filterPersonal', ids.binh!],
    ] as const)
      await authz.permissionSets.assign({
        permissionSet: set,
        subject: { type: 'user', id: user },
      });
    const as: Record<string, Session> = {};
    for (const name of Object.keys(ids))
      as[name] = await signIn(testApp, {
        username: usernames[name]!,
        password: PASSWORD,
      });

    const docs: Record<string, string> = {};
    const plan = [
      { name: 'a1', by: 'lan', unit: 'p2', amount: 10, status: 'draft' },
      { name: 'a2', by: 'hung', unit: 'p4', amount: 20, status: 'review' },
      { name: 'a3', by: 'lan', unit: 'p5', amount: 30, status: 'approved' },
      { name: 'a4', by: 'hung', unit: 'p3', amount: 40, status: 'draft' },
      { name: 'a5', by: 'lan', unit: null, amount: 50, status: 'closed' },
    ];
    for (const item of plan) {
      // Lan creates them all (Hùng cannot write group N1); the owner is set below.
      const response = await as.lan!.fetch(
        '/documents/A/records',
        send({
          values: {
            title: `Đơn ${item.name}`,
            amount: item.amount,
            reviewerId: item.name === 'a1' ? ids.hung : ids.lan,
          },
        }),
      );
      const body = (await response.json()) as { data: { id: string } };
      expect(response.status).toBe(201);
      docs[item.name] = body.data.id;
      // Stand-ins for what later phases write: the unit and the status.
      await connection.query
        .updateTable(typeA.collection)
        .set({ unitId: item.unit, ownerId: ids[item.by]! })
        .where('id', '=', body.data.id)
        .execute();
      if (item.status !== 'draft')
        await setStatus(connection, typeA, body.data.id, item.status);
    }
    // Lines: a1 has product X × 5, a2 has product Y × 1 and X × 2, a3 has none.
    const lines = [
      ['a1', 'X', 5, 'ghi chú'],
      ['a2', 'Y', 1, null],
      ['a2', 'X', 2, null],
      ['a4', 'Z', 9, null],
    ] as const;
    await connection.query
      .insertInto('testDocALines')
      .values(
        lines.map(([doc, product, qty, remark]) => ({
          id: randomUUID(),
          documentId: docs[doc]!,
          product,
          qty,
          remark,
        })),
      )
      .execute();
    return { ids, as, docs };
  })();
  return built;
}

async function list(
  session: Session,
  filter: unknown,
  extra = '',
): Promise<{ status: number; names: string[]; reason?: string }> {
  const response = await session.fetch(
    `/documents/A/records?limit=50&sort=title&filter=${encodeURIComponent(JSON.stringify(filter))}${extra}`,
  );
  const body = (await response.json()) as {
    data?: { items: { title: string }[] };
    error?: { reason: string };
  };
  return {
    status: response.status,
    names: (body.data?.items ?? []).map((item) =>
      item.title.replace('Đơn ', ''),
    ),
    reason: body.error?.reason,
  };
}

test('in and notIn on status, people and units', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database, connection);
  expect(
    (
      await list(as.lan!, [
        { field: 'status', op: 'in', value: ['draft', 'review'] },
      ])
    ).names,
  ).toEqual(['a1', 'a2', 'a4']);
  expect(
    (
      await list(as.lan!, [
        { field: 'status', op: 'notIn', value: ['draft', 'review'] },
      ])
    ).names,
  ).toEqual(['a3', 'a5']);
  expect(
    (await list(as.lan!, [{ field: 'ownerId', op: 'in', value: [ids.hung] }]))
      .names,
  ).toEqual(['a2', 'a4']);
  // "Not one of these units" keeps the document without a unit.
  expect(
    (
      await list(as.lan!, [
        { field: 'unitId', op: 'notIn', value: ['p2', 'p4'] },
      ])
    ).names,
  ).toEqual(['a3', 'a4', 'a5']);
  // A list on a number, or a list for "equals", is refused.
  expect(
    (await list(as.lan!, [{ field: 'amount', op: 'in', value: ['10'] }]))
      .reason,
  ).toBe('INVALID_VALUE');
  expect(
    (await list(as.lan!, [{ field: 'status', op: 'eq', value: ['draft'] }]))
      .reason,
  ).toBe('INVALID_VALUE');
  // At most 100 values.
  const many = Array.from({ length: 101 }, (_, index) => `v${index}`);
  expect(
    (await list(as.lan!, [{ field: 'status', op: 'in', value: many }])).status,
  ).toBe(400);
});

test('@me is the caller, so two people get two answers', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  const mine = [{ field: 'ownerId', op: 'eq', value: '@me' }];
  expect((await list(as.lan!, mine)).names).toEqual(['a1', 'a3', 'a5']);
  expect((await list(as.hung!, mine)).names).toEqual(['a2', 'a4']);
  // A business person field too, inside a list.
  const reviewing = [{ field: 'reviewerId', op: 'in', value: ['@me'] }];
  expect((await list(as.hung!, reviewing)).names).toEqual(['a1']);
  // On a field that holds no person, `@me` is just text.
  expect(
    (await list(as.lan!, [{ field: 'title', op: 'eq', value: '@me' }])).names,
  ).toEqual([]);
});

test('a unit with its sub-units, and without', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  expect(
    (
      await list(as.lan!, [
        { field: 'unitId', op: 'eq', value: 'p2', descendants: true },
      ])
    ).names,
  ).toEqual(['a1', 'a2', 'a3']);
  expect(
    (await list(as.lan!, [{ field: 'unitId', op: 'eq', value: 'p2' }])).names,
  ).toEqual(['a1']);
  expect(
    (
      await list(as.lan!, [
        { field: 'unitId', op: 'ne', value: 'p4', descendants: true },
      ])
    ).names,
  ).toEqual(['a1', 'a4', 'a5']);
  expect(
    (
      await list(as.lan!, [
        { field: 'unitId', op: 'in', value: ['p4', 'p3'], descendants: true },
      ])
    ).names,
  ).toEqual(['a2', 'a3', 'a4']);
});

test('a line condition matches documents with at least one such line', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  expect(
    (await list(as.lan!, [{ field: 'items.product', op: 'eq', value: 'X' }]))
      .names,
  ).toEqual(['a1', 'a2']);
  expect(
    (await list(as.lan!, [{ field: 'items.qty', op: 'gte', value: 3 }])).names,
  ).toEqual(['a1', 'a4']);
  // Both conditions on lines, joined with AND, each on any line of the document.
  expect(
    (
      await list(as.lan!, [
        { field: 'items.product', op: 'eq', value: 'X' },
        { field: 'status', op: 'eq', value: 'review' },
      ])
    ).names,
  ).toEqual(['a2']);
  expect(
    (await list(as.lan!, [{ field: 'items.product', op: 'eq', value: 'Q' }]))
      .names,
  ).toEqual([]);
  // A line field not declared filterable, and an unknown line.
  expect(
    (await list(as.lan!, [{ field: 'items.remark', op: 'eq', value: 'x' }]))
      .reason,
  ).toBe('FIELD_NOT_FILTERABLE');
  expect(
    (await list(as.lan!, [{ field: 'parts.product', op: 'eq', value: 'X' }]))
      .reason,
  ).toBe('FIELD_NOT_ALLOWED');
  // A line condition narrows the scope, never widens it: Bình sees only his own (none).
  expect(
    (await list(as.binh!, [{ field: 'items.product', op: 'eq', value: 'X' }]))
      .names,
  ).toEqual([]);
  // The count follows the filter.
  const response = await as.lan!.fetch(
    `/documents/A/records?filter=${encodeURIComponent(JSON.stringify([{ field: 'items.product', op: 'eq', value: 'X' }]))}`,
  );
  const body = (await response.json()) as { data: { total: number } };
  expect(body.data.total).toBe(2);
});

test('fields not declared filterable are refused; hidden groups stay hidden', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as } = await world(app, testApp, database, connection);
  // `price` and `note` are readable but not filterable.
  for (const field of ['price', 'note', 'referenceNo'])
    expect((await list(as.lan!, [{ field, op: 'notEmpty' }])).reason).toBe(
      'FIELD_NOT_FILTERABLE',
    );
  // `amount` is filterable, in group N1: Lan sees N1, Hùng does not.
  const amount = [{ field: 'amount', op: 'gt', value: 25 }];
  expect((await list(as.lan!, amount)).names).toEqual(['a3', 'a4', 'a5']);
  expect((await list(as.hung!, amount)).reason).toBe('FIELD_NOT_ALLOWED');
  // Internal columns stay refused.
  expect(
    (await list(as.lan!, [{ field: 'scopeUsers', op: 'contains', value: '|' }]))
      .reason,
  ).toBe('FIELD_NOT_ALLOWED');
  // Sorting is not limited to filterable fields.
  const sorted = await as.lan!.fetch('/documents/A/records?sort=-price');
  expect(sorted.status).toBe(200);
});

test('a line filter costs the same number of queries for 10 and for 1 000 documents', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids } = await world(app, testApp, database, connection);
  const knex = await connection.client<{
    on(event: 'query', listener: () => void): void;
    off(event: 'query', listener: () => void): void;
  }>();
  const insert = async (count: number) => {
    const now = new Date();
    const docs = Array.from({ length: count }, (_, index) => ({
      id: randomUUID(),
      title: `bulk ${index}`,
      status: 'draft',
      unitId: 'p2',
      ownerId: ids.lan!,
      createdById: ids.lan!,
      scopeUsers: `|${ids.lan!}|`,
      scopeUnits: '|p2|',
      createdAt: now,
      updatedAt: now,
    }));
    for (let at = 0; at < docs.length; at += 200) {
      const slice = docs.slice(at, at + 200);
      await connection.query
        .insertInto(typeA.collection)
        .values(slice)
        .execute();
      await connection.query
        .insertInto('testDocALines')
        .values(
          slice.map((doc) => ({
            id: randomUUID(),
            documentId: doc.id,
            product: 'BULK',
            qty: 1,
          })),
        )
        .execute();
    }
  };
  const filter = encodeURIComponent(
    JSON.stringify([
      { field: 'items.product', op: 'eq', value: 'BULK' },
      { field: 'status', op: 'in', value: ['draft', 'review'] },
    ]),
  );
  const measureOnce = async () => {
    let count = 0;
    const listener = () => {
      count += 1;
    };
    knex.on('query', listener);
    const response = await as.lan!.fetch(
      `/documents/A/records?limit=20&filter=${filter}`,
    );
    knex.off('query', listener);
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { total: number; totalCapped: boolean };
    };
    return { count, total: body.data.total, capped: body.data.totalCapped };
  };
  // The fewest of three: a plugin cache expiring under a loaded machine adds queries to one run, not to all three.
  const measure = async () => {
    const runs = [
      await measureOnce(),
      await measureOnce(),
      await measureOnce(),
    ];
    return runs.reduce((best, run) => (run.count < best.count ? run : best));
  };
  await insert(10);
  // Warm the caches (permissions, organisation) so both measures count the list alone.
  await measure();
  const small = await measure();
  expect(small.total).toBe(10);
  await insert(990);
  const large = await measure();
  expect(large).toEqual({ count: small.count, total: 1000, capped: false });
});
