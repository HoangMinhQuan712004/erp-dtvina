import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Cache stamps (docs/design/perf-database.md, section 4): one row per in-memory cache whose `version` the database
 * raises whenever the data behind that cache changes, so a process checks its copy with one read by primary key instead
 * of an aggregate over the whole table.
 *
 * - `erpCacheStamps(key, version)`, primary key `key`.
 * - Key `users`: the user directory (`server/users/directory.ts`). Triggers on the Authentication plugin's `user` table
 *   raise it after an INSERT, a DELETE, or an UPDATE of a column the directory holds (`id`, `name`, `username`,
 *   `email`, `kind`, `disabled_at`, `deleted_at`); on PostgreSQL also after a TRUNCATE. The raise runs inside the
 *   writing statement's transaction, so the new version becomes visible exactly when the change does.
 * - PostgreSQL: one statement-level trigger and its plpgsql function, both in the `user` table's schema and named with
 *   it (an isolated test schema need not be on the search path of every session). SQLite: three row-level triggers
 *   (SQLite has no statement-level ones).
 * - Other dialects get the table but no trigger and no `users` row; the directory then keeps its aggregate stamp
 *   (measure and add triggers when one of them is used). So does a database without the `user` table (an application
 *   started without the Authentication plugin).
 *
 * Written out here, never imported: the tables may change after this migration.
 */
const STAMPS_TABLE = 'erp_cache_stamps';
const USER_TABLE = 'user';
const USER_COLUMNS = [
  'id',
  'name',
  'username',
  'email',
  'kind',
  'disabled_at',
  'deleted_at',
] as const;
const PG_FUNCTION = 'erp_users_stamp_bump';
const PG_TRIGGER = 'erp_users_stamp';
const SQLITE_TRIGGERS = [
  'erp_users_stamp_insert',
  'erp_users_stamp_update',
  'erp_users_stamp_delete',
] as const;

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The schema of the `user` table this connection sees through its search path (PostgreSQL). */
async function userSchema(knex: Knex): Promise<string> {
  const found = await knex.raw<{ rows: { schema: string }[] }>(
    `SELECT n.nspname AS schema FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = to_regclass('"user"')`,
  );
  const schema = found.rows[0]?.schema;
  if (!schema)
    throw new Error('The user table must exist before this migration.');
  return schema;
}

const migration: MigrationDefinition = defineMigration({
  name: '202611231200_create_cache_stamps',
  async up({ builder, connection }) {
    await builder.createCollection('erpCacheStamps', (c) => {
      c.string('key', { length: 64 }).notNull();
      c.integer('version').notNull().defaultTo(0);
      c.primary('key', { name: 'pk_erp_cache_stamps' });
    });
    const knex = await connection.client<Knex>();
    // An application without the Authentication plugin has no `user` table and no directory to stamp.
    if (!(await knex.schema.hasTable(USER_TABLE))) return;
    const watched: string[] = [];
    for (const column of USER_COLUMNS)
      if (await knex.schema.hasColumn(USER_TABLE, column))
        watched.push(quote(column));
    if (connection.dialect === 'postgres') {
      const schema = quote(await userSchema(knex));
      const stamps = `${schema}.${quote(STAMPS_TABLE)}`;
      await knex.raw(
        `INSERT INTO ${stamps} ("key", "version") VALUES ('users', 0)`,
      );
      await knex.raw(
        `CREATE FUNCTION ${schema}.${PG_FUNCTION}() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE ${stamps} SET "version" = "version" + 1 WHERE "key" = 'users';
  RETURN NULL;
END
$$`,
      );
      await knex.raw(
        `CREATE TRIGGER ${PG_TRIGGER} AFTER INSERT OR UPDATE OF ${watched.join(', ')} OR DELETE OR TRUNCATE ON ${schema}.${quote(USER_TABLE)} FOR EACH STATEMENT EXECUTE FUNCTION ${schema}.${PG_FUNCTION}()`,
      );
    } else if (connection.dialect === 'sqlite') {
      const table = quote(USER_TABLE);
      const bump = `UPDATE ${quote(STAMPS_TABLE)} SET "version" = "version" + 1 WHERE "key" = 'users';`;
      await knex.raw(
        `INSERT INTO ${quote(STAMPS_TABLE)} ("key", "version") VALUES ('users', 0)`,
      );
      await knex.raw(
        `CREATE TRIGGER ${SQLITE_TRIGGERS[0]} AFTER INSERT ON ${table} BEGIN ${bump} END`,
      );
      await knex.raw(
        `CREATE TRIGGER ${SQLITE_TRIGGERS[1]} AFTER UPDATE OF ${watched.join(', ')} ON ${table} BEGIN ${bump} END`,
      );
      await knex.raw(
        `CREATE TRIGGER ${SQLITE_TRIGGERS[2]} AFTER DELETE ON ${table} BEGIN ${bump} END`,
      );
    }
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    if (connection.dialect === 'postgres') {
      if (await knex.schema.hasTable(USER_TABLE)) {
        const schema = quote(await userSchema(knex));
        await knex.raw(
          `DROP TRIGGER IF EXISTS ${PG_TRIGGER} ON ${schema}.${quote(USER_TABLE)}`,
        );
        await knex.raw(`DROP FUNCTION IF EXISTS ${schema}.${PG_FUNCTION}()`);
      }
    } else if (connection.dialect === 'sqlite')
      for (const trigger of SQLITE_TRIGGERS)
        await knex.raw(`DROP TRIGGER IF EXISTS ${trigger}`);
    await builder.dropCollection('erpCacheStamps');
  },
});

export default migration;
