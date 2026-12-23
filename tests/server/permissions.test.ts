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
  FAKE_TYPES,
  everyTypeGrant,
  registerFakeTypes,
  setStatus,
} from './documents-fixture.js';

/**
 * `/api/erp/permissions/*` (build-plan.md, phase 6c): role matrix, assignments with their trail, "Quyền thực tế"
 * with its sources (scenario 9), "Kiểm tra một chứng từ", and two administrators saving one role (scenario 10).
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
  ids: Record<string, string>;
  as: Record<string, Session>;
}
let built: Promise<World> | undefined;

/** Lan in Phòng 1; Hùng in Tổ 2B under Phòng 2; Quân administers roles without the trail; Bình has nothing. */
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
) {
  built ??= (async () => {
    const types = await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const ids: Record<string, string> = {};
    const usernames: Record<string, string> = {};
    for (const name of ['lan', 'hung', 'quan', 'binh']) {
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
      { id: 'p1', title: 'Phòng 1' },
      { id: 'p2', title: 'Phòng 2' },
      { id: 't2b', title: 'Tổ 2B', parentId: 'p2' },
    ])
      expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
    for (const [unit, userIds] of [
      ['p1', [ids.lan!]],
      ['t2b', [ids.hung!]],
    ] as const)
      expect(
        (await admin.fetch(`/org/units/${unit}/members`, send({ userIds })))
          .status,
      ).toBe(200);
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'roleAdmin',
      grants: [
        ...everyTypeGrant(types),
        {
          resource: { type: 'settings', id: 'authorization.permission-sets' },
          actions: ['read', 'create', 'update', 'delete', 'assign'].map(
            (action) => ({ action }),
          ),
        },
        {
          resource: { type: 'user', id: '*' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: 'roleAdmin',
      subject: { type: 'user', id: ids.quan! },
    });
    const as: Record<string, Session> = {};
    for (const name of Object.keys(ids))
      as[name] = await signIn(testApp, {
        username: usernames[name]!,
        password: PASSWORD,
      });
    return { admin, ids, as };
  })();
  return built;
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

interface Role {
  key: string;
  revision: string;
  assignments: number;
  matrix: {
    documents: Record<
      string,
      {
        actions: string[];
        scope: string | null;
        groups: Record<string, string>;
      }
    >;
    admin: { resource: { type: string; id: string }; actions: string[] }[];
  };
}

const salesMatrix = {
  documents: {
    A: {
      actions: ['view', 'create', 'update'],
      scope: 'erp.personal',
      groups: { N1: 'view' },
    },
    B: { actions: ['view'], scope: 'erp.unit', groups: {} },
  },
  admin: [],
};

test('a role is created, saved as a matrix and assigned, each with its trail row', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const created = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'sales', title: 'Bán hàng', description: 'Lập A' }),
  );
  expect(created.status).toBe(201);
  const role = (await json<{ data: Role }>(created)).data;
  expect(role).toMatchObject({ key: 'sales', description: 'Lập A' });
  expect(role.matrix.documents.A).toEqual({
    actions: [],
    scope: null,
    groups: {},
  });

  const saved = await as.quan!.fetch(
    '/erp/permissions/roles/sales',
    send({ expectedRevision: role.revision, matrix: salesMatrix }, 'PUT'),
  );
  expect(saved.status).toBe(200);
  const after = (await json<{ data: Role }>(saved)).data;
  expect(after.matrix.documents.A).toEqual(salesMatrix.documents.A);
  expect(after.matrix.documents.B).toEqual(salesMatrix.documents.B);
  expect(after.revision).not.toBe(role.revision);

  // The plugin holds exactly the composite grants the matrix describes.
  const stored = await app.container
    .resolve(authorizationToken)
    .permissionSets.get('sales');
  expect(JSON.stringify(stored?.grants)).toContain('"records":"erp.personal"');
  expect(JSON.stringify(stored?.grants)).toContain('group.N1.view');

  const assigned = await as.quan!.fetch(
    '/erp/permissions/roles/sales/assignments',
    send(
      { users: [ids.lan!], units: [], heads: false, deputies: false },
      'PUT',
    ),
  );
  expect(assigned.status).toBe(200);
  const holders = (
    await json<{
      data: { users: { id: string }[]; recipients: { userId: string }[] };
    }>(assigned)
  ).data;
  expect(holders.users.map((user) => user.id)).toEqual([ids.lan]);

  // Lan now creates A and sees N1, from the role alone.
  const doc = await as.lan!.fetch(
    '/documents/A/records',
    send({ values: { title: 'A-1', amount: 5 } }, 'POST'),
  );
  expect(doc.status).toBe(403);
  const plain = await as.lan!.fetch(
    '/documents/A/records',
    send({ values: { title: 'A-1' } }, 'POST'),
  );
  expect(plain.status).toBe(201);

  const trail = await database
    .connection()
    .query.selectFrom('auditEvents')
    .select(['action', 'objectType', 'objectId', 'changes'])
    .where('action', 'like', 'permission.%')
    .execute<{
      action: string;
      objectType: string;
      objectId: string;
      changes: unknown;
    }>();
  const actions = trail.map(
    (row) => `${row.action} ${row.objectType}:${row.objectId}`,
  );
  expect(actions).toEqual(
    expect.arrayContaining([
      'permission.roleCreate role:sales',
      'permission.roleUpdate role:sales',
      `permission.assign user:${ids.lan}`,
    ]),
  );
  const update = trail.find((row) => row.action === 'permission.roleUpdate')!;
  // old → new per type
  expect(JSON.stringify(update.changes)).toContain('"type":"A"');
  expect(JSON.stringify(update.changes)).toContain('"before":{"actions":[]');
});

