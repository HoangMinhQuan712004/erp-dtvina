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
import type { DatabaseManager } from '@nocobase/db';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  defineDocumentType,
  type DocumentTypeDefinition,
} from '../../server/documents/registry.js';

/**
 * The tree catalogs (accounting-plan.md, B1; ERPNext `frappe/utils/nestedset.py`): the item groups, customer groups and
 * territories keep one root, a parent that is a group, no loop, no deleting a record with children, and `lft`/`rgt` that
 * are exact after every add, edit, move and delete; plus the pickers, the branch filter and the two read routes.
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

interface World {
  admin: Session;
  /** Views the three tree catalogs and nothing else. */
  viewer: Session;
  /** No role at all. */
  nobody: Session;
}
let built: Promise<World> | undefined;
function world(app: Application, testApp: Parameters<typeof signIn>[0]) {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'treeViewer',
      grants: ['itemGroup', 'customerGroup', 'territory'].map((key) => ({
        resource: { type: 'composite', id: `doc.${key}` },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          },
        ],
      })) as never,
    });
    const person = async (name: string, role?: string) => {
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
      const { data } = (await response.json()) as { data: { id: string } };
      if (role)
        await authz.permissionSets.assign({
          permissionSet: role,
          subject: { type: 'user', id: data.id },
        });
      return signIn(testApp, { username, password: PASSWORD });
    };
    return {
      admin,
      viewer: await person('viewer', 'treeViewer'),
      nobody: await person('nobody'),
    };
  })();
  return built;
}

interface Reply {
  status: number;
  body: {
    data?: Record<string, unknown> & { id: string };
    error?: {
      reason: string;
      fieldViolations?: { field: string }[];
    };
  };
}
async function call(
  session: Session,
  path: string,
  init?: ReturnType<typeof send>,
): Promise<Reply> {
  const response = await session.fetch(path, init);
  const text = await response.text();
  return {
    status: response.status,
    body: text ? (JSON.parse(text) as Reply['body']) : {},
  };
}
const post = (
  session: Session,
  type: string,
  values: Record<string, unknown>,
) =>
  call(
    session,
    `/documents/${type}/records`,
    // Stock Settings name items by Item Code (the ERPNext default): the code is typed and required.
    send({
      values,
      ...(type === 'item' ? { code: `T-${randomUUID().slice(0, 12)}` } : {}),
    }),
  );
async function create(
  session: Session,
  type: string,
  values: Record<string, unknown>,
): Promise<string> {
  const reply = await post(session, type, values);
  expect(reply).toMatchObject({ status: 201 });
  return reply.body.data!.id;
}
const patch = (
  session: Session,
  type: string,
  id: string,
  values: Record<string, unknown>,
) =>
  call(session, `/documents/${type}/records/${id}`, send({ values }, 'PATCH'));
const remove = (session: Session, type: string, id: string) =>
  call(session, `/documents/${type}/records/${id}`, send(undefined, 'DELETE'));
const read = (session: Session, type: string, id: string) =>
  call(session, `/documents/${type}/records/${id}`);
const refused = (
  reply: Reply,
  status: number,
  reason: string,
  field?: string,
) => {
  expect(reply.status).toBe(status);
  expect(reply.body.error?.reason).toBe(reason);
  if (field) expect(reply.body.error?.fieldViolations?.[0]?.field).toBe(field);
};

/** The tree of a catalog as the table holds it. */
interface Row {
  id: string;
  name: string;
  lft: number;
  rgt: number;
  parent: string | null;
  oldParent: string | null;
  isGroup: boolean;
}
async function rows(
  connection: DatabaseManager['connection'] extends () => infer C ? C : never,
  collection: string,
  parentField: string,
): Promise<Row[]> {
  const found = await connection.query
    .selectFrom(collection)
    .select(['id', 'name', 'lft', 'rgt', parentField, 'oldParent', 'isGroup'])
    .orderBy('lft')
    .execute<Record<string, unknown>>();
  return found.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    lft: Number(row.lft),
    rgt: Number(row.rgt),
    parent: (row[parentField] as string | null) ?? null,
    oldParent: (row.oldParent as string | null) ?? null,
    isGroup: row.isGroup === true || row.isGroup === 1,
  }));
}

