// @vitest-environment node
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  signIn,
  DEFAULT_ADMIN_CREDENTIALS,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { auditServiceToken } from '../../server/audit/service.js';
import { createStandaloneServer } from '../../server/standalone.js';

/**
 * Role assignments made outside Phân quyền (the user form's roles, the plugin's assignment routes used by the
 * Organisation unit Roles tab) still reach the permission trail (design.md D29, permissions.md mục 7).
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

test('assignments through the user form and the plugin routes leave permission trail rows', async ({
  app,
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const sets = app.container.resolve(authorizationToken).permissionSets;
  await sets.create({ key: 'reader', grants: [] });
  const trail = async () =>
    (
      await app.container
        .resolve(auditServiceToken)
        .list({ actionPrefix: 'permission.' }, async () => true)
    ).data;

  const created = await admin.fetch(
    '/users',
    send({
      name: 'Lan',
      username: 'lantrail',
      email: 'lantrail@example.test',
      password: 'Member-test-123!',
      roleScopes: { app: ['reader'] },
    }),
  );
  expect(created.status).toBe(201);
  const userId = ((await created.json()) as { data: { id: string } }).data.id;
  expect(await trail()).toContainEqual(
    expect.objectContaining({
      action: 'permission.userRoles',
      objectType: 'user',
      objectId: userId,
      // What changed is spelled out, so the person's and the role's history can say it (UX review F20).
      changes: {
        details: {
          roleScopes: { app: ['reader'] },
          added: ['reader'],
          removed: [],
        },
      },
    }),
  );

  const replaced = await admin.fetch(
    `/users/${userId}/roleScopes/app`,
    send({ value: ['member'] }, 'PUT'),
  );
  expect(replaced.status).toBeLessThan(300);
  const userRoles = (await trail()).filter(
    (row) => row.action === 'permission.userRoles',
  );
  expect(userRoles).toHaveLength(2);
  expect(userRoles).toContainEqual(
    expect.objectContaining({
      changes: {
        details: {
          roleScopes: { app: ['member'] },
          added: ['member'],
          removed: ['reader'],
        },
      },
    }),
  );

  const assigned = await admin.fetch(
    '/authorization/permissionSets/reader/assignments',
    send({ subject: { type: 'org.unit', id: 'p1' } }),
  );
  expect(assigned.status).toBeLessThan(300);
  expect(await trail()).toContainEqual(
    expect.objectContaining({
      action: 'permission.assign',
      objectType: 'role',
      objectId: 'reader',
      changes: {
        details: {
          role: 'reader',
          subject: { type: 'org.unit', id: 'p1' },
        },
      },
    }),
  );

  const assignment = (await sets.listAssignments('reader')).find(
    (row) => row.subject.type === 'org.unit',
  );
  expect(assignment).toBeDefined();
  const revoked = await admin.fetch(
    `/authorization/permissionSets/reader/assignments/${assignment!.id}`,
    send(undefined, 'DELETE'),
  );
  expect(revoked.status).toBeLessThan(300);
  expect(await trail()).toContainEqual(
    expect.objectContaining({
      action: 'permission.unassign',
      objectType: 'role',
      objectId: 'reader',
    }),
  );
  // A refused write leaves no trail row.
  const before = (await trail()).length;
  const refused = await admin.fetch(
    '/authorization/permissionSets/nosuchrole/assignments',
    send({ subject: { type: 'user', id: userId } }),
  );
  expect(refused.status).toBeGreaterThanOrEqual(400);
  expect(await trail()).toHaveLength(before);
});