test('scenario 10: of two administrators saving one role, the later one gets 409', async ({
  app,
  testApp,
  database,
}) => {
  const { as, admin } = await world(app, testApp, database);
  const read = await as.quan!.fetch('/erp/permissions/roles/sales');
  const role = (await json<{ data: Role }>(read)).data;
  const first = await admin.fetch(
    '/erp/permissions/roles/sales',
    send(
      {
        expectedRevision: role.revision,
        matrix: {
          ...salesMatrix,
          documents: {
            ...salesMatrix.documents,
            A: { ...salesMatrix.documents.A, scope: 'erp.unit' },
          },
        },
      },
      'PUT',
    ),
  );
  expect(first.status).toBe(200);
  const second = await as.quan!.fetch(
    '/erp/permissions/roles/sales',
    send({ expectedRevision: role.revision, matrix: salesMatrix }, 'PUT'),
  );
  expect(second.status).toBe(409);
  expect((await json<{ error: { reason: string } }>(second)).error.reason).toBe(
    'ROLE_CONFLICT',
  );
  // The first save stands.
  const now = (
    await json<{ data: Role }>(
      await as.quan!.fetch('/erp/permissions/roles/sales'),
    )
  ).data;
  expect(now.matrix.documents.A?.scope).toBe('erp.unit');
});

test('a matrix breaking the page relations is refused', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const role = (
    await json<{ data: Role }>(
      await as.quan!.fetch('/erp/permissions/roles/sales'),
    )
  ).data;
  for (const A of [
    { actions: ['view', 'duplicate'], scope: 'erp.all', groups: {} },
    { actions: ['update'], scope: 'erp.all', groups: {} },
    { actions: ['view'], scope: 'erp.all', groups: { N9: 'view' } },
  ]) {
    const response = await as.quan!.fetch(
      '/erp/permissions/roles/sales',
      send(
        {
          expectedRevision: role.revision,
          matrix: { documents: { A }, admin: [] },
        },
        'PUT',
      ),
    );
    expect(response.status).toBe(400);
    expect(
      (await json<{ error: { reason: string } }>(response)).error.reason,
    ).toBe('MATRIX_INVALID');
  }
  // A catalog has no "same unit".
  const catalog = await as.quan!.fetch(
    '/erp/permissions/roles/sales',
    send(
      {
        expectedRevision: role.revision,
        matrix: {
          documents: {
            X: { actions: ['view'], scope: 'erp.unit', groups: {} },
          },
          admin: [],
        },
      },
      'PUT',
    ),
  );
  expect(catalog.status).toBe(400);
});