/**
 * The nested set is exact: `lft` and `rgt` together are 1 to 2N once each, a record's range is as wide as its subtree,
 * and sits inside its parent's, siblings do not overlap, there is one root, and `oldParent` is the parent.
 */
function expectExact(tree: readonly Row[]): void {
  const numbers = tree
    .flatMap((row) => [row.lft, row.rgt])
    .sort((a, b) => a - b);
  expect(numbers).toEqual(
    Array.from({ length: tree.length * 2 }, (_, i) => i + 1),
  );
  const byId = new Map(tree.map((row) => [row.id, row]));
  expect(tree.filter((row) => row.parent === null)).toHaveLength(1);
  const size = new Map<string, number>();
  for (const row of tree) {
    let at = row.parent ? byId.get(row.parent) : undefined;
    size.set(row.id, size.get(row.id) ?? 0);
    while (at) {
      size.set(at.id, (size.get(at.id) ?? 0) + 1);
      at = at.parent ? byId.get(at.parent) : undefined;
    }
  }
  for (const row of tree) {
    expect({ name: row.name, ok: row.rgt > row.lft }).toEqual({
      name: row.name,
      ok: true,
    });
    expect({ name: row.name, width: row.rgt - row.lft + 1 }).toEqual({
      name: row.name,
      width: 2 * ((size.get(row.id) ?? 0) + 1),
    });
    expect({ name: row.name, old: row.oldParent }).toEqual({
      name: row.name,
      old: row.parent,
    });
    if (row.parent) {
      const parent = byId.get(row.parent)!;
      expect({
        name: row.name,
        inside: parent.lft < row.lft && parent.rgt > row.rgt,
      }).toEqual({
        name: row.name,
        inside: true,
      });
    }
  }
}

const TREES = [
  ['itemGroup', 'itemGroups', 'parentItemGroup'],
  ['customerGroup', 'customerGroups', 'parentCustomerGroup'],
  ['territory', 'territories', 'parentTerritory'],
] as const;

test('a tree declaration is refused when its fields do not hold together', () => {
  const base = (
    patch: Partial<DocumentTypeDefinition>,
  ): DocumentTypeDefinition => ({
    key: 'node',
    collection: 'nodes',
    kind: 'catalog',
    title: 't',
    subsystem: 'test',
    fields: {
      name: { type: 'string', title: 't', required: true },
      parent: { type: 'catalog', catalog: 'node', title: 't' },
      group: { type: 'boolean', title: 't', default: false },
    },
    tree: { parentField: 'parent', groupField: 'group' },
    ...patch,
  });
  expect(() => defineDocumentType(base({}))).not.toThrow();
  // Only a catalog, with a parent naming itself and a boolean group flag.
  expect(() => defineDocumentType(base({ kind: 'document' }))).toThrow(
    /only a catalog/u,
  );
  expect(() =>
    defineDocumentType(
      base({ tree: { parentField: 'name', groupField: 'group' } }),
    ),
  ).toThrow(/only the parent field of a tree|parentField/u);
  expect(() =>
    defineDocumentType(
      base({ tree: { parentField: 'parent', groupField: 'name' } }),
    ),
  ).toThrow(/groupField/u);
  // A field naming its own catalog is the parent of a tree, nothing else.
  expect(() => defineDocumentType(base({ tree: undefined }))).toThrow(
    /only the parent field of a tree/u,
  );
  // lft, rgt and oldParent are the table's.
  expect(() =>
    defineDocumentType(
      base({
        fields: {
          name: { type: 'string', title: 't', required: true },
          parent: { type: 'catalog', catalog: 'node', title: 't' },
          group: { type: 'boolean', title: 't' },
          lft: { type: 'integer', title: 't' },
        },
      }),
    ),
  ).toThrow(/framework column/u);
});

