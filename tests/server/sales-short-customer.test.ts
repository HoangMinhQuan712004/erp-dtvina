// @vitest-environment node
import { randomUUID } from 'node:crypto';

import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { createAppTest } from '@nocobase/app-testing/server';
import { databaseManagerToken } from '@nocobase/db';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  create,
  send as plainSend,
  type Session,
} from './accounting-fx-world.js';

/**
 * The short customer form (`fullEntry` off, chủ dự án 2026-12-22): a tax code another customer has is said, and an empty
 * credit limit box names the limit the approval check will use.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    features: {
      disabled: ['accounting', 'foreignCurrency', 'fullEntry', 'purchasing'],
      accountingRegime: 'TT99',
    },
  },
});

async function stranger(
  testApp: Parameters<typeof signIn>[0],
  admin: Session,
): Promise<Session> {
  const username = `s${randomUUID().replaceAll('-', '').slice(0, 8)}`;
  const password = 'Member-test-123!';
  const made = await call(
    admin,
    '/users',
    plainSend({
      name: username,
      username,
      email: `${username}@example.test`,
      password,
    }),
  );
  expect(made.status).toBe(201);
  return signIn(testApp, { username, password });
}

test('the reminder finds the same tax code, only for who may see customers, with Mua hàng off', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const id = await create(admin, 'customer', {
    name: `Khách ${randomUUID().slice(0, 8)}`,
    taxId: '0309-876 543',
  });
  const path = '/sales/customers/taxMatches?taxId=0309876543';
  const found = await call(admin, path);
  expect(found.status).toBe(200);
  const ids = (body: unknown) => (body as { id: string }[]).map((x) => x.id);
  expect(ids(found.body.data)).toContain(id);
  const own = await call(admin, `${path}&exclude=${id}`);
  expect(ids(own.body.data)).not.toContain(id);
  expect((await anonymous(testApp, path)).status).toBe(401);
  const member = await stranger(testApp, admin);
  expect((await call(member, path)).status).toBe(403);
  expect((await call(member, '/sales/customers/creditDefault')).status).toBe(
    403,
  );
  expect(
    (await anonymous(testApp, '/sales/customers/creditDefault')).status,
  ).toBe(401);
});

test('an empty limit box names the group’s limit, else the company’s, else none', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const group = await create(admin, 'customerGroup', {
    name: `Nhóm ${randomUUID().slice(0, 8)}`,
  });
  const plain = await create(admin, 'customerGroup', {
    name: `Nhóm ${randomUUID().slice(0, 8)}`,
  });
  const db = app.container.resolve(databaseManagerToken).connection();
  const limit = async (of?: string): Promise<unknown> =>
    (
      (
        await call(
          admin,
          `/sales/customers/creditDefault${of ? `?group=${of}` : ''}`,
        )
      ).body.data as unknown as { limit: unknown }
    ).limit;
  expect(await limit(group)).toBeNull();
  await db.query
    .updateTable('companies')
    .set({ creditLimit: 70_000_000 })
    .where('id', '=', 'main')
    .execute();
  expect([await limit(), await limit(group)]).toEqual([70_000_000, 70_000_000]);
  await db.query
    .insertInto('customerGroupCreditLimits')
    .values({
      id: randomUUID(),
      documentId: group,
      sort: 0,
      creditLimit: 50_000_000,
    })
    .execute();
  expect([await limit(group), await limit(plain)]).toEqual([
    50_000_000, 70_000_000,
  ]);
});
