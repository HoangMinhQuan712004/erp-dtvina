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
import { registerFakeTypes } from './documents-fixture.js';

/**
 * `GET|PUT /api/erp/permissions/moduleAccess` (roles-page-ui.md, mục 7): one module on every role, read and saved in
 * one request. Signed in, signed out, without the permission, a conflict naming the roles, the matrix rules, every
 * other grant kept, and the trail.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const send = (body: unknown, method = 'PUT') => ({
  method,
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
type Session = Awaited<ReturnType<typeof signIn>>;
const PASSWORD = 'Member-test-123!';
const PATH = '/erp/permissions/moduleAccess';
const LOG = { type: 'settings', id: 'erp.permissionLog' };

interface Row {
  key: string;
  revision: string;
  recipientCount: number;
  unrestricted: boolean;
  editable: boolean;
  access: {
    actions: string[];
    scope?: string | null;
    groups?: Record<string, string>;
  };
}
interface View {
  module: unknown;
  roles: Row[];
}

let built: Promise<{ quan: Session; binh: Session }> | undefined;

/** Quân administers roles; Bình has nothing. Roles r1 and r2 hold B and an administration grant besides. */
function world(
  app: Application,
  testApp: Parameters<typeof signIn>[0],
  database: DatabaseManager,
) {
  built ??= (async () => {
    await registerFakeTypes(app, database);
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const ids: Record<string, string> = {};
    const usernames: Record<string, string> = {};
    for (const name of ['quan', 'binh']) {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch(
        '/users',
        send(
          {
            name,
            username,
            email: `${username}@example.test`,
            password: PASSWORD,
          },
          'POST',
        ),
      );
      expect(response.status).toBe(201);
      ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
      usernames[name] = username;
    }
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: 'roleAdmin',
      grants: [
        {
          resource: { type: 'settings', id: 'authorization.permission-sets' },
          actions: ['read', 'update'].map((action) => ({ action })),
        },
      ] as never,
    });
    await authz.permissionSets.assign({
      permissionSet: 'roleAdmin',
      subject: { type: 'user', id: ids.quan! },
    });
    for (const key of ['r1', 'r2']) {
      const created = await admin.fetch(
        '/erp/permissions/roles',
        send({ key, title: `Role ${key}` }, 'POST'),
      );
      expect(created.status).toBe(201);
      const role = ((await created.json()) as { data: { revision: string } })
        .data;
      const saved = await admin.fetch(
        `/erp/permissions/roles/${key}`,
        send({
          expectedRevision: role.revision,
          matrix: {
            documents: {
              B: { actions: ['view'], scope: 'erp.unit', groups: {} },
            },
            admin: [{ resource: LOG, actions: ['read'] }],
          },
        }),
      );
      expect(saved.status).toBe(200);
    }
    return {
      quan: await signIn(testApp, {
        username: usernames.quan!,
        password: PASSWORD,
      }),
      binh: await signIn(testApp, {
        username: usernames.binh!,
        password: PASSWORD,
      }),
    };
  })();
  return built;
}

async function read(session: Session, query: string): Promise<View> {
  const response = await session.fetch(`${PATH}?${query}`);
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: View }).data;
}
const row = (view: View, key: string) =>
  view.roles.find((role) => role.key === key)!;

test('signed out answers 401 and a person without the Roles permission 403', async ({
  app,
  testApp,
  database,
}) => {
  const { binh } = await world(app, testApp, database);
  const anonymous = await testApp.request(`${PATH}?type=A`);
  expect(anonymous.status).toBe(401);
  const anonymousPut = await testApp.request(
    PATH,
    send({ type: 'A', changes: [] }),
  );
  expect(anonymousPut.status).toBe(401);
  expect((await binh.fetch(`${PATH}?type=A`)).status).toBe(403);
  const denied = await binh.fetch(
    PATH,
    send({
      type: 'A',
      changes: [
        {
          role: 'r1',
          expectedRevision: 'x',
          access: { actions: ['view'], scope: 'erp.all', groups: {} },
        },
      ],
    }),
  );
  expect(denied.status).toBe(403);
});