test('each catalog is a tree with one root, made by the migration', async ({
  app,
  testApp,
  connection,
}) => {
  const { admin } = await world(app, testApp);
  for (const [type, collection, parent] of TREES) {
    const tree = await rows(connection, collection, parent);
    expectExact(tree);
    expect(tree[0]).toMatchObject({ parent: null, isGroup: true });
    // The lists carry the two fields and never the nested set.
    const listed = await call(admin, `/documents/${type}/records`);
    const item = (
      listed.body as unknown as { data: { items: Record<string, unknown>[] } }
    ).data.items[0];
    expect(item).toHaveProperty('isGroup');
    expect(item).toHaveProperty(parent);
    for (const hidden of ['lft', 'rgt', 'oldParent'])
      expect(item).not.toHaveProperty(hidden);
    const filter = await call(
      admin,
      `/documents/${type}/records?filter=${encodeURIComponent(JSON.stringify([{ field: 'lft', op: 'eq', value: 1 }]))}`,
    );
    refused(filter, 400, 'FIELD_NOT_ALLOWED');
  }
});

for (const [type, collection, parentField] of TREES) {
  test(`${type}: a record takes the root as parent, a parent is a group, nothing loops`, async ({
    app,
    testApp,
    connection,
  }) => {
    const { admin } = await world(app, testApp);
    const mark = randomUUID().slice(0, 6);
    const root = (await rows(connection, collection, parentField))[0];

    // Rule 2: no parent, the root. The answer says so and carries neither lft nor rgt.
    const reply = await post(admin, type, { name: `A ${mark}`, isGroup: true });
    expect(reply.status).toBe(201);
    expect(reply.body.data).toMatchObject({
      [parentField]: root.id,
      isGroup: true,
    });
    expect(reply.body.data).not.toHaveProperty('lft');
    const a = reply.body.data!.id;
    const b = await create(admin, type, {
      name: `B ${mark}`,
      [parentField]: a,
      isGroup: true,
    });
    const c = await create(admin, type, {
      name: `C ${mark}`,
      [parentField]: b,
    });
    expectExact(await rows(connection, collection, parentField));

    // Rule 3: the parent is a group; a leaf cannot have children.
    refused(
      await post(admin, type, { name: `D ${mark}`, [parentField]: c }),
      400,
      'TREE_PARENT_NOT_GROUP',
      parentField,
    );
    refused(
      await patch(admin, type, a, { [parentField]: c }),
      400,
      'TREE_LOOP',
      parentField,
    );
    refused(
      await patch(admin, type, a, { [parentField]: a }),
      400,
      'TREE_LOOP',
      parentField,
    );
    refused(
      await patch(admin, type, b, { [parentField]: c }),
      400,
      'TREE_LOOP',
      parentField,
    );
    refused(
      await post(admin, type, { name: `E ${mark}`, [parentField]: 'nope' }),
      400,
      'REF_NOT_FOUND',
      parentField,
    );
    // A leaf moved below a leaf is refused the same way.
    const d = await create(admin, type, { name: `D ${mark}` });
    refused(
      await patch(admin, type, d, { [parentField]: c }),
      400,
      'TREE_PARENT_NOT_GROUP',
      parentField,
    );

    // Rule 5: a group with children stays a group; without them it may become a leaf.
    refused(
      await patch(admin, type, b, { isGroup: false }),
      400,
      'TREE_GROUP_HAS_CHILDREN',
      'isGroup',
    );
    expect((await patch(admin, type, d, { isGroup: true })).status).toBe(200);
    expect((await patch(admin, type, d, { isGroup: false })).status).toBe(200);
    // Rule 2 on edit: clearing the parent puts the record below the root again.
    expect((await patch(admin, type, c, { [parentField]: null })).status).toBe(
      200,
    );
    expect((await read(admin, type, c)).body.data).toMatchObject({
      [parentField]: root.id,
    });
    // The root has none, and the tree still has exactly one.
    expect(
      (await patch(admin, type, root.id, { name: `Gốc ${mark}` })).status,
    ).toBe(200);
    expect(
      (await read(admin, type, root.id)).body.data?.[parentField] ?? null,
    ).toBeNull();
    refused(
      await patch(admin, type, root.id, { [parentField]: c }),
      400,
      'TREE_LOOP',
      parentField,
    );
    expectExact(await rows(connection, collection, parentField));
    await patch(admin, type, root.id, { name: root.name });
  });
}