test('scenario 9: a role given to Phòng 2 reaches Hùng in Tổ 2B, and the source says so', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const assigned = await as.quan!.fetch(
    '/erp/permissions/roles/sales/assignments',
    send(
      { users: [ids.lan!], units: ['p2'], heads: false, deputies: false },
      'PUT',
    ),
  );
  expect(assigned.status).toBe(200);
  const holders = (
    await json<{
      data: {
        recipients: {
          userId: string;
          via: { kind: string; unitTitle?: string }[];
        }[];
      };
    }>(assigned)
  ).data;
  expect(holders.recipients.find((r) => r.userId === ids.hung)?.via).toEqual([
    { kind: 'unit', unitId: 'p2', unitTitle: 'Phòng 2' },
  ]);

  const effective = await as.quan!.fetch(
    `/erp/permissions/users/${ids.hung}/effective`,
  );
  expect(effective.status).toBe(200);
  const body = (
    await json<{
      data: {
        roles: { key: string; via: unknown[] }[];
        documents: {
          type: string;
          actions: { name: string; scope: string; roles: string[] }[];
          groups: { key: string; level: string }[];
        }[];
      };
    }>(effective)
  ).data;
  expect(body.roles.find((role) => role.key === 'sales')?.via).toEqual([
    { kind: 'unit', unitId: 'p2', unitTitle: 'Phòng 2' },
  ]);
  const a = body.documents.find((item) => item.type === 'A')!;
  expect(a.actions.map((action) => action.name)).toEqual([
    'view',
    'create',
    'update',
  ]);
  expect(a.actions[0]).toMatchObject({ scope: 'erp.unit', roles: ['sales'] });
  expect(a.groups).toEqual([{ key: 'N1', level: 'view', roles: ['sales'] }]);

  // The Users tab says the same on Hùng's row.
  const users = await as.quan!.fetch('/erp/permissions/users?search=hung');
  const list = (
    await json<{
      data: {
        items: {
          id: string;
          position: string;
          primaryUnit: { title: string };
          roles: { key: string }[];
        }[];
      };
    }>(users)
  ).data.items;
  const hung = list.find((user) => user.id === ids.hung)!;
  expect(hung).toMatchObject({
    position: 'staff',
    primaryUnit: { title: 'Tổ 2B' },
  });
  // "member" is the platform's own set every account holds.
  expect(hung.roles.map((role) => role.key)).toContain('sales');
});

test('"Kiểm tra một chứng từ" explains why one can view and edit, and why not', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const created = await as.lan!.fetch(
    '/documents/A/records',
    send({ values: { title: 'A-check' } }, 'POST'),
  );
  expect(created.status).toBe(201);
  const doc = (await json<{ data: { id: string } }>(created)).data;
  // No numbering yet (phase 7): give the record a number in the registry and the table.
  const connection = database.connection();
  await connection.query
    .updateTable('docRegistry')
    .set({ number: 'A-CHK-1' })
    .where('key', '=', `A:${doc.id}`)
    .execute();
  const check = async (userId: string) => {
    const response = await as.quan!.fetch(
      `/erp/permissions/users/${userId}/check?number=A-CHK-1`,
    );
    expect(response.status).toBe(200);
    return (
      await json<{
        data: {
          view: { allowed: boolean; reasons: unknown[]; denial?: string };
          update: { allowed: boolean; denial?: string };
        };
      }>(response)
    ).data;
  };
  const lan = await check(ids.lan!);
  expect(lan.view).toMatchObject({ allowed: true });
  expect(lan.view.reasons[0]).toMatchObject({
    kind: 'scope',
    scope: 'erp.personal',
    roles: ['sales'],
    through: { type: 'A', id: doc.id, relation: 'created' },
  });
  expect(lan.update.allowed).toBe(true);

  // Hùng holds "sales" through Phòng 2, which is not on this chain.
  const hung = await check(ids.hung!);
  expect(hung.view).toMatchObject({ allowed: false, denial: 'OUT_OF_SCOPE' });
  expect(hung.update).toMatchObject({ allowed: false, denial: 'NOT_VISIBLE' });

  // Bình has no role at all.
  const binh = await check(ids.binh!);
  expect(binh.view.denial).toBe('NO_ROLE');

  await setStatus(connection, FAKE_TYPES[0]!, doc.id, 'approved');
  const approved = await check(ids.lan!);
  expect(approved.view.allowed).toBe(true);
  expect(approved.update).toMatchObject({ allowed: false, denial: 'STATUS' });

  const missing = await as.quan!.fetch(
    `/erp/permissions/users/${ids.lan}/check?number=NOPE`,
  );
  expect(missing.status).toBe(404);
});

