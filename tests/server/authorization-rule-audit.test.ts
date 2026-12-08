import path from 'node:path';

import { authorizationToken } from '@nocobase/app-plugin-authorization';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { auditServiceToken, type AuditEvent } from '@nocobase/audit';
import { defineStandaloneServer } from '@nocobase/app-server/node';
import {
  resolveAppRuntime,
  startApplicationInScope,
} from '@nocobase/app-server/runtime';
import { createTestApp } from '@nocobase/app-testing/server';
import { expect, it } from 'vitest';

import { createApp } from '../../server/app.js';
import appRuntime from '../../server/runtime.js';

// This application registers the restriction rules only; the template also registers the default-access and sharing
// rules plugins, whose entries of this list are left out here (`client/plugins.ts`, `server/plugins.ts`).
const rules = [
  [
    'restrictionRules',
    'restriction-rules',
    'authorizationRestrictionRules',
    'authorizationRestrictionRuleAssignments',
  ],
] as const;

it('audits forwarded restriction-rule writes', async () => {
  const events: AuditEvent[] = [];
  const app = await createTestApp({
    createServer: defineStandaloneServer({
      rootDir: path.resolve(import.meta.dirname, '../..'),
      appRuntime,
      async createServer(scope) {
        const runtime = await resolveAppRuntime(appRuntime, scope);
        const app = createApp(runtime);
        app.container.resolve(auditServiceToken).registerDriver({
          name: 'memory',
          createTransport: () => ({
            write(event) {
              if (
                rules.some(
                  ([, settings]) =>
                    event.resource === `settings:authorization.${settings}`,
                )
              )
                events.push(event);
            },
          }),
        });
        return startApplicationInScope(scope, app);
      },
    }).create,
    config: {
      app: { publicOrigin: 'http://localhost' },
      audit: { enabled: true, transports: { capture: { driver: 'memory' } } },
      auth: { secret: 'test-auth-secret-at-least-32-characters' },
    },
  });
  try {
    const admin = await signIn(app, DEFAULT_ADMIN_CREDENTIALS);
    const connection = app.connection;
    await connection.builder.createCollection('auditExamples', (builder) => {
      builder.string('id').primary();
    });
    app.application.container
      .resolve(authorizationToken)
      .database.collections.add({ name: 'auditExamples' });
    for (const [route, settings, collection, assignmentCollection] of rules) {
      const key = 'audit-rule';
      const resource = `settings:authorization.${settings}`;
      const namespace = `@nocobase/app-plugin-authz-${settings}`;
      const ruleName = {
        restrictionRules: 'restriction rule',
      }[route];
      const url = `/authorization/${route}`;
      const mutation = (method: string, body?: unknown): RequestInit => ({
        method,
        headers: {
          origin: 'http://localhost',
          'content-type': 'application/json',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const create = mutation('POST', {
        key,
        resource: { type: 'database.collection', id: 'auditExamples' },
        actions: [
          { action: 'read', selection: { type: 'records', ids: ['example'] } },
        ],
        ...(assignmentCollection
          ? { subjects: [{ type: 'user', id: admin.user.id }] }
          : {}),
      });
      const countRules = () => connection.repository(collection).count();
      const created = await admin.fetch(url, create);
      if (!created.ok) throw new Error(await created.text());
      expect(created.status).toBe(201);
      expect(await countRules()).toBe(1);
      const updateInput = mutation('PATCH', { key: 'renamed-rule' });
      const update = await admin.fetch(`${url}/${key}`, updateInput);
      expect(update.status).toBe(200);
      const deleteInput = mutation('DELETE');
      const removed = await admin.fetch(`${url}/renamed-rule`, deleteInput);
      expect(removed.status).toBe(204);
      expect(await countRules()).toBe(0);
      expect(
        events.filter(
          (event) => event.resource === resource && event.outcome === 'success',
        ),
      ).toMatchObject([
        {
          action: 'create',
          operationName: `Create a ${ruleName}`,
          operationNameI18n: {
            ns: namespace,
            key: 'audit.operations.createRule',
          },
          status: 201,
          targets: [{ collection, key: undefined }],
        },
        {
          action: 'update',
          operationName: `Edit a ${ruleName}`,
          operationNameI18n: {
            ns: namespace,
            key: 'audit.operations.updateRule',
          },
          status: 200,
          targets: [{ collection, key }],
          source: undefined,
        },
        {
          action: 'delete',
          operationName: `Delete a ${ruleName}`,
          operationNameI18n: {
            ns: namespace,
            key: 'audit.operations.deleteRule',
          },
          status: 204,
          targets: [{ collection, key: 'renamed-rule' }],
        },
      ]);
    }
  } finally {
    await app.close();
  }
});
