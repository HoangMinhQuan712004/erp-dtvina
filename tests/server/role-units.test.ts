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
import { everyTypeGrant, registerFakeTypes } from './documents-fixture.js';

/**
 * Roles held "tại đơn vị" (docs/design/access-redesign.md, "Gán vai trò tại đơn vị") and the role pages' new reads:
 * a person in two units sees only the documents of the unit written, an unlimited source adds up, units turned off
 * give nothing (never every unit), the check of one document names the unit, the trail keeps before and after, a unit
 * written is in use, the query count does not grow with the number of roles, "Ai thực sự nhận", the people count of
 * the role list, "Mọi người đã đăng nhập", and each new route signed in, signed out and without permission.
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

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

interface World {
  admin: Session;
  ids: Record<string, string>;
  as: Record<string, Session>;
  /** Document ids of type B by unit: pa, pa1 (under pa), pb, pc. */
  docs: Record<string, string>;
}
let built: Promise<World> | undefined;

const unitMatrix = (scope: string) => ({
  documents: { B: { actions: ['view'], scope, groups: {} } },
  admin: [],
});

/**
 * Lan is a member of Phòng A and Phòng B; Mạnh, in every unit, makes the documents; Quân administers roles; Oanh only
 * views the organisation; Bình holds nothing.
 */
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
    for (const name of ['lan', 'manh', 'quan', 'oanh', 'binh']) {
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
      ids[name] = (await json<{ data: { id: string } }>(response)).data.id;
      usernames[name] = username;
    }
    for (const unit of [
      { id: 'pa', title: 'Phòng A' },
      { id: 'pa1', title: 'Tổ A1', parentId: 'pa' },
      { id: 'pb', title: 'Phòng B' },
      { id: 'pc', title: 'Phòng C' },
    ])
      expect((await admin.fetch('/org/units', send(unit))).status).toBe(201);
    for (const [unit, userIds] of [
      ['pa', [ids.lan!, ids.manh!]],
      ['pa1', [ids.manh!]],
      ['pb', [ids.lan!, ids.manh!]],
      ['pc', [ids.manh!]],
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
        { resource: { type: 'user', id: '*' }, actions: [{ action: 'read' }] },
      ] as never,
    });
    await authz.permissionSets.create({
      key: 'orgViewer',
      grants: [
        {
          resource: { type: 'settings', id: 'org.units' },
          actions: [{ action: 'read' }],
        },
      ] as never,
    });
    for (const [key, user] of [
      ['roleAdmin', ids.quan!],
      ['orgViewer', ids.oanh!],
    ] as const)
      await authz.permissionSets.assign({
        permissionSet: key,
        subject: { type: 'user', id: user },
      });
    const as: Record<string, Session> = {};
    for (const name of Object.keys(ids))
      as[name] = await signIn(testApp, {
        username: usernames[name]!,
        password: PASSWORD,
      });

    // Mạnh makes one B in each unit, through a role that sees every B.
    const maker = await json<{ data: { revision: string } }>(
      await admin.fetch(
        '/erp/permissions/roles',
        send({ key: 'maker', title: 'Lập B' }),
      ),
    );
    expect(
      (
        await admin.fetch(
          '/erp/permissions/roles/maker',
          send(
            {
              expectedRevision: maker.data.revision,
              matrix: {
                documents: {
                  B: {
                    actions: ['view', 'create'],
                    scope: 'erp.all',
                    groups: {},
                  },
                },
                admin: [],
              },
            },
            'PUT',
          ),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await admin.fetch(
          '/erp/permissions/roles/maker/users',
          send({ add: [ids.manh!] }),
        )
      ).status,
    ).toBe(200);
    const docs: Record<string, string> = {};
    const connection = database.connection();
    for (const unitId of ['pa', 'pa1', 'pb', 'pc']) {
      const created = await as.manh!.fetch(
        '/documents/B/records',
        send({ values: { title: `B ${unitId}` }, unitId }),
      );
      expect(created.status).toBe(201);
      docs[unitId] = (await json<{ data: { id: string } }>(created)).data.id;
      await connection.query
        .updateTable('docRegistry')
        .set({ number: `B-${unitId.toUpperCase()}` })
        .where('key', '=', `B:${docs[unitId]}`)
        .execute();
    }

    // "Kế toán": B, view, "Cùng đơn vị", made and saved by Quân through the page's API.
    const acct = await json<{ data: { revision: string } }>(
      await as.quan!.fetch(
        '/erp/permissions/roles',
        send({ key: 'acct', title: 'Kế toán' }),
      ),
    );
    expect(
      (
        await as.quan!.fetch(
          '/erp/permissions/roles/acct',
          send(
            {
              expectedRevision: acct.data.revision,
              matrix: unitMatrix('erp.unit'),
            },
            'PUT',
          ),
        )
      ).status,
    ).toBe(200);
    return { admin, ids, as, docs };
  })();
  return built;
}