test('the trail is readable by role, by person and in full, each with its own permission', async ({
  app,
  testApp,
  database,
}) => {
  const { as, admin, ids } = await world(app, testApp, database);
  const byRole = await as.quan!.fetch('/erp/permissions/log?role=sales');
  expect(byRole.status).toBe(200);
  const rows = (await json<{ data: { action: string }[] }>(byRole)).data;
  expect(rows.map((row) => row.action)).toEqual(
    expect.arrayContaining(['permission.roleUpdate', 'permission.assign']),
  );
  expect(rows.every((row) => row.action.startsWith('permission.'))).toBe(true);

  const byUser = await as.quan!.fetch(`/erp/permissions/log?userId=${ids.lan}`);
  expect(byUser.status).toBe(200);
  expect(
    (await json<{ data: { action: string }[] }>(byUser)).data.map(
      (r) => r.action,
    ),
  ).toContain('permission.assign');

  // The whole trail needs "Nhật ký đổi quyền: xem", which Quân does not hold; the root administrator does.
  expect((await as.quan!.fetch('/erp/permissions/log')).status).toBe(403);
  expect((await admin.fetch('/erp/permissions/log')).status).toBe(200);
  // Bình holds nothing.
  expect((await as.binh!.fetch('/erp/permissions/log?role=sales')).status).toBe(
    403,
  );
});

test('every route needs a session and its permission', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const anonymous = await testApp.request('/erp/permissions/roles');
  expect(anonymous.status).toBe(401);
  for (const [path, method] of [
    ['/erp/permissions/catalog', 'GET'],
    ['/erp/permissions/adminItems', 'GET'],
    ['/erp/permissions/roles', 'GET'],
    ['/erp/permissions/roles/sales', 'GET'],
    ['/erp/permissions/roles/sales', 'PUT'],
    ['/erp/permissions/roles/sales', 'DELETE'],
    ['/erp/permissions/roles/sales/assignments', 'PUT'],
    ['/erp/permissions/users', 'GET'],
  ] as const) {
    const response = await as.binh!.fetch(
      path,
      method === 'GET' ? {} : send({}, method),
    );
    expect({ path, method, status: response.status }).toEqual({
      path,
      method,
      status: 403,
    });
  }
});

test('the administration items come without describing any collection, and the grantable options need only a session', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  // The Vai trò page reads this instead of the plugin's `permissionSets/options`, which describes every collection
  // (3.4 s on PostgreSQL, owner 2026-12-13): the answer holds the sections and no collection at all.
  const response = await as.quan!.fetch('/erp/permissions/adminItems');
  expect(response.status).toBe(200);
  const body = await json<{
    data: { sections: { subsections: unknown[] }[]; collections: unknown[] };
  }>(response);
  expect(body.data.collections).toEqual([]);
  expect(
    body.data.sections.flatMap((section) => section.subsections).length,
  ).toBeGreaterThan(0);
  // Any signed-in person reads what they may give a key, as with the plugin's own route.
  expect(
    (await as.binh!.fetch('/erp/permissions/grantableOptions')).status,
  ).toBe(200);
  expect(
    (await testApp.request('/erp/permissions/grantableOptions')).status,
  ).toBe(401);
});