test('reads one type on every role and saves it on two roles in one request, keeping every other grant', async ({
  app,
  testApp,
  database,
}) => {
  const { quan } = await world(app, testApp, database);
  const before = await read(quan, 'type=A');
  expect(before.module).toEqual({ type: 'A' });
  expect(row(before, 'r1')).toMatchObject({
    access: { actions: [], scope: null, groups: {} },
    editable: true,
    unrestricted: false,
    recipientCount: 0,
  });
  const root = before.roles.find((role) => role.unrestricted);
  if (root) expect(root.editable).toBe(false);

  const saved = await quan.fetch(
    PATH,
    send({
      type: 'A',
      changes: [
        {
          role: 'r1',
          expectedRevision: row(before, 'r1').revision,
          access: {
            actions: ['view', 'create'],
            scope: 'erp.unit',
            groups: { N1: 'view' },
          },
        },
        {
          role: 'r2',
          expectedRevision: row(before, 'r2').revision,
          access: { actions: ['view'], scope: 'erp.all', groups: {} },
        },
      ],
    }),
  );
  expect(saved.status).toBe(200);
  const after = ((await saved.json()) as { data: View }).data;
  expect(row(after, 'r1').access).toEqual({
    actions: ['view', 'create'],
    scope: 'erp.unit',
    groups: { N1: 'view' },
  });
  expect(row(after, 'r2').access).toEqual({
    actions: ['view'],
    scope: 'erp.all',
    groups: {},
  });
  expect(row(after, 'r1').revision).not.toBe(row(before, 'r1').revision);

  // B and the administration grant stay as they were.
  const role = await quan.fetch('/erp/permissions/roles/r1');
  const matrix = (
    (await role.json()) as {
      data: {
        matrix: {
          documents: Record<string, unknown>;
          admin: { resource: unknown; actions: string[] }[];
        };
      };
    }
  ).data.matrix;
  expect(matrix.documents.B).toEqual({
    actions: ['view'],
    scope: 'erp.unit',
    groups: {},
  });
  expect(matrix.admin).toEqual([{ resource: LOG, actions: ['read'] }]);

  // One trail row per role, naming only A.
  const trail = await database
    .connection()
    .query.selectFrom('auditEvents')
    .select(['objectId', 'changes'])
    .where('action', '=', 'permission.roleUpdate')
    .where('objectId', 'in', ['r1', 'r2'])
    .execute<{ objectId: string; changes: unknown }>();
  const rows = trail.filter((item) =>
    JSON.stringify(item.changes).includes('"type":"A"'),
  );
  expect(rows.map((item) => item.objectId).sort()).toEqual(['r1', 'r2']);
  for (const item of rows) {
    expect(JSON.stringify(item.changes)).not.toContain('"type":"B"');
    expect(JSON.stringify(item.changes)).not.toContain('"admin"');
  }
});

test('a stale revision answers 409 naming the role, and nothing is written', async ({
  app,
  testApp,
  database,
}) => {
  const { quan } = await world(app, testApp, database);
  const view = await read(quan, 'type=B');
  const response = await quan.fetch(
    PATH,
    send({
      type: 'B',
      changes: [
        {
          role: 'r1',
          expectedRevision: 'stale-revision',
          access: { actions: [], scope: null, groups: {} },
        },
        {
          role: 'r2',
          expectedRevision: row(view, 'r2').revision,
          access: { actions: [], scope: null, groups: {} },
        },
      ],
    }),
  );
  expect(response.status).toBe(409);
  const body = (await response.json()) as {
    error: { reason: string; metadata?: { roles?: string[] } };
  };
  expect(body.error.reason).toBe('ROLE_CONFLICT');
  expect(body.error.metadata?.roles).toEqual(['r1']);
  const unchanged = await read(quan, 'type=B');
  expect(row(unchanged, 'r2').revision).toBe(row(view, 'r2').revision);
  expect(row(unchanged, 'r2').access.actions).toEqual(['view']);
});

test('access that breaks the matrix rules answers 400 and an unrestricted role 403', async ({
  app,
  testApp,
  database,
}) => {
  const { quan } = await world(app, testApp, database);
  const view = await read(quan, 'type=A');
  const invalid = await quan.fetch(
    PATH,
    send({
      type: 'A',
      changes: [
        {
          role: 'r1',
          expectedRevision: row(view, 'r1').revision,
          access: { actions: ['create', 'duplicate'], scope: null, groups: {} },
        },
      ],
    }),
  );
  expect(invalid.status).toBe(400);
  expect(
    ((await invalid.json()) as { error: { reason: string } }).error.reason,
  ).toBe('MATRIX_INVALID');

  const unknownType = await quan.fetch(`${PATH}?type=Nope`);
  expect(unknownType.status).toBe(400);

  const root = view.roles.find((role) => role.unrestricted);
  expect(root).toBeDefined();
  const protectedRole = await quan.fetch(
    PATH,
    send({
      type: 'A',
      changes: [
        {
          role: root!.key,
          expectedRevision: root!.revision ?? 'none',
          access: { actions: ['view'], scope: 'erp.all', groups: {} },
        },
      ],
    }),
  );
  expect(protectedRole.status).toBe(403);
  expect(
    ((await protectedRole.json()) as { error: { reason: string } }).error
      .reason,
  ).toBe('ROLE_PROTECTED');
});

test('an administration resource is read and saved as its actions', async ({
  app,
  testApp,
  database,
}) => {
  const { quan } = await world(app, testApp, database);
  const query = `resourceType=${LOG.type}&resourceId=${LOG.id}`;
  const view = await read(quan, query);
  expect(view.module).toEqual({ resource: LOG });
  expect(row(view, 'r2').access).toEqual({ actions: ['read'] });
  const saved = await quan.fetch(
    PATH,
    send({
      resource: LOG,
      changes: [
        {
          role: 'r2',
          expectedRevision: row(view, 'r2').revision,
          access: { actions: [] },
        },
      ],
    }),
  );
  expect(saved.status).toBe(200);
  const after = ((await saved.json()) as { data: View }).data;
  expect(row(after, 'r2').access).toEqual({ actions: [] });
  // The document grants of r2 stay.
  const role = await quan.fetch('/erp/permissions/roles/r2');
  const matrix = (
    (await role.json()) as {
      data: { matrix: { documents: Record<string, { actions: string[] }> } };
    }
  ).data.matrix;
  expect(matrix.documents.B!.actions).toEqual(['view']);
});