/** The B ids a session lists. */
async function visible(session: Session): Promise<string[]> {
  const response = await session.fetch('/documents/B/records?limit=100');
  expect(response.status).toBe(200);
  return (
    await json<{ data: { items: { id: string }[] } }>(response)
  ).data.items
    .map((item) => item.id)
    .sort();
}

const idsOf = (docs: Record<string, string>, ...units: string[]) =>
  units.map((unit) => docs[unit]!).sort();

async function setUnits(
  session: Session,
  role: string,
  userId: string,
  units: string[],
) {
  const response = await session.fetch(
    `/erp/permissions/roles/${role}/users/${userId}`,
    send({ units }, 'PUT'),
  );
  expect(response.status).toBe(200);
  return (
    await json<{
      data: { assigned: boolean; units: { id: string; active: boolean }[] };
    }>(response)
  ).data;
}

test('"Cùng đơn vị" of a role held at Phòng A covers Phòng A and below, not the other unit the person is in', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids, docs } = await world(app, testApp, database);
  // Given without units: every unit Lan is in, as before.
  const given = await as.quan!.fetch(
    '/erp/permissions/roles/acct/users',
    send({ add: [ids.lan!] }),
  );
  expect(given.status).toBe(200);
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1', 'pb'));

  // At Phòng A: Phòng A and Tổ A1, no longer Phòng B.
  const limited = await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  expect(limited).toMatchObject({
    assigned: true,
    units: [{ id: 'pa', active: true }],
  });
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1'));

  // Units add up, and a unit need not be one the person belongs to.
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa', 'pc']);
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1', 'pc'));

  // The role's other actions and the person's other roles are untouched: Mạnh still sees everything.
  expect(await visible(as.manh!)).toEqual(idsOf(docs, 'pa', 'pa1', 'pb', 'pc'));
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
});

test('an unlimited source of the same role makes it unlimited; taking it away limits it again', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids, docs } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  const read = await json<{
    data: { users: { id: string }[]; units: { id: string }[] };
  }>(await as.quan!.fetch('/erp/permissions/roles/acct/assignments'));
  const users = read.data.users.map((user) => user.id);
  // Phòng B gets the role too: Lan, a member, now holds it without limit.
  const withUnit = await as.quan!.fetch(
    '/erp/permissions/roles/acct/assignments',
    send({ users, units: ['pb'], heads: false, deputies: false }, 'PUT'),
  );
  expect(withUnit.status).toBe(200);
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1', 'pb'));
  // The direct assignment kept its units through the replacement.
  expect(
    (await setUnits(as.quan!, 'acct', ids.lan!, ['pa'])).units.map(
      (unit) => unit.id,
    ),
  ).toEqual(['pa']);

  const effective = await json<{
    data: {
      roles: { key: string; via: { kind: string }[]; unitLimit: unknown }[];
    };
  }>(await as.quan!.fetch(`/erp/permissions/users/${ids.lan}/effective`));
  const role = effective.data.roles.find((item) => item.key === 'acct')!;
  expect(role.via.map((item) => item.kind).sort()).toEqual(['direct', 'unit']);
  expect(role.unitLimit).toBeNull();

  const back = await as.quan!.fetch(
    '/erp/permissions/roles/acct/assignments',
    send({ users, units: [], heads: false, deputies: false }, 'PUT'),
  );
  expect(back.status).toBe(200);
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1'));
});

test('when every unit written is turned off the role gives no document, never every unit', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids, docs } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  expect(
    (await admin.fetch('/org/units/pa/active', send({ active: false }, 'PUT')))
      .status,
  ).toBe(204);
  try {
    expect(await visible(as.lan!)).toEqual([]);
    const limit = await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
    expect(limit.units).toEqual([
      { id: 'pa', title: 'Phòng A', active: false },
    ]);
  } finally {
    expect(
      (await admin.fetch('/org/units/pa/active', send({ active: true }, 'PUT')))
        .status,
    ).toBe(204);
  }
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1'));
});

test('"Quyền thực tế" and "Kiểm tra một chứng từ" name the units', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  const effective = await json<{
    data: {
      roles: {
        key: string;
        via: { kind: string; units?: { id: string }[] }[];
        unitLimit: { id: string; title: string }[] | null;
      }[];
    };
  }>(await as.quan!.fetch(`/erp/permissions/users/${ids.lan}/effective`));
  const role = effective.data.roles.find((item) => item.key === 'acct')!;
  expect(role.via).toEqual([
    {
      kind: 'direct',
      units: [{ id: 'pa', title: 'Phòng A', active: true }],
    },
  ]);
  expect(role.unitLimit).toEqual([
    { id: 'pa', title: 'Phòng A', active: true },
  ]);

  const check = async (number: string) => {
    const response = await as.quan!.fetch(
      `/erp/permissions/users/${ids.lan}/check?number=${number}`,
    );
    expect(response.status).toBe(200);
    return (
      await json<{
        data: {
          view: { allowed: boolean; reasons: unknown[]; denial?: string };
        };
      }>(response)
    ).data;
  };
  const below = await check('B-PA1');
  expect(below.view.allowed).toBe(true);
  expect(below.view.reasons[0]).toEqual({
    kind: 'scope',
    scope: 'erp.unit',
    roles: ['acct'],
    unitId: 'pa1',
    unitTitle: 'Tổ A1',
    at: [
      {
        role: 'acct',
        units: [{ id: 'pa', title: 'Phòng A', active: true }],
      },
    ],
  });
  // Lan is a member of Phòng B, but the role is held at Phòng A only.
  expect((await check('B-PB')).view).toMatchObject({
    allowed: false,
    denial: 'OUT_OF_SCOPE',
  });
});