test('a role still held cannot be deleted; once released it can, and copying keeps its matrix', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const copy = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'sales2', title: 'Bán hàng 2', copyFrom: 'sales' }),
  );
  expect(copy.status).toBe(201);
  expect(
    (await json<{ data: Role }>(copy)).data.matrix.documents.A?.actions,
  ).toEqual(['view', 'create', 'update']);
  const held = await as.quan!.fetch(
    '/erp/permissions/roles/sales',
    send(undefined, 'DELETE'),
  );
  expect(held.status).toBe(400);
  expect((await json<{ error: { reason: string } }>(held)).error.reason).toBe(
    'ROLE_IN_USE',
  );
  expect(
    (
      await as.quan!.fetch(
        '/erp/permissions/roles/sales2',
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
  expect((await as.quan!.fetch('/erp/permissions/roles/sales2')).status).toBe(
    404,
  );
});

test('a role keeps the identity tone an administrator picks; anything else is refused', async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  // Without a tone the role reads null: the browser hashes the key (visual-language.md step 5).
  const plain = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'tone-plain', title: 'Không màu' }),
  );
  expect(plain.status).toBe(201);
  expect(
    (await json<{ data: Role & { tone: string | null } }>(plain)).data.tone,
  ).toBeNull();

  const created = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'tone-picked', title: 'Có màu', tone: 'teal' }),
  );
  expect(created.status).toBe(201);
  const role = (await json<{ data: Role & { tone: string | null } }>(created))
    .data;
  expect(role.tone).toBe('teal');

  const invalid = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'tone-bad', title: 'Sai màu', tone: 'slate' }),
  );
  expect(invalid.status).toBe(400);

  // Changing only the tone keeps the description and matrix; null goes back to the hashed tone.
  const changed = await as.quan!.fetch(
    '/erp/permissions/roles/tone-picked',
    send(
      { expectedRevision: role.revision, tone: 'violet', matrix: role.matrix },
      'PUT',
    ),
  );
  expect(changed.status).toBe(200);
  const after = (await json<{ data: Role & { tone: string | null } }>(changed))
    .data;
  expect(after.tone).toBe('violet');
  const listed = await as.quan!.fetch('/erp/permissions/roles');
  const list = (
    await json<{ data: { key: string; tone: string | null }[] }>(listed)
  ).data;
  expect(list.find((item) => item.key === 'tone-picked')?.tone).toBe('violet');
  expect(list.find((item) => item.key === 'tone-plain')?.tone).toBeNull();

  const cleared = await as.quan!.fetch(
    '/erp/permissions/roles/tone-picked',
    send(
      { expectedRevision: after.revision, tone: null, matrix: after.matrix },
      'PUT',
    ),
  );
  expect(cleared.status).toBe(200);
  expect(
    (await json<{ data: { tone: string | null } }>(cleared)).data.tone,
  ).toBeNull();

  // The change is on the role's trail; someone without the role permission cannot set a tone.
  const trail = await database
    .connection()
    .query.selectFrom('auditEvents')
    .select(['changes'])
    .where('action', '=', 'permission.roleUpdate')
    .where('objectId', '=', 'tone-picked')
    .execute<{ changes: unknown }>();
  expect(JSON.stringify(trail.map((row) => row.changes))).toContain(
    '"tone":{"from":"teal","to":"violet"}',
  );
  const refused = await as.binh!.fetch(
    '/erp/permissions/roles/tone-picked',
    send({ expectedRevision: 'x', tone: 'blue', matrix: after.matrix }, 'PUT'),
  );
  expect(refused.status).toBe(403);
  const anonymous = await testApp.request(
    '/erp/permissions/roles/tone-picked',
    send({ expectedRevision: 'x', tone: 'blue', matrix: after.matrix }, 'PUT'),
  );
  expect(anonymous.status).toBe(401);
});

