// @vitest-environment node
import { expect, vi } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  addMembers,
  holder,
  json,
  ORG_UPDATE,
  person,
  reasonOf,
  send,
  units,
  type Session,
} from './org-fixture.js';

/** Nobody gives a right they do not hold, on any route that writes rights or gives roles. */
vi.setConfig({ testTimeout: 300_000 });

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    notification: { channels: { inbox: { type: 'in-app' } } },
  },
});

const ROLE_ADMIN = [
  {
    resource: { type: 'settings', id: 'authorization.permission-sets' },
    actions: ['read', 'create', 'update', 'delete', 'assign'],
  },
  { resource: { type: 'user', id: '*' }, actions: ['assign-role'] },
];
const USER_ADMIN = [
  {
    resource: { type: 'user', id: '*' },
    actions: [
      'read',
      'create',
      'update',
      'invite',
      'assign-role',
      'reset-password',
    ],
  },
];
const BOSS = [
  {
    resource: { type: 'settings', id: 'audit.events' },
    actions: [{ action: 'read' }, { action: 'export' }],
  },
];

/** Rights of no administration row: a role an administrator puts on a unit reaches whoever is placed there. */
const WORKER = [
  {
    resource: { type: 'settings', id: 'sales.settings' },
    actions: [{ action: 'read' }],
  },
];

const refused = async (response: Response, label: string) => {
  const reason = response.status === 403 ? await reasonOf(response) : '';
  expect({ label, status: response.status, reason }).toEqual({
    label,
    status: 403,
    reason: 'ROLE_PROTECTED',
  });
};
const done = (response: Response, label: string) =>
  expect({ label, ok: response.status < 300 }).toEqual({ label, ok: true });

/** The role the limited people must not reach; the tests of one file share the database. */
const boss = async (admin: Session) => {
  const response = await admin.fetch(
    '/authorization/permissionSets',
    send({ key: 'boss', title: 'Boss', grants: BOSS }),
  );
  if (response.status !== 409) done(response, 'admin creates the role');
};

test('who only has Roles gives nothing they do not hold', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await boss(admin);
  const me = await holder(app, testApp, admin, 'Roles', ROLE_ADMIN);
  const other = await person(admin, 'Other');
  const me_ = me.person.id;
  done(
    await me.fetch(
      '/erp/permissions/roles',
      send({ key: 'mine', title: 'Mine' }),
    ),
    'creates an empty role',
  );
  await refused(
    await me.fetch(
      '/erp/permissions/roles',
      send({ key: 'copy', title: 'Copy', copyFrom: 'boss' }),
    ),
    'copy',
  );
  const read = async (key: string) =>
    (
      await json<{ data: { revision: string; matrix: unknown } }>(
        await admin.fetch(`/erp/permissions/roles/${key}`),
      )
    ).data;
  await refused(
    await me.fetch(
      '/erp/permissions/roles/mine',
      send(
        {
          expectedRevision: (await read('mine')).revision,
          matrix: (await read('boss')).matrix,
        },
        'PUT',
      ),
    ),
    'matrix',
  );
  await refused(
    await me.fetch(
      '/erp/permissions/roles/boss/assignments',
      send({ users: [me_] }, 'PUT'),
    ),
    'assignments',
  );
  await refused(
    await me.fetch(
      '/erp/permissions/roles/boss/users',
      send({ add: [other.id] }),
    ),
    'users',
  );
  await refused(
    await me.fetch(
      `/erp/permissions/roles/boss/users/${me_}`,
      send({ units: [] }, 'PUT'),
    ),
    'one user',
  );
  await refused(
    await me.fetch(
      '/authorization/permissionSets',
      send({ key: 'raw', grants: BOSS }),
    ),
    'plugin create',
  );
  await refused(
    await me.fetch(
      '/authorization/permissionSets/mine',
      send({ grants: BOSS }, 'PATCH'),
    ),
    'plugin update',
  );
  await refused(
    await me.fetch(
      '/authorization/permissionSets/boss/assignments',
      send({ subject: { type: 'user', id: me_ } }),
    ),
    'plugin assign',
  );
  await refused(
    await me.fetch(
      '/authorization/permissionSets/root/assignments',
      send({ subject: { type: 'user', id: me_ } }),
    ),
    'root',
  );
  // The administrator does all of it.
  done(
    await admin.fetch(
      '/erp/permissions/roles/boss/users',
      send({ add: [other.id] }),
    ),
    'admin gives',
  );
  done(
    await admin.fetch(
      '/erp/permissions/roles/mine',
      send(
        {
          expectedRevision: (await read('mine')).revision,
          matrix: (await read('boss')).matrix,
        },
        'PUT',
      ),
    ),
    'admin saves',
  );
});

