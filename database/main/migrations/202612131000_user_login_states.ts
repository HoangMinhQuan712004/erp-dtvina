import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `userLoginStates`: what the Xác thực page needs to know about one account's sign-in (xac-thuc/brief-dung.md, đợt 1).
 * One row per account that failed a sign-in or got a password set by an administrator; an account never in trouble has no
 * row.
 * - `failedCount`, `lastFailedAt`: wrong passwords in a row and the last one; a success or an unlock deletes the counters.
 * - `blockedUntil`: the account refuses sign-in until then (null when not locked).
 * - `initialPasswordSetAt`, `initialPasswordSetBy`: an administrator set or created the password and its owner has not
 *   changed it yet; the owner's own change clears them. The row is deleted when nothing is left on it.
 *
 * The counters live in the database, never in memory, so two server processes agree. Written out here, never imported.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612131000_user_login_states',
  async up({ builder }) {
    await builder.createCollection('userLoginStates', (c) => {
      c.string('userId', { length: 64 }).notNull();
      c.integer('failedCount').notNull().defaultTo(0);
      c.datetimeTz('lastFailedAt').nullable();
      c.datetimeTz('blockedUntil').nullable();
      c.datetimeTz('initialPasswordSetAt').nullable();
      c.string('initialPasswordSetBy', { length: 64 }).nullable();
      c.datetimeTz('updatedAt').notNull();
      c.primary(['userId'], { name: 'pk_user_login_states' });
      c.index(['blockedUntil'], { name: 'ix_user_login_states_blocked' });
      c.index(['lastFailedAt'], { name: 'ix_user_login_states_failed' });
      c.index(['initialPasswordSetAt'], {
        name: 'ix_user_login_states_initial',
      });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('userLoginStates');
  },
});

export default migration;