test('Recipients filter by how the role is received and count each way; the trail filters by kind', async ({
  app,
  testApp,
  database,
}) => {
  const { as, admin, ids } = await world(app, testApp, database);
  const created = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'recipientsProbe', title: 'Recipients probe' }),
  );
  expect(created.status).toBe(201);
  // Lan directly (and through Phòng 1), Hùng through Phòng 2 (Tổ 2B is below it).
  const assigned = await as.quan!.fetch(
    '/erp/permissions/roles/recipientsProbe/assignments',
    send(
      { users: [ids.lan!], units: ['p1', 'p2'], heads: false, deputies: false },
      'PUT',
    ),
  );
  expect(assigned.status).toBe(200);
  type Page = {
    data: {
      items: { userId: string; via: { kind: string }[] }[];
      total: number;
      counts: Record<string, number>;
    };
  };
  const all = (
    await json<Page>(
      await as.quan!.fetch('/erp/permissions/roles/recipientsProbe/recipients'),
    )
  ).data;
  expect(all.counts).toEqual({
    all: 2,
    direct: 1,
    unit: 2,
    position: 0,
    everyone: 0,
  });
  expect(all.total).toBe(2);
  const direct = (
    await json<Page>(
      await as.quan!.fetch(
        '/erp/permissions/roles/recipientsProbe/recipients?via=direct',
      ),
    )
  ).data;
  expect(direct.items.map((item) => item.userId)).toEqual([ids.lan]);
  expect(direct.total).toBe(1);
  // Counts stay those of the whole search, so every filter button keeps its number.
  expect(direct.counts.all).toBe(2);
  const searched = (
    await json<Page>(
      await as.quan!.fetch(
        '/erp/permissions/roles/recipientsProbe/recipients?search=hung&via=unit',
      ),
    )
  ).data;
  expect(searched.items.map((item) => item.userId)).toEqual([ids.hung]);
  expect(searched.counts).toMatchObject({ all: 1, direct: 0, unit: 1 });
  expect(
    (
      await as.quan!.fetch(
        '/erp/permissions/roles/recipientsProbe/recipients?via=nobody',
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await as.binh!.fetch(
        '/erp/permissions/roles/recipientsProbe/recipients?via=direct',
      )
    ).status,
  ).toBe(403);
  expect(
    (
      await testApp.request(
        '/erp/permissions/roles/recipientsProbe/recipients?via=direct',
      )
    ).status,
  ).toBe(401);

  type Log = { data: { action: string }[] };
  const kinds = async (session: Session, query: string) =>
    (
      await json<Log>(await session.fetch(`/erp/permissions/log?${query}`))
    ).data.map((row) => row.action);
  const recipients = await kinds(
    as.quan!,
    'role=recipientsProbe&kind=recipients',
  );
  expect(recipients.length).toBeGreaterThan(0);
  expect(
    recipients.every((action) =>
      ['permission.assign', 'permission.unassign'].includes(action),
    ),
  ).toBe(true);
  expect(
    await kinds(as.quan!, 'role=recipientsProbe&kind=roleLifecycle'),
  ).toEqual(['permission.roleCreate']);
  expect(await kinds(as.quan!, 'role=recipientsProbe&kind=roleUpdate')).toEqual(
    [],
  );
  // The whole trail by kind needs the trail permission.
  const lifecycle = await kinds(admin, 'kind=roleLifecycle');
  expect(lifecycle).toContain('permission.roleCreate');
  expect(
    lifecycle.every((action) =>
      ['permission.roleCreate', 'permission.roleDelete'].includes(action),
    ),
  ).toBe(true);
  expect(
    (await as.quan!.fetch('/erp/permissions/log?kind=roleLifecycle')).status,
  ).toBe(403);
  expect(
    (
      await as.binh!.fetch(
        '/erp/permissions/log?role=recipientsProbe&kind=recipients',
      )
    ).status,
  ).toBe(403);
  expect(
    (await testApp.request('/erp/permissions/log?kind=recipients')).status,
  ).toBe(401);
  expect(
    (await admin.fetch('/erp/permissions/log?kind=everything')).status,
  ).toBe(400);
});