test('moving a record takes its subtree along and keeps lft and rgt exact', async ({
  app,
  testApp,
  connection,
}) => {
  const { admin } = await world(app, testApp);
  const [type, collection, parentField] = TREES[0];
  const mark = randomUUID().slice(0, 6);
  // g1 and g2 groups; g1 holds s (a group) with leaves x, y; g2 holds leaf z.
  const g1 = await create(admin, type, { name: `g1 ${mark}`, isGroup: true });
  const g2 = await create(admin, type, { name: `g2 ${mark}`, isGroup: true });
  const s = await create(admin, type, {
    name: `s ${mark}`,
    isGroup: true,
    [parentField]: g1,
  });
  const x = await create(admin, type, { name: `x ${mark}`, [parentField]: s });
  const y = await create(admin, type, { name: `y ${mark}`, [parentField]: s });
  const z = await create(admin, type, { name: `z ${mark}`, [parentField]: g2 });
  expectExact(await rows(connection, collection, parentField));

  // update_move_node: s with x and y goes below g2, after z.
  expect((await patch(admin, type, s, { [parentField]: g2 })).status).toBe(200);
  const tree = await rows(connection, collection, parentField);
  expectExact(tree);
  const at = (id: string) => tree.find((row) => row.id === id)!;
  expect(at(s).parent).toBe(g2);
  expect(at(x).parent).toBe(s);
  expect(at(y).parent).toBe(s);
  for (const id of [s, x, y, z]) {
    expect(at(id).lft).toBeGreaterThan(at(g2).lft);
    expect(at(id).rgt).toBeLessThan(at(g2).rgt);
  }
  expect(at(s).rgt - at(s).lft).toBe(5);
  expect(at(g1).rgt - at(g1).lft).toBe(1);
  // g1 is a leaf now and may stop being a group; the subtree comes back to it too.
  expect((await patch(admin, type, g1, { isGroup: false })).status).toBe(200);
  expect((await patch(admin, type, g1, { isGroup: true })).status).toBe(200);
  expect((await patch(admin, type, s, { [parentField]: g1 })).status).toBe(200);
  expectExact(await rows(connection, collection, parentField));

  // Many moves in a row, every one checked: pick a group and a record that is not above it, at random.
  let seed = 7;
  const next = (limit: number) => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed % limit;
  };
  const made: string[] = [g1, g2, s, x, y, z];
  for (let step = 0; step < 24; step += 1) {
    if (step % 4 === 0)
      made.push(
        await create(admin, type, {
          name: `n${step} ${mark}`,
          isGroup: step % 8 === 0,
          [parentField]: [g1, g2, s][next(3)],
        }),
      );
    const current = await rows(connection, collection, parentField);
    const groups = current.filter((row) => row.isGroup);
    const mover = made[next(made.length)];
    const target = groups[next(groups.length)];
    const reply = await patch(admin, type, mover, { [parentField]: target.id });
    const node = current.find((row) => row.id === mover)!;
    const loops = target.lft >= node.lft && target.rgt <= node.rgt;
    if (loops) refused(reply, 400, 'TREE_LOOP', parentField);
    else expect(reply.status).toBe(200);
    expectExact(await rows(connection, collection, parentField));
  }
});

