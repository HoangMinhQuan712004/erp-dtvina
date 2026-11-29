// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';

/**
 * `GET /api/accounting/homeSummary` (docs/design/accounting-ui.md, "Làm lại 4", "Trang chủ phân hệ"): signed out is 401,
 * an administrator gets every figure, a person with no business role gets none, and a person who may view only sales
 * invoices gets only the sales figures.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});
const KEYS = [
  'overdueSales',
  'draftSales',
  'unallocatedPayments',
  'draftVouchers',
  'purchaseDueSoon',
  'draftPurchase',
];

test('answers each caller with only the figures their roles may view', async ({
  app,
  testApp,
}) => {
  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/accounting/homeSummary`,
    ),
  );
  expect(anonymous.status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const all = await admin.fetch('/accounting/homeSummary');
  expect(all.status).toBe(200);
  const allData = ((await all.json()) as { data: Record<string, unknown> }).data;
  expect(Object.keys(allData).sort()).toEqual([...KEYS].sort());
  for (const value of Object.values(allData)) {
    expect(value).toEqual({
      count: expect.any(Number),
      capped: expect.any(Boolean),
    });
  }

  const ids: Record<string, string> = {};
  const usernames: Record<string, string> = {};
  for (const name of ['nobody', 'seller']) {
    const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    const created = await admin.fetch(
      '/users',
      send({
        name,
        username,
        email: `${username}@example.test`,
        password: PASSWORD,
      }),
    );
    expect(created.status).toBe(201);
    ids[name] = ((await created.json()) as { data: { id: string } }).data.id;
    usernames[name] = username;
  }
  const authz = app.container.resolve(authorizationToken);
  await authz.permissionSets.create({
    key: 'homeSalesOnly',
    grants: [
      {
        resource: { type: 'composite', id: 'doc.salesInvoice' },
        actions: [
          {
            action: 'view',
            policy: { type: 'composite', scopes: { records: 'erp.all' } },
          },
        ],
      },
    ] as never,
  });
  await authz.permissionSets.assign({
    permissionSet: 'homeSalesOnly',
    subject: { type: 'user', id: ids.seller! },
  });

  const nobody = await signIn(testApp, {
    username: usernames.nobody!,
    password: PASSWORD,
  });
  const none = await nobody.fetch('/accounting/homeSummary');
  expect(none.status).toBe(200);
  expect(((await none.json()) as { data: unknown }).data).toEqual({});

  const seller = await signIn(testApp, {
    username: usernames.seller!,
    password: PASSWORD,
  });
  const partial = await seller.fetch('/accounting/homeSummary');
  expect(partial.status).toBe(200);
  const partialData = (
    (await partial.json()) as { data: Record<string, unknown> }
  ).data;
  expect(Object.keys(partialData).sort()).toEqual(
    ['draftSales', 'overdueSales'].sort(),
  );
});