test('the permission trail keeps the units before and after, on the person and the role', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa', 'pc']);
  const rows = await database
    .connection()
    .query.selectFrom('auditEvents')
    .select(['action', 'objectType', 'objectId', 'changes'])
    .where('action', '=', 'permission.assign')
    .where('objectId', '=', ids.lan!)
    .execute<{ objectType: string; changes: unknown }>();
  const text = JSON.stringify(rows.map((row) => row.changes));
  expect(text).toContain(
    '"units":{"from":[{"id":"pa","title":"Phòng A"}],"to":[{"id":"pa","title":"Phòng A"},{"id":"pc","title":"Phòng C"}]}',
  );
  expect(rows.every((row) => row.objectType === 'user')).toBe(true);
  const byRole = await json<{ data: { changes: unknown }[] }>(
    await as.quan!.fetch('/erp/permissions/log?role=acct'),
  );
  expect(JSON.stringify(byRole.data)).toContain('"id":"pc"');
  // Setting the same units again writes nothing.
  const before = rows.length;
  await setUnits(as.quan!, 'acct', ids.lan!, ['pc', 'pa']);
  const after = await database
    .connection()
    .query.selectFrom('auditEvents')
    .select(['id'])
    .where('action', '=', 'permission.assign')
    .where('objectId', '=', ids.lan!)
    .execute();
  expect(after.length).toBe(before);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
});

test('a unit written on an assignment is in use and cannot be deleted', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  expect(
    (await admin.fetch('/org/units', send({ id: 'pz', title: 'Phòng Z' })))
      .status,
  ).toBe(201);
  const check = async () =>
    (
      await json<{ data: { deletable: boolean; reasons: string[] }[] }>(
        await admin.fetch(
          '/org/units/deletionCheck',
          send({ unitIds: ['pz'] }),
        ),
      )
    ).data[0]!;
  expect(await check()).toMatchObject({ deletable: true });
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa', 'pz']);
  expect(await check()).toMatchObject({
    deletable: false,
    reasons: ['HAS_ROLE_ASSIGNMENTS'],
  });
  const refused = await admin.fetch('/org/units/pz', send(undefined, 'DELETE'));
  expect(refused.status).toBe(400);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  expect(await check()).toMatchObject({ deletable: true });
});

test('a direct assignment revoked and given again elsewhere starts without its old units', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids, docs } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  const authz = app.container.resolve(authorizationToken);
  const row = (await authz.permissionSets.listAssignments('acct')).find(
    (item) => item.subject.type === 'user' && item.subject.id === ids.lan,
  )!;
  // The plugin's own API, as its administration or the Users plugin would: our rows are not touched.
  await authz.permissionSets.revoke(row.id);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await authz.permissionSets.assign({
    permissionSet: 'acct',
    subject: { type: 'user', id: ids.lan! },
  });
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1', 'pb'));
  const read = await json<{ data: { units: unknown[] } }>(
    await as.quan!.fetch(`/erp/permissions/roles/acct/users/${ids.lan}`),
  );
  expect(read.data.units).toEqual([]);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
});

type Knex = {
  on(event: 'query', listener: (query: { sql: string }) => void): void;
  off(event: 'query', listener: (query: { sql: string }) => void): void;
};

/** The statements of one request: the fewest of three, so a plugin cache expiring once does not count. */
async function statements(
  connection: DatabaseConnection,
  work: () => Promise<Response>,
): Promise<number> {
  const knex = await connection.client<Knex>();
  let best = Number.POSITIVE_INFINITY;
  for (let run = 0; run < 3; run += 1) {
    let count = 0;
    const listener = () => {
      count += 1;
    };
    knex.on('query', listener);
    const response = await work();
    knex.off('query', listener);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
    best = Math.min(best, count);
  }
  return best;
}