test('a record with children is not deleted, a leaf is, and no gap is left', async ({
  app,
  testApp,
  connection,
}) => {
  const { admin } = await world(app, testApp);
  const [type, collection, parentField] = TREES[2];
  const mark = randomUUID().slice(0, 6);
  const north = await create(admin, type, {
    name: `Bắc ${mark}`,
    isGroup: true,
  });
  const hanoi = await create(admin, type, {
    name: `Hà Nội ${mark}`,
    [parentField]: north,
  });
  const haiphong = await create(admin, type, {
    name: `Hải Phòng ${mark}`,
    [parentField]: north,
  });
  const south = await create(admin, type, { name: `Nam ${mark}` });

  // Rule 4: validate_if_child_exists, its own refusal, not "in use".
  const blocked = await remove(admin, type, north);
  refused(blocked, 409, 'TREE_HAS_CHILDREN');
  expect((await read(admin, type, north)).status).toBe(200);

  expect((await remove(admin, type, hanoi)).status).toBe(204);
  expectExact(await rows(connection, collection, parentField));
  expect((await remove(admin, type, south)).status).toBe(204);
  expectExact(await rows(connection, collection, parentField));
  expect((await remove(admin, type, haiphong)).status).toBe(204);
  expect((await remove(admin, type, north)).status).toBe(204);
  expectExact(await rows(connection, collection, parentField));
});

test('a record named by another record is still not deleted, and the root keeps the tree whole', async ({
  app,
  testApp,
  connection,
}) => {
  const { admin } = await world(app, testApp);
  const mark = randomUUID().slice(0, 6);
  const group = await create(admin, 'itemGroup', { name: `Nhóm ${mark}` });
  const uom = await create(admin, 'uom', { name: `Cái ${mark}` });
  await create(admin, 'item', { name: `Ghim ${mark}`, itemGroup: group, uom });
  // The existing rule of the framework: used, so kept (409 RECORD_IN_USE), whatever the tree says.
  refused(await remove(admin, 'itemGroup', group), 409, 'RECORD_IN_USE');
  // Two processes saving under one parent at once leave an exact tree (the tree's lock, then each insert).
  const parent = await create(admin, 'itemGroup', {
    name: `Cha ${mark}`,
    isGroup: true,
  });
  const replies = await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      post(admin, 'itemGroup', {
        name: `Con ${index} ${mark}`,
        parentItemGroup: parent,
      }),
    ),
  );
  expect(replies.map((reply) => reply.status)).toEqual(Array(8).fill(201));
  expectExact(await rows(connection, 'itemGroups', 'parentItemGroup'));
});

test('a customer group that has customers cannot become a group', async ({
  app,
  testApp,
  connection,
}) => {
  const { admin } = await world(app, testApp);
  const mark = randomUUID().slice(0, 6);
  const used = await create(admin, 'customerGroup', { name: `Có KH ${mark}` });
  const free = await create(admin, 'customerGroup', { name: `Trống ${mark}` });
  await create(admin, 'customer', { name: `KH ${mark}`, customerGroup: used });
  // customer_group.py 44 to 50: not while a customer names it; an unused one may.
  refused(
    await patch(admin, 'customerGroup', used, { isGroup: true }),
    400,
    'TREE_GROUP_IN_USE',
    'isGroup',
  );
  expect(
    (await patch(admin, 'customerGroup', free, { isGroup: true })).status,
  ).toBe(200);
  // A new group, and the item and territory trees, have no such rule.
  expect(
    (await post(admin, 'customerGroup', { name: `Mới ${mark}`, isGroup: true }))
      .status,
  ).toBe(201);
  const group = await create(admin, 'itemGroup', { name: `NH ${mark}` });
  const uom = await create(admin, 'uom', { name: `U ${mark}` });
  await create(admin, 'item', { name: `MH ${mark}`, itemGroup: group, uom });
  expect(
    (await patch(admin, 'itemGroup', group, { isGroup: true })).status,
  ).toBe(200);
  expectExact(await rows(connection, 'customerGroups', 'parentCustomerGroup'));
});