test('who only has Users gives no role they do not hold', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await boss(admin);
  const me = await holder(app, testApp, admin, 'Users', USER_ADMIN);
  const other = await person(admin, 'Other');
  const scopes = { roleScopes: { app: ['member', 'boss'] } };
  for (const id of [me.person.id, other.id]) {
    await refused(
      await me.fetch(
        `/users/${id}/roleScopes/app`,
        send({ value: ['member', 'boss'] }, 'PUT'),
      ),
      'plugin scope',
    );
    await refused(
      await me.fetch(`/erp/users/${id}`, send(scopes, 'PATCH')),
      'app update',
    );
    await refused(
      await me.fetch(`/users/${id}`, send(scopes, 'PATCH')),
      'plugin update',
    );
  }
  const account = {
    name: 'New',
    username: 'newboss',
    email: 'newboss@example.test',
    password: 'Member-test-123!',
    ...scopes,
  };
  await refused(await me.fetch('/users', send(account)), 'plugin create');
  await refused(await me.fetch('/erp/users', send(account)), 'app create');
  await refused(
    await me.fetch(
      '/users/invitations',
      send({ emails: ['invited@example.test'], ...scopes }),
    ),
    'invitation',
  );
  // An ordinary account: password and address may be set, and its sessions end.
  const session = await signIn(testApp, {
    username: other.username,
    password: 'Member-test-123!',
  });
  done(
    await me.fetch(
      `/users/${other.id}/resetPassword`,
      send({ password: 'Other-test-456!' }),
    ),
    'reset an ordinary account',
  );
  expect((await session.fetch('/org/grid')).status).toBe(401);
  // Not one that holds administration the caller lacks.
  const rich = await person(admin, 'Rich');
  done(
    await admin.fetch(
      `/users/${rich.id}/roleScopes/app`,
      send({ value: ['member', 'boss'] }, 'PUT'),
    ),
    'admin makes a rich account',
  );
  await refused(
    await me.fetch(
      `/users/${rich.id}/resetPassword`,
      send({ password: 'Other-test-456!' }),
    ),
    'reset',
  );
  await refused(
    await me.fetch(
      `/erp/users/${rich.id}`,
      send({ email: 'taken-over@example.test' }, 'PATCH'),
    ),
    'email',
  );
  await refused(
    await me.fetch(
      `/users/${rich.id}`,
      send({ email: 'taken-over@example.test' }, 'PATCH'),
    ),
    'plugin email',
  );
  // What they hold themselves they still give.
  done(
    await me.fetch(
      `/users/${other.id}/roleScopes/app`,
      send({ value: ['member'] }, 'PUT'),
    ),
    'member',
  );
  done(
    await admin.fetch(
      `/users/${other.id}/roleScopes/app`,
      send({ value: ['member', 'boss'] }, 'PUT'),
    ),
    'admin gives',
  );
});

test('who only has Organization gives nobody the role of a unit or seat', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  await boss(admin);
  const me = await holder(app, testApp, admin, 'Org', [ORG_UPDATE]);
  const other = await person(admin, 'Other');
  const me_ = me.person.id;
  await units(admin, [
    { id: 'rich', title: 'Rich' },
    { id: 'plain', title: 'Plain' },
    { id: 'seat', title: 'Seat' },
  ]);
  done(
    await admin.fetch(
      '/erp/permissions/roles/boss/assignments',
      send({ units: ['rich'], heads: true }, 'PUT'),
    ),
    'admin gives the unit and the heads the role',
  );
  await refused(
    await me.fetch('/org/units/rich/members', send({ userIds: [me_] })),
    'join',
  );
  await refused(
    await me.fetch(
      `/org/users/${other.id}/units`,
      send({ units: [{ unitId: 'rich' }] }, 'PUT'),
    ),
    'set units',
  );
  await refused(
    await me.fetch('/org/units/seat', send({ headId: me_ }, 'PATCH')),
    'head',
  );
  await refused(
    await me.fetch(
      '/org/units',
      send({ id: 'under', title: 'Under', parentId: 'rich', headId: me_ }),
    ),
    'new unit',
  );
  await addMembers(me, 'plain', [me_]);
  await refused(
    await me.fetch(
      '/org/units/plain/move',
      send({ targetId: 'rich', position: 'into' }),
    ),
    'move',
  );
  await refused(
    await me.fetch(
      '/org/units/plain/members/transfer',
      send({ userIds: [me_], targetId: 'rich' }),
    ),
    'transfer',
  );
  const grid = await json<{ data: { version: number } }>(
    await me.fetch('/org/grid'),
  );
  await refused(
    await me.fetch(
      '/org/grid',
      send(
        {
          version: grid.data.version,
          units: [{ unitId: 'rich', add: [other.id] }],
        },
        'PUT',
      ),
    ),
    'grid',
  );
  // Nothing was written by the refused requests.
  const rich = await json<{ data: unknown[] }>(
    await admin.fetch('/org/units/rich/members'),
  );
  expect(rich.data).toHaveLength(0);
  // A role of no administration row: others may be placed, oneself may not, and the trail says who received it.
  done(
    await admin.fetch(
      '/authorization/permissionSets',
      send({ key: 'worker', title: 'Worker', grants: WORKER }),
    ),
    'worker role',
  );
  done(
    await admin.fetch(
      '/erp/permissions/roles/worker/assignments',
      send({ units: ['seat'] }, 'PUT'),
    ),
    'on a unit',
  );
  await refused(
    await me.fetch('/org/units/seat/members', send({ userIds: [me_] })),
    'oneself',
  );
  await refused(
    await me.fetch('/org/units/seat', send({ headId: me_ }, 'PATCH')),
    'head of a unit that carries a role',
  );
  await refused(
    await me.fetch('/org/units/seat', send({ deputyIds: [me_] }, 'PATCH')),
    'deputy of a unit that carries a role',
  );
  await addMembers(me, 'seat', [other.id]);
  const trail = await (
    await admin.fetch(`/erp/permissions/log?userId=${other.id}`)
  ).text();
  expect(trail).toContain('roleGained');
  expect(trail).toContain('Seat: Worker');
  // The administrator does it.
  await addMembers(admin, 'rich', [me_]);
});