test('the statements of a list do not grow with the number of roles held at units', async ({
  app,
  testApp,
  database,
  connection,
}) => {
  const { as, ids, docs } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  const list = () => as.lan!.fetch('/documents/B/records?limit=20');
  const one = await statements(connection, list);
  for (let index = 2; index <= 5; index += 1) {
    const key = `acct${index}`;
    const created = await json<{ data: { revision: string } }>(
      await as.quan!.fetch(
        '/erp/permissions/roles',
        send({ key, title: `Kế toán ${index}` }),
      ),
    );
    expect(
      (
        await as.quan!.fetch(
          `/erp/permissions/roles/${key}`,
          send(
            {
              expectedRevision: created.data.revision,
              matrix: unitMatrix('erp.unit'),
            },
            'PUT',
          ),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await as.quan!.fetch(
          `/erp/permissions/roles/${key}/users`,
          send({ add: [{ userId: ids.lan!, units: ['pc'] }] }),
        )
      ).status,
    ).toBe(200);
  }
  const five = await statements(connection, list);
  expect(five).toBe(one);
  // And the four extra roles, each at Phòng C, add Phòng C.
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1', 'pc'));
  for (let index = 2; index <= 5; index += 1)
    expect(
      (
        await as.quan!.fetch(
          `/erp/permissions/roles/acct${index}?removeAssignments=true`,
          send(undefined, 'DELETE'),
        )
      ).status,
    ).toBe(204);
});

test('"Ai thực sự nhận" lists each person once with every way, and the role list counts people', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  const set = await as.quan!.fetch(
    '/erp/permissions/roles/acct/assignments',
    send(
      { users: [ids.lan!], units: ['pb'], heads: false, deputies: false },
      'PUT',
    ),
  );
  expect(set.status).toBe(200);
  const assignments = (
    await json<{
      data: {
        users: { id: string; units: { id: string }[] }[];
        recipients: { userId: string; via: { kind: string }[] }[];
        recipientCount: number;
        unitScoped: boolean;
        unrestricted: boolean;
      };
    }>(set)
  ).data;
  expect(assignments.users).toEqual([
    expect.objectContaining({
      id: ids.lan,
      units: [{ id: 'pa', title: 'Phòng A', active: true }],
    }),
  ]);
  expect(assignments).toMatchObject({
    recipientCount: 2,
    unitScoped: true,
    unrestricted: false,
  });

  const page = await as.quan!.fetch(
    '/erp/permissions/roles/acct/recipients?pageSize=1',
  );
  expect(page.status).toBe(200);
  const first = (
    await json<{
      data: {
        items: { userId: string; via: { kind: string }[] }[];
        total: number;
      };
    }>(page)
  ).data;
  expect(first.total).toBe(2);
  expect(first.items).toHaveLength(1);
  const lan = await json<{
    data: { items: { userId: string; via: { kind: string }[] }[] };
  }>(await as.quan!.fetch('/erp/permissions/roles/acct/recipients?search=LAN'));
  expect(lan.data.items).toHaveLength(1);
  expect(lan.data.items[0]!.via.map((item) => item.kind)).toEqual([
    'direct',
    'unit',
  ]);

  // Two assignment rows, two people (Lan directly and through Phòng B, Mạnh through Phòng B).
  const roles = await json<{
    data: { key: string; assignments: number; recipientCount: number }[];
  }>(await as.quan!.fetch('/erp/permissions/roles'));
  expect(roles.data.find((role) => role.key === 'acct')).toMatchObject({
    assignments: 2,
    recipientCount: 2,
  });
  await as.quan!.fetch(
    '/erp/permissions/roles/acct/assignments',
    send(
      { users: [ids.lan!], units: [], heads: false, deputies: false },
      'PUT',
    ),
  );
});

test('"Mọi người đã đăng nhập": everyone may read it, only a system administrator turns it on or off', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as } = await world(app, testApp, database);
  const read = await json<{
    data: { enabled: boolean; recipientCount: number; editable: boolean };
  }>(await as.quan!.fetch('/erp/permissions/roles/acct/everyone'));
  expect(read.data).toMatchObject({ enabled: false, editable: false });
  expect(read.data.recipientCount).toBeGreaterThanOrEqual(5);

  const refused = await as.quan!.fetch(
    '/erp/permissions/roles/acct/everyone',
    send({ enabled: true }, 'PUT'),
  );
  expect(refused.status).toBe(403);
  expect(
    (await json<{ error: { reason: string } }>(refused)).error.reason,
  ).toBe('ROLE_PROTECTED');

  const on = await admin.fetch(
    '/erp/permissions/roles/acct/everyone',
    send({ enabled: true }, 'PUT'),
  );
  expect(on.status).toBe(200);
  expect((await json<{ data: { enabled: boolean } }>(on)).data).toMatchObject({
    enabled: true,
    editable: true,
  });
  const listed = await json<{
    data: { everyone: boolean; recipientCount: number };
  }>(await as.quan!.fetch('/erp/permissions/roles/acct/assignments'));
  expect(listed.data.everyone).toBe(true);
  expect(listed.data.recipientCount).toBe(read.data.recipientCount);
  const off = await admin.fetch(
    '/erp/permissions/roles/acct/everyone',
    send({ enabled: false }, 'PUT'),
  );
  expect((await json<{ data: { enabled: boolean } }>(off)).data.enabled).toBe(
    false,
  );
  // Never on a role that skips every check; never for anyone but a system administrator.
  expect(
    (
      await admin.fetch(
        '/erp/permissions/roles/root/everyone',
        send({ enabled: true }, 'PUT'),
      )
    ).status,
  ).toBe(403);
  const trail = await database
    .connection()
    .query.selectFrom('auditEvents')
    .select(['action'])
    .where('objectType', '=', 'role')
    .where('objectId', '=', 'acct')
    .where('action', 'in', ['permission.assign', 'permission.unassign'])
    .execute<{ action: string }>();
  expect(trail.map((row) => row.action)).toEqual(
    expect.arrayContaining(['permission.assign', 'permission.unassign']),
  );
});