test('the pickers list what ERPNext lists: groups for a parent, leaves for a customer', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const mark = randomUUID().slice(0, 6);
  const top = await create(admin, 'customerGroup', {
    name: `Top ${mark}`,
    isGroup: true,
  });
  const mid = await create(admin, 'customerGroup', {
    name: `Mid ${mark}`,
    isGroup: true,
    parentCustomerGroup: top,
  });
  const leaf = await create(admin, 'customerGroup', {
    name: `Leaf ${mark}`,
    parentCustomerGroup: mid,
  });
  const other = await create(admin, 'customerGroup', {
    name: `Other ${mark}`,
    isGroup: true,
  });
  const options = async (type: string, field: string, query: string) => {
    const reply = await call(
      admin,
      `/documents/${type}/options/${field}?search=${encodeURIComponent(mark)}&${query}`,
    );
    expect(reply.status).toBe(200);
    return (reply.body as unknown as { data: { id: string }[] }).data
      .map((item) => item.id)
      .sort();
  };
  // The parent of a record: groups, without the record and what lies below it (customer_group.js).
  expect(await options('customerGroup', 'parentCustomerGroup', '')).toEqual(
    [mid, other, top].sort(),
  );
  expect(
    await options('customerGroup', 'parentCustomerGroup', `exclude=${top}`),
  ).toEqual([other]);
  expect(
    await options('customerGroup', 'parentCustomerGroup', `exclude=${mid}`),
  ).toEqual([other, top].sort());
  expect(
    await options('customerGroup', 'parentCustomerGroup', `exclude=${leaf}`),
  ).toEqual([mid, other, top].sort());
  // The group of a customer: leaves only (customer.js 240 to 254); a list filter picks any node.
  expect(await options('customer', 'customerGroup', '')).toEqual([leaf]);
  expect(await options('customer', 'customerGroup', 'purpose=filter')).toEqual(
    [leaf, mid, other, top].sort(),
  );
  // What a customer already holds is still shown by id, group or not.
  const held = await call(
    admin,
    `/documents/customer/options/customerGroup?ids=${top}`,
  );
  expect(
    (held.body as unknown as { data: { id: string }[] }).data.map(
      (item) => item.id,
    ),
  ).toEqual([top]);
  // The picker is filtered and so is the save: a customer's group must be a leaf (customer.py 489 to 498, B3a rule).
  const refusedGroup = await post(admin, 'customer', {
    name: `KH ${mark}`,
    customerGroup: top,
  });
  expect(refusedGroup.status).toBe(400);
  expect(
    (refusedGroup.body as unknown as { error: { reason: string } }).error
      .reason,
  ).toBe('ACCOUNTING_PARTY_GROUP_IS_GROUP');
  // The item's group and the customer's territory follow the same rule.
  const itemGroup = await create(admin, 'itemGroup', {
    name: `IG ${mark}`,
    isGroup: true,
  });
  expect(await options('item', 'itemGroup', '')).not.toContain(itemGroup);
  const area = await create(admin, 'territory', {
    name: `KV ${mark}`,
    isGroup: true,
  });
  expect(await options('customer', 'territory', '')).not.toContain(area);
});

test('a filter "descendants" on a tree field takes the whole branch', async ({
  app,
  testApp,
}) => {
  const { admin } = await world(app, testApp);
  const mark = randomUUID().slice(0, 6);
  const top = await create(admin, 'customerGroup', {
    name: `Top ${mark}`,
    isGroup: true,
  });
  const mid = await create(admin, 'customerGroup', {
    name: `Mid ${mark}`,
    isGroup: true,
    parentCustomerGroup: top,
  });
  const leaf = await create(admin, 'customerGroup', {
    name: `Leaf ${mark}`,
    parentCustomerGroup: mid,
  });
  const other = await create(admin, 'customerGroup', { name: `Other ${mark}` });
  const inLeaf = await create(admin, 'customer', {
    name: `a ${mark}`,
    customerGroup: leaf,
  });
  const inOther = await create(admin, 'customer', {
    name: `b ${mark}`,
    customerGroup: other,
  });
  const none = await create(admin, 'customer', { name: `c ${mark}` });
  const ids = async (condition: Record<string, unknown>) => {
    const reply = await admin.fetch(
      `/documents/customer/records?q=${mark}&limit=50&filter=${encodeURIComponent(JSON.stringify([condition]))}`,
    );
    expect(reply.status).toBe(200);
    const body = (await reply.json()) as { data: { items: { id: string }[] } };
    return body.data.items.map((item) => item.id).sort();
  };
  const field = 'customerGroup';
  // Without the flag, the group itself; with it, the group and everything below it.
  expect(await ids({ field, op: 'eq', value: top })).toEqual([]);
  expect(await ids({ field, op: 'eq', value: top, descendants: true })).toEqual(
    [inLeaf],
  );
  expect(
    await ids({ field, op: 'in', value: [mid, other], descendants: true }),
  ).toEqual([inLeaf, inOther].sort());
  expect(await ids({ field, op: 'ne', value: top, descendants: true })).toEqual(
    [inOther, none].sort(),
  );
  expect(
    await ids({ field, op: 'notIn', value: [mid], descendants: true }),
  ).toEqual([inOther, none].sort());
  // A branch that does not exist matches nothing.
  expect(
    await ids({ field, op: 'eq', value: 'nope', descendants: true }),
  ).toEqual([]);
});

