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

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * `GET /api/documents`: the types the caller may view, whatever the record scope (owner decision 2026-11-25), so the
 * browser can open a catalog page for a role that views only its own records.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
type Session = Awaited<ReturnType<typeof signIn>>;
interface World {
  admin: Session;
  personal: Session;
  all: Session;
  nobody: Session;
}
let built: Promise<World> | undefined;
function world(app: Application, testApp: Parameters<typeof signIn>[0]) {
  built ??= (async () => {
    const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
    const authz = app.container.resolve(authorizationToken);
    const grant = (key: string, id: string, scope: string) =>
      authz.permissionSets.create({
        key,
        grants: [
          {
            resource: { type: 'composite', id },
            actions: [
              {
                action: 'view',
                policy: { type: 'composite', scopes: { records: scope } },
              },
              { action: 'create', policy: { type: 'composite', scopes: {} } },
            ],
          },
        ],
      } as never);
    await grant('viewPersonal', 'doc.item', 'erp.personal');
    await grant('viewAll', 'doc.uom', 'erp.all');
    const person = async (name: string, role?: string) => {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const response = await admin.fetch('/users', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost',
          'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
        },
        body: JSON.stringify({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      });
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
      personal: await person('personal', 'viewPersonal'),
      all: await person('all', 'viewAll'),
      nobody: await person('nobody'),
    };
  })();
  return built;
}
const listed = async (session: Session) => {
  const response = await session.fetch('/documents');
  expect(response.status).toBe(200);
  const { data } = (await response.json()) as {
    data: { key: string; actions: string[] }[];
  };
  return new Map(data.map((type) => [type.key, type.actions]));
};

test('refuses a caller who is not signed in', async ({ app, testApp }) => {
  await world(app, testApp);
  const response = await testApp.request('/documents');
  expect(response.status).toBe(401);
});

test('lists nothing for a person without a role', async ({ app, testApp }) => {
  const { nobody } = await world(app, testApp);
  expect((await listed(nobody)).size).toBe(0);
});

test('lists a type a person views only for their own records, with what they may do', async ({
  app,
  testApp,
}) => {
  const { personal } = await world(app, testApp);
  const types = await listed(personal);
  expect([...types.keys()]).toEqual(['item']);
  expect(types.get('item')).toEqual(['view', 'create']);
});

test('lists a type viewed with full scope, and no other', async ({
  app,
  testApp,
}) => {
  const { all } = await world(app, testApp);
  expect([...(await listed(all)).keys()]).toEqual(['uom']);
});

test('lists every type for an administrator', async ({ app, testApp }) => {
  const { admin } = await world(app, testApp);
  const types = await listed(admin);
  for (const key of ['uom', 'itemGroup', 'warehouse', 'item', 'customer'])
    expect(types.get(key)).toContain('view');
});