test('a role that skips every check is given only by a system administrator, and never at units', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const refused = await as.quan!.fetch(
    '/erp/permissions/roles/root/users',
    send({ add: [ids.binh!] }),
  );
  expect(refused.status).toBe(403);
  expect(
    (await json<{ error: { reason: string } }>(refused)).error.reason,
  ).toBe('ROLE_PROTECTED');
  const units = await admin.fetch(
    `/erp/permissions/roles/root/users/${ids.binh}`,
    send({ units: ['pa'] }, 'PUT'),
  );
  expect(units.status).toBe(400);
  expect((await json<{ error: { reason: string } }>(units)).error.reason).toBe(
    'UNITS_NOT_ALLOWED',
  );
});

test("a copied role names itself, so the source role's units never apply to it", async ({
  app,
  testApp,
  database,
}) => {
  const { as } = await world(app, testApp, database);
  const copy = await as.quan!.fetch(
    '/erp/permissions/roles',
    send({ key: 'acctCopy', title: 'Kế toán (bản sao)', copyFrom: 'acct' }),
  );
  expect(copy.status).toBe(201);
  const stored = await app.container
    .resolve(authorizationToken)
    .permissionSets.get('acctCopy');
  expect(JSON.stringify(stored?.grants)).toContain('"role":"acctCopy"');
  expect(JSON.stringify(stored?.grants)).not.toContain('"role":"acct"');
  expect(
    (
      await as.quan!.fetch(
        '/erp/permissions/roles/acctCopy',
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
});

test('the work steps sending work to a unit, for its "Nhận việc" tab', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as } = await world(app, testApp, database);
  const empty = await as.oanh!.fetch('/work/units/pa/steps');
  expect(empty.status).toBe(200);
  expect((await json<{ data: unknown[] }>(empty)).data).toEqual([]);
  const saved = await admin.fetch(
    '/work/steps/A.b',
    send(
      {
        enabled: true,
        targetRule: 'fixed',
        targetUnitId: 'pa',
        expectedVersion: 0,
      },
      'PUT',
    ),
  );
  expect(saved.status).toBe(200);
  const steps = await json<{
    data: {
      id: string;
      sourceType: string;
      targetType: string;
      targetUnitIntake: string;
    }[];
  }>(await as.oanh!.fetch('/work/units/pa/steps'));
  expect(steps.data).toEqual([
    expect.objectContaining({
      id: 'A.b',
      sourceType: 'A',
      targetType: 'B',
      targetUnitIntake: 'dispatch',
    }),
  ]);
  expect(
    (
      await json<{ data: unknown[] }>(
        await as.oanh!.fetch('/work/units/pb/steps'),
      )
    ).data,
  ).toEqual([]);
  expect((await as.oanh!.fetch('/work/units/nope/steps')).status).toBe(404);
  // Switched off, it no longer sends anything there.
  expect(
    (
      await admin.fetch(
        '/work/steps/A.b',
        send(
          {
            enabled: false,
            targetRule: 'fixed',
            targetUnitId: 'pa',
            expectedVersion: 1,
          },
          'PUT',
        ),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await json<{ data: unknown[] }>(
        await as.oanh!.fetch('/work/units/pa/steps'),
      )
    ).data,
  ).toEqual([]);
});

test('every new route needs a session and its permission', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const routes: [string, string, unknown?][] = [
    ['/erp/permissions/roles/acct/users', 'POST', { add: [ids.binh] }],
    [`/erp/permissions/roles/acct/users/${ids.lan}`, 'GET'],
    [`/erp/permissions/roles/acct/users/${ids.lan}`, 'PUT', { units: [] }],
    [`/erp/permissions/roles/acct/users/${ids.lan}`, 'DELETE'],
    ['/erp/permissions/roles/acct/recipients', 'GET'],
    ['/erp/permissions/roles/acct/everyone', 'GET'],
    ['/erp/permissions/roles/acct/everyone', 'PUT', { enabled: true }],
    ['/erp/permissions/units/pa/roles', 'GET'],
    ['/work/units/pa/steps', 'GET'],
  ];
  for (const [path, method, body] of routes) {
    const init = method === 'GET' ? {} : send(body, method);
    expect({
      path,
      method,
      status: (await testApp.request(path, init)).status,
    }).toEqual({ path, method, status: 401 });
    expect({
      path,
      method,
      status: (await as.binh!.fetch(path, init)).status,
    }).toEqual({ path, method, status: 403 });
  }
  // The Organisation view alone reads the roles a unit holds, and offers nothing to give.
  const unitRoles = await as.oanh!.fetch('/erp/permissions/units/pa/roles');
  expect(unitRoles.status).toBe(200);
  expect(
    (await json<{ data: { assignable: unknown[] } }>(unitRoles)).data
      .assignable,
  ).toEqual([]);
  // The Organisation view does not open the role pages.
  expect(
    (await as.oanh!.fetch('/erp/permissions/roles/acct/recipients')).status,
  ).toBe(403);
  // Taking a role from one person is idempotent.
  const removed = await as.quan!.fetch(
    `/erp/permissions/roles/acct/users/${ids.binh}`,
    send(undefined, 'DELETE'),
  );
  expect(removed.status).toBe(200);
  expect(
    (await json<{ data: { assigned: boolean } }>(removed)).data.assigned,
  ).toBe(false);
});

/** A role made through the page's API, saved with `matrix`, and its revision after. */
async function makeRole(session: Session, key: string, scope = 'erp.unit') {
  const created = await json<{ data: { revision: string } }>(
    await session.fetch(
      '/erp/permissions/roles',
      send({ key, title: `Vai trò ${key}` }),
    ),
  );
  const saved = await session.fetch(
    `/erp/permissions/roles/${key}`,
    send(
      { expectedRevision: created.data.revision, matrix: unitMatrix(scope) },
      'PUT',
    ),
  );
  expect(saved.status).toBe(200);
  return (await json<{ data: { revision: string } }>(saved)).data.revision;
}

/** The role's grants saved through the authorization plugin's own API, with "Cùng đơn vị" naming no role. */
async function savePlain(app: Application, key: string) {
  const sets = app.container.resolve(authorizationToken).permissionSets;
  const set = (await sets.get(key))!;
  const plain = JSON.parse(
    JSON.stringify(set.grants).replaceAll(
      `{"type":"recordAccess","key":"erp.unit","params":{"role":"${key}"}}`,
      '"erp.unit"',
    ),
  ) as never;
  await sets.update(
    key,
    { key, title: set.title, grants: plain },
    set.revision,
  );
  expect(JSON.stringify((await sets.get(key))!.grants)).not.toContain(
    '"params"',
  );
}

test('replacing holders keeps every kind left out, and refuses a stale read with expectedRevision', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  await setUnits(as.quan!, 'acct', ids.binh!, ['pb']);
  type Read = {
    data: {
      revision: string;
      heads: boolean;
      users: { id: string; units: { id: string }[] }[];
    };
  };
  const stale = (
    await json<Read>(
      await as.quan!.fetch('/erp/permissions/roles/acct/assignments'),
    )
  ).data;
  // Someone else takes the role from Bình meanwhile.
  expect(
    (
      await as.quan!.fetch(
        `/erp/permissions/roles/acct/users/${ids.binh}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(200);
  // The stale tab turns on "Mọi trưởng" alone: Bình is not given the role back, Lan keeps Phòng A.
  const heads = await as.quan!.fetch(
    '/erp/permissions/roles/acct/assignments',
    send({ heads: true }, 'PUT'),
  );
  expect(heads.status).toBe(200);
  const after = (await json<Read>(heads)).data;
  expect(after.heads).toBe(true);
  expect(
    after.users.map((user) => [user.id, user.units.map((unit) => unit.id)]),
  ).toEqual([[ids.lan, ['pa']]]);
  expect(after.revision).not.toBe(stale.revision);
  // With the revision it read, the stale tab is refused instead.
  const refused = await as.quan!.fetch(
    '/erp/permissions/roles/acct/assignments',
    send({ heads: false, expectedRevision: stale.revision }, 'PUT'),
  );
  expect(refused.status).toBe(409);
  expect(
    (await json<{ error: { reason: string } }>(refused)).error.reason,
  ).toBe('ASSIGNMENTS_CHANGED');
  // A plain id of someone who holds it at units keeps the units.
  const kept = await as.quan!.fetch(
    '/erp/permissions/roles/acct/assignments',
    send(
      {
        users: [ids.lan!],
        heads: false,
        expectedRevision: after.revision,
      },
      'PUT',
    ),
  );
  expect(kept.status).toBe(200);
  expect((await json<Read>(kept)).data.users[0]!.units).toEqual([
    { id: 'pa', title: 'Phòng A', active: true },
  ]);
});

test('only a system administrator changes the roles of a system administrator, on every role route', async ({
  app,
  testApp,
  database,
}) => {
  const { admin, as, ids } = await world(app, testApp, database);
  const root = await app.container
    .resolve(authorizationToken)
    .permissionSets.listAssignments('root');
  const adminId = root.find((row) => row.subject.type === 'user')!.subject.id;
  const reason = async (response: Response) => {
    expect(response.status).toBe(403);
    return (await json<{ error: { reason: string } }>(response)).error.reason;
  };
  expect(
    await reason(
      await as.quan!.fetch(
        '/erp/permissions/roles/acct/users',
        send({ add: [adminId] }),
      ),
    ),
  ).toBe('PROTECTED_ACCOUNT');
  expect(
    await reason(
      await as.quan!.fetch(
        `/erp/permissions/roles/acct/users/${adminId}`,
        send({ units: ['pa'] }, 'PUT'),
      ),
    ),
  ).toBe('PROTECTED_ACCOUNT');
  expect(
    await reason(
      await as.quan!.fetch(
        '/erp/permissions/roles/acct/assignments',
        send({ users: [ids.lan!, adminId] }, 'PUT'),
      ),
    ),
  ).toBe('PROTECTED_ACCOUNT');
  // Given by a system administrator, it is not taken by anyone else either.
  expect(
    (
      await admin.fetch(
        `/erp/permissions/roles/acct/users/${adminId}`,
        send({ units: [] }, 'PUT'),
      )
    ).status,
  ).toBe(200);
  expect(
    await reason(
      await as.quan!.fetch(
        `/erp/permissions/roles/acct/users/${adminId}`,
        send(undefined, 'DELETE'),
      ),
    ),
  ).toBe('PROTECTED_ACCOUNT');
  expect(
    await reason(
      await as.quan!.fetch(
        '/erp/permissions/roles/acct/assignments',
        send({ users: [ids.lan!] }, 'PUT'),
      ),
    ),
  ).toBe('PROTECTED_ACCOUNT');
  expect(
    (
      await admin.fetch(
        `/erp/permissions/roles/acct/users/${adminId}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(200);
});

test('a "Cùng đơn vị" saved through the plugin names no role: lists, the profile and the check all count it unlimited', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids, docs } = await world(app, testApp, database);
  await makeRole(as.quan!, 'acctPlain');
  await setUnits(as.quan!, 'acctPlain', ids.lan!, ['pa']);
  // Saved again through the plugin's PATCH /api/authorization/permissionSets/:key, which knows nothing of roles.
  await savePlain(app, 'acctPlain');
  // The resolver applies no limit to it: Lan, in Phòng A and Phòng B, sees Phòng B again.
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1', 'pb'));
  const effective = await json<{
    data: {
      roles: {
        key: string;
        via: { kind: string; units?: unknown[] }[];
        unitLimit: unknown;
      }[];
    };
  }>(await as.quan!.fetch(`/erp/permissions/users/${ids.lan}/effective`));
  const plain = effective.data.roles.find((role) => role.key === 'acctPlain')!;
  expect(plain.unitLimit).toBeNull();
  expect(plain.via[0]!.units).toHaveLength(1);
  const check = await json<{
    data: { view: { allowed: boolean; reasons: unknown[] } };
  }>(
    await as.quan!.fetch(`/erp/permissions/users/${ids.lan}/check?number=B-PB`),
  );
  expect(check.data.view.allowed).toBe(true);
  expect(check.data.view.reasons[0]).toMatchObject({
    scope: 'erp.unit',
    roles: ['acctPlain'],
    unitId: 'pb',
    at: [],
  });
  expect(
    (
      await as.quan!.fetch(
        '/erp/permissions/roles/acctPlain?removeAssignments=true',
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
  expect(await visible(as.lan!)).toEqual(idsOf(docs, 'pa', 'pa1'));
});

test("saving one person's units at once from two tabs writes one after the other, never a server error", async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const answers = await Promise.all(
    [['pa'], ['pc'], ['pa', 'pc'], ['pb']].map((units) =>
      as.quan!.fetch(
        `/erp/permissions/roles/acct/users/${ids.binh}`,
        send({ units }, 'PUT'),
      ),
    ),
  );
  expect(answers.map((response) => response.status)).toEqual([
    200, 200, 200, 200,
  ]);
  const rows = await database
    .connection()
    .query.selectFrom('erpRoleUnitLimits')
    .select(['unitId'])
    .where('permissionSet', '=', 'acct')
    .where('userId', '=', ids.binh!)
    .execute<{ unitId: string }>();
  expect(rows.length).toBeGreaterThan(0);
  expect(
    (
      await as.quan!.fetch(
        `/erp/permissions/roles/acct/users/${ids.binh}`,
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(200);
});

test('adding from a list read before another save never widens a holding to every unit', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  type Answer = {
    data: {
      users: { id: string; units: { id: string }[] }[];
      alreadyHeld: string[];
    };
  };
  const unitsOf = (answer: Answer, userId: string) =>
    answer.data.users
      .find((user) => user.id === userId)
      ?.units.map((unit) => unit.id);
  const lanRows = async () => {
    const response = await as.quan!.fetch(
      '/erp/permissions/log?role=acct&kind=recipients&pageSize=200',
    );
    expect(response.status).toBe(200);
    return (await json<{ data: { objectId: string }[] }>(response)).data.filter(
      (row) => row.objectId === ids.lan,
    ).length;
  };
  // Someone gives Lan the role at Phòng A after the page read a list without her; the page then adds her and Bình.
  await setUnits(as.quan!, 'acct', ids.lan!, ['pa']);
  const before = await lanRows();
  const added = await as.quan!.fetch(
    '/erp/permissions/roles/acct/users',
    send({
      add: [
        { userId: ids.lan!, units: [] },
        { userId: ids.binh!, units: [] },
      ],
    }),
  );
  expect(added.status).toBe(200);
  const answer = await json<Answer>(added);
  // Lan keeps Phòng A and is named as already holding it; only Bình is new, at every unit.
  expect(answer.data.alreadyHeld).toEqual([ids.lan]);
  expect(unitsOf(answer, ids.lan!)).toEqual(['pa']);
  expect(unitsOf(answer, ids.binh!)).toEqual([]);
  // Nothing changed for Lan, so no trail row names her.
  expect(await lanRows()).toBe(before);

  // At the same moment from two tabs: whichever comes first, Lan ends at Phòng C, never at every unit.
  await as.quan!.fetch(
    `/erp/permissions/roles/acct/users/${ids.lan}`,
    send(undefined, 'DELETE'),
  );
  const both = await Promise.all([
    as.quan!.fetch(
      `/erp/permissions/roles/acct/users/${ids.lan}`,
      send({ units: ['pc'] }, 'PUT'),
    ),
    as.quan!.fetch(
      '/erp/permissions/roles/acct/users',
      send({ add: [{ userId: ids.lan!, units: [] }] }),
    ),
  ]);
  expect(both.map((response) => response.status)).toEqual([200, 200]);
  const read = await json<Answer>(
    await as.quan!.fetch('/erp/permissions/roles/acct/assignments'),
  );
  expect(unitsOf(read, ids.lan!)).toEqual(['pc']);
});

test('a matrix draft opened before the first units still saves; a real change meanwhile still conflicts', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  await makeRole(as.quan!, 'acctDraft');
  await savePlain(app, 'acctDraft');
  const opened = (
    await json<{ data: { revision: string } }>(
      await as.quan!.fetch('/erp/permissions/roles/acctDraft'),
    )
  ).data.revision;
  // Writing the first units names the role in its grants: a new revision with the same matrix.
  await setUnits(as.quan!, 'acctDraft', ids.binh!, ['pa']);
  const named = await app.container
    .resolve(authorizationToken)
    .permissionSets.get('acctDraft');
  expect(named!.revision).not.toBe(opened);
  expect(JSON.stringify(named!.grants)).toContain('"role":"acctDraft"');
  const save = (expectedRevision: string) =>
    as.quan!.fetch(
      '/erp/permissions/roles/acctDraft',
      send({ expectedRevision, matrix: unitMatrix('erp.all') }, 'PUT'),
    );
  expect((await save(opened)).status).toBe(200);
  // That save is a real change: the same draft revision now conflicts.
  const conflict = await save(opened);
  expect(conflict.status).toBe(409);
  expect(
    (await json<{ error: { reason: string } }>(conflict)).error.reason,
  ).toBe('ROLE_CONFLICT');
  expect(
    (
      await as.quan!.fetch(
        '/erp/permissions/roles/acctDraft?removeAssignments=true',
        send(undefined, 'DELETE'),
      )
    ).status,
  ).toBe(204);
  const rebinds = await database
    .connection()
    .query.selectFrom('erpRoleRebinds')
    .select(['permissionSet'])
    .where('permissionSet', '=', 'acctDraft')
    .execute();
  expect(rebinds).toEqual([]);
});

test('"Ai thực sự nhận" shows and searches addresses only to those who may read accounts', async ({
  app,
  testApp,
  database,
}) => {
  const { as, ids } = await world(app, testApp, database);
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'rolesViewer',
    grants: [
      {
        resource: { type: 'settings', id: 'authorization.permission-sets' },
        actions: [{ action: 'read' }],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'rolesViewer',
    subject: { type: 'user', id: ids.oanh! },
  });
  type Page = {
    data: { items: { userId: string; email?: string | null }[] };
  };
  const full = await json<Page>(
    await as.quan!.fetch('/erp/permissions/roles/acct/recipients'),
  );
  const lan = full.data.items.find((item) => item.userId === ids.lan)!;
  expect(lan.email).toMatch(/@example\.test$/u);
  const viewer = await as.oanh!.fetch('/erp/permissions/roles/acct/recipients');
  expect(viewer.status).toBe(200);
  const items = (await json<Page>(viewer)).data.items;
  expect(items.length).toBe(full.data.items.length);
  expect(items.every((item) => !('email' in item))).toBe(true);
  // Searching an address answers nothing to them, so it cannot be guessed either; the name still finds Lan.
  const byAddress = await json<Page>(
    await as.oanh!.fetch(
      `/erp/permissions/roles/acct/recipients?search=${encodeURIComponent(lan.email!.split('@')[0]!)}`,
    ),
  );
  expect(byAddress.data.items).toEqual([]);
  const byName = await json<Page>(
    await as.oanh!.fetch('/erp/permissions/roles/acct/recipients?search=lan'),
  );
  expect(byName.data.items.map((item) => item.userId)).toEqual([ids.lan]);
});