test('the tree routes need a session, the right to view, and a tree catalog', async ({
  app,
  testApp,
}) => {
  const { admin, viewer, nobody } = await world(app, testApp);
  const mark = randomUUID().slice(0, 6);
  const top = await create(admin, 'territory', {
    name: `Top ${mark}`,
    isGroup: true,
  });
  const mid = await create(admin, 'territory', {
    name: `Mid ${mark}`,
    isGroup: true,
    parentTerritory: top,
  });
  const leaf = await create(admin, 'territory', {
    name: `Leaf ${mark}`,
    parentTerritory: mid,
  });
  const children = `/documents/territory/tree/children`;
  const ancestors = `/documents/territory/records/${leaf}/ancestors`;

  // Not signed in.
  expect((await testApp.request(children)).status).toBe(401);
  expect((await testApp.request(ancestors)).status).toBe(401);
  // No role: refused.
  refused(await call(nobody, children), 403, 'ACTION_DENIED');
  refused(await call(nobody, ancestors), 403, 'ACTION_DENIED');
  // A viewer reads both, and only listings: no nested set.
  const roots = await call(viewer, children);
  expect(roots.status).toBe(200);
  const rootNodes = (
    roots.body as unknown as {
      data: { items: Record<string, unknown>[]; hasMore: boolean };
    }
  ).data;
  expect(rootNodes.items).toHaveLength(1);
  expect(rootNodes.items[0]).toMatchObject({
    isGroup: true,
    parentId: null,
    hasChildren: true,
  });
  expect(rootNodes.items[0]).not.toHaveProperty('lft');

  const below = await call(viewer, `${children}?parent=${top}`);
  const nodes = (
    below.body as unknown as {
      data: { items: { id: string; hasChildren: boolean }[] };
    }
  ).data.items;
  expect(nodes.map((node) => node.id)).toEqual([mid]);
  expect(nodes[0].hasChildren).toBe(true);
  const leafNode = (
    (await call(viewer, `${children}?parent=${mid}`)).body as unknown as {
      data: { items: { id: string; hasChildren: boolean; isGroup: boolean }[] };
    }
  ).data.items[0];
  expect(leafNode).toMatchObject({
    id: leaf,
    hasChildren: false,
    isGroup: false,
  });

  const above = await call(viewer, ancestors);
  expect(above.status).toBe(200);
  const chain = (above.body as unknown as { data: { id: string }[] }).data.map(
    (node) => node.id,
  );
  expect(chain.slice(-2)).toEqual([top, mid]);
  expect(chain).toHaveLength(3);
  // The root has no ancestors; an unknown record or parent is 404; a catalog that is no tree is 404.
  const rootId = rootNodes.items[0].id as string;
  expect(
    (await call(viewer, `/documents/territory/records/${rootId}/ancestors`))
      .body,
  ).toEqual({ data: [] });
  refused(
    await call(viewer, `/documents/territory/records/nope/ancestors`),
    404,
    'DOC_NOT_FOUND',
  );
  refused(await call(viewer, `${children}?parent=nope`), 404, 'DOC_NOT_FOUND');
  refused(
    await call(admin, `/documents/uom/tree/children`),
    404,
    'DOC_TYPE_NOT_FOUND',
  );
  expect((await call(admin, `${children}?limit=0`)).status).toBe(400);
});
