// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { createStandaloneServer } from '../../server/standalone.js';
import { registerFakeTypes } from './documents-fixture.js';

/**
 * Names for a list without a directory permission (build-plan.md, phase 6i, server gaps): `refs` on the list and the
 * record, and `GET /api/documents/:type/options/:field` for the person and unit pickers of anyone who may view the type.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const PASSWORD = 'Member-test-123!';
type Refs = { users: Record<string, string>; units: Record<string, string> };

test('lists name people and units, and pickers answer viewers without the directory permissions', async ({
  app,
  testApp,
  database,
}) => {
  await registerFakeTypes(app, database);
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const tag = randomUUID().replaceAll('-', '').slice(0, 6);
  const ids: Record<string, string> = {};
  const usernames: Record<string, string> = {};
  for (const name of ['Lan', 'Tuấn']) {
    const username = `u${randomUUID().replaceAll('-', '').slice(0, 8)}`;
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
    ids[name] = ((await response.json()) as { data: { id: string } }).data.id;
    usernames[name] = username;
  }
  const unit = `r${tag}`;
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: unit, title: `Phòng Rạng ${tag}` }),
      )
    ).status,
  ).toBe(201);
  expect(
    (
      await admin.fetch(
        `/org/units/${unit}/members`,
        send({ userIds: [ids.Lan] }),
      )
    ).status,
  ).toBe(200);
  const authz = app.container.resolve(authorizationToken);
  const all = { type: 'composite', scopes: { records: 'erp.all' } };
  await authz.permissionSets.create({
    key: `refs${tag}`,
    grants: [
      {
        resource: { type: 'composite', id: 'doc.A' },
        actions: [
          { action: 'view', policy: all },
          { action: 'create', policy: { type: 'composite', scopes: {} } },
          { action: 'group.N1.edit', policy: all },
        ],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: `refs${tag}`,
    subject: { type: 'user', id: ids.Lan! },
  });
  const lan = await signIn(testApp, {
    username: usernames.Lan!,
    password: PASSWORD,
  });
  const tuan = await signIn(testApp, {
    username: usernames['Tuấn']!,
    password: PASSWORD,
  });

  // Lan has neither the Users nor the Organisation permission.
  expect((await lan.fetch('/org/units')).status).toBe(403);
  const created = await lan.fetch(
    '/documents/A/records',
    send({ values: { title: 'Có tên', amount: 1, reviewerId: ids['Tuấn'] } }),
  );
  expect(created.status).toBe(201);
  const id = ((await created.json()) as { data: { id: string } }).data.id;

  const list = (await (await lan.fetch('/documents/A/records')).json()) as {
    data: { refs: Refs };
  };
  expect(list.data.refs.users).toEqual({
    [ids.Lan!]: `Lan ${tag}`,
    [ids['Tuấn']!]: `Tuấn ${tag}`,
  });
  expect(list.data.refs.units).toEqual({ [unit]: `Phòng Rạng ${tag}` });
  const one = (await (
    await lan.fetch(`/documents/A/records/${id}`)
  ).json()) as { meta: { refs: Refs } };
  expect(one.meta.refs).toEqual(list.data.refs);

  const options = async (field: string, query: string, session = lan) => {
    const response = await session.fetch(
      `/documents/A/options/${field}?${query}`,
    );
    return {
      status: response.status,
      body: (await response.json()) as {
        data?: Record<string, unknown>[];
        error?: { reason: string };
      },
    };
  };
  // People by name, id and name only, ignoring accents and case like every other person picker (UX review F6).
  const people = await options(
    'ownerId',
    `search=${encodeURIComponent(`Tuấn ${tag}`)}`,
  );
  expect(people.status).toBe(200);
  expect(people.body.data).toEqual([{ id: ids['Tuấn'], name: `Tuấn ${tag}` }]);
  expect(
    (await options('ownerId', `search=${encodeURIComponent(`TUAN ${tag}`)}`))
      .body.data,
  ).toEqual([{ id: ids['Tuấn'], name: `Tuấn ${tag}` }]);
  // Without a search: enabled people by name, id and name only.
  const everyone = (await options('ownerId', '')).body.data ?? [];
  expect(everyone.length).toBeGreaterThanOrEqual(2);
  expect(everyone.every((person) => Object.keys(person).length === 2)).toBe(
    true,
  );
  // A business person field, and the ids a link carries.
  expect(
    (await options('reviewerId', `ids=${ids.Lan},${ids['Tuấn']}`)).body.data,
  ).toHaveLength(2);
  // Units by title without accents, or by id.
  expect(
    (
      await options(
        'unitId',
        `search=${encodeURIComponent(`phong rang ${tag}`)}`,
      )
    ).body.data,
  ).toEqual([{ id: unit, name: `Phòng Rạng ${tag}`, parentId: null }]);
  expect((await options('unitId', `ids=${unit}`)).body.data).toHaveLength(1);
  // Not a person or unit field; a type the caller may not view; signed out.
  const title = await options('title', 'search=x');
  expect([title.status, title.body.error?.reason]).toEqual([
    400,
    'FIELD_NOT_ALLOWED',
  ]);
  expect((await options('ownerId', 'search=x', tuan)).status).toBe(403);
  expect((await testApp.request('/documents/A/options/ownerId')).status).toBe(
    401,
  );
});
