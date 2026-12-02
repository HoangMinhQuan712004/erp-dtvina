import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Never signed in" on the Users page asks, for every person, whether an audit row exists with this actor, the action
 * `auth.signIn` and the result `success`. The older indexes lead with the action (`ix_audit_events_action`: action,
 * result, occurredAt) or with the actor and the time (`ix_audit_events_actor`), so each person's probe read every sign-in
 * of the whole system, or every row of that person: 750 ms on SQLite with 28 000 rows and 48 people (the count of the
 * Users header). Led by the actor and then the action and the result, the probe is one index entry; `occurredAt` ends it
 * so the "last sign-in" read (`max(occurredAt)` per actor) is covered too.
 * The older indexes stay: filters and sorts of the audit list use them.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612020300_audit_actor_action_index',
  async up({ builder }) {
    await builder.alterCollection('auditEvents', (c) => {
      c.index(['actorId', 'action', 'result', 'occurredAt'], {
        name: 'ix_audit_events_actor_action',
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('auditEvents', (c) => {
      c.dropIndex('ix_audit_events_actor_action');
    });
  },
});
export default migration;