test('a role reports its last editor and risky actions; delete impact and module holders are read-only figures', async ({
  app,
  testApp,
  database,
}) => {
  const { as, admin, ids } = await world(app, testApp, database);
  const created = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'impactProbe', title: 'Impact probe' }),
  );
  expect(created.status).toBe(201);
  const role = (await json<{ data: Role }>(created)).data;
  const saved = await as.quan!.fetch(
    '/erp/permissions/roles/impactProbe',
    send(
      {
        expectedRevision: role.revision,
        matrix: {
          documents: {
            A: {
              actions: ['view', 'delete'],
              scope: 'erp.all',
              groups: {},
            },
          },
          admin: [],
        },
      },
      'PUT',
    ),
  );
  expect(saved.status).toBe(200);

  // The head's "Sửa ngày … bởi …": the newest role row of the trail, with who wrote it.
  const detail = (
    await json<{
      data: {
        lastEdit: { at: string; byId: string; byName: string } | null;
      };
    }>(await as.quan!.fetch('/erp/permissions/roles/impactProbe'))
  ).data;
  expect(detail.lastEdit?.byId).toBe(ids.quan);
  expect(detail.lastEdit?.byName).toBe('quan');
  expect(Number.isNaN(Date.parse(detail.lastEdit!.at))).toBe(false);

  // The list marks a role that holds a high-risk action (Delete), and not one that holds none.
  expect(
    (
      await as.quan!.fetch(
        '/erp/permissions/roles',
        send({ key: 'calmProbe', title: 'Calm probe' }),
      )
    ).status,
  ).toBe(201);
  const list = (
    await json<{ data: { key: string; riskyActions: number }[] }>(
      await as.quan!.fetch('/erp/permissions/roles'),
    )
  ).data;
  expect(list.find((item) => item.key === 'impactProbe')?.riskyActions).toBe(1);
  expect(list.find((item) => item.key === 'calmProbe')?.riskyActions).toBe(0);

  // Binh holds no other role, so is left with only what everyone has; Lan keeps "sales".
  const assigned = await as.quan!.fetch(
    '/erp/permissions/roles/impactProbe/assignments',
    send(
      {
        users: [ids.binh!, ids.lan!],
        units: [],
        heads: false,
        deputies: false,
      },
      'PUT',
    ),
  );
  expect(assigned.status).toBe(200);
  const impactPath = '/erp/permissions/roles/impactProbe/deleteImpact';
  const impact = (
    await json<{
      data: {
        recipientCount: number;
        onlyMemberCount: number;
        people: { userId: string; onlyMember: boolean }[];
      };
    }>(await as.quan!.fetch(impactPath))
  ).data;
  expect(impact.recipientCount).toBe(2);
  expect(
    impact.people.find((person) => person.userId === ids.binh),
  ).toMatchObject({ onlyMember: true });
  expect(
    impact.people.find((person) => person.userId === ids.lan),
  ).toMatchObject({ onlyMember: false });
  expect(impact.onlyMemberCount).toBe(
    impact.people.filter((person) => person.onlyMember).length,
  );
  // Reading it changes nothing: the role is still there.
  expect(
    (await as.quan!.fetch('/erp/permissions/roles/impactProbe')).status,
  ).toBe(200);
  expect((await as.binh!.fetch(impactPath)).status).toBe(403);
  expect((await testApp.request(impactPath)).status).toBe(401);
  expect((await admin.fetch(impactPath)).status).toBe(200);
  expect(
    (await as.quan!.fetch('/erp/permissions/roles/nobodyHasThis/deleteImpact'))
      .status,
  ).toBe(404);

  // The "Theo module" list: who holds each module, each role once, and how many people receive it.
  const holdersPath = '/erp/permissions/moduleAccess/holders';
  const holders = (
    await json<{ data: Record<string, { roles: string[]; people: number }> }>(
      await as.quan!.fetch(holdersPath),
    )
  ).data;
  expect(holders['doc:A']?.roles).toContain('impactProbe');
  expect(holders['doc:A']?.people).toBeGreaterThanOrEqual(2);
  expect(new Set(holders['doc:A']?.roles).size).toBe(
    holders['doc:A']?.roles.length,
  );
  expect((await as.binh!.fetch(holdersPath)).status).toBe(403);
  expect((await testApp.request(holdersPath)).status).toBe(401);
});
