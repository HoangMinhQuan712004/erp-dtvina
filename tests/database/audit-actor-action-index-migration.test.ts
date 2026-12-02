import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

// The app's migrations before this one read tables of these plugins (a stored notice), so they are sources too.
const plugin = (name: string): MigrationSource => ({
  packageName: `@nocobase/${name}`,
  directory: path.resolve(
    import.meta.dirname,
    `../../node_modules/@nocobase/${name}/dist/database/migrations`,
  ),
});
const sources: readonly MigrationSource[] = [
  plugin('app-plugin-authorization'),
  plugin('app-plugin-notification'),
  plugin('app-plugin-notification-in-app'),
  {
    packageName: 'audit-actor-action-index-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// "Never signed in" probes the audit trail once per person: actor, action, result as one index entry.
describeMigration('202612020300_audit_actor_action_index', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('auditEvents').toHaveIndex([
      'actorId',
      'action',
      'result',
      'occurredAt',
    ]);
  },
  down: async ({ expectCollection }) => {
    await expectCollection('auditEvents').not.toHaveIndex([
      'actorId',
      'action',
      'result',
      'occurredAt',
    ]);
  },
});
