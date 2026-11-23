import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Cache stamps (docs/design/perf-database.md, section 4): one row per in-memory cache whose `version` the database
 * raises whenever the data behind that cache changes, so a process checks its copy with one read by primary key instead
 * of an aggregate over the whole table.
 *
 * - `erpCacheStamps(key, version)`, primary key `key`.
 * - Key `users`: the user directory (`server/users/directory.ts`). Triggers on the Authentication plugin's `user` table
 *   raise it after an INSERT, a DELETE, or an UPDATE that changes a column the directory holds (`id`, `name`,
 *   `username`, `email`, `kind`, `disabled_at`, `deleted_at`); on PostgreSQL also after a TRUNCATE. The raise is part
 *   of the writing transaction, so the new version becomes visible exactly when the change does: a reader never sees
 *   the new version with the old rows, which would keep the old rows cached under it.
 * - PostgreSQL (reworked before release after review, perf-database.md section 4):
 *   - A row-level constraint trigger, `DEFERRABLE INITIALLY DEFERRED`, so the raise runs at COMMIT. The counter row is
 *     then locked only from the raise to the end of the commit, instead of from a transaction's first write of a
 *     person to its end: user writes no longer queue behind each other's transactions, and two transactions writing
 *     people in opposite orders no longer deadlock on it.
 *   - The function compares the watched columns as `to_jsonb(OLD) -> 'col'` against `to_jsonb(NEW) -> 'col'` instead
 *     of `UPDATE OF <columns>` or a `WHEN` clause, which PostgreSQL records as dependencies on each column: a later
 *     Authentication plugin migration retyping or dropping one would fail. A dropped column is simply absent on both
 *     sides.
 *   - Raised once per transaction: a transaction-local setting `erp.users_stamped` marks it.
 *   - A statement-level trigger covers TRUNCATE, which row triggers never see.
 *   - Not a SEQUENCE: `nextval` is not transactional, so the stamp would change before the writer commits and a
 *     reader in between would cache the old rows under the new stamp until the next change.
 *   - The function lives in the stamps table's schema and names that table with its schema; the triggers name the
 *     function with its schema, and the function pins `search_path`, so a session with another search path (an
 *     isolated test schema, a plugin migration) raises the same counter.
 * - SQLite: three row-level triggers (SQLite has no statement-level or deferred ones). SQLite has one writer at a time,
 *   so the counter row adds no waiting and no deadlock. `UPDATE OF` stays: SQLite rebuilds a table to retype or drop
 *   a column, which drops its triggers without error (see `server/users/directory.ts` for how that is caught).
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
const PG_TRUNCATE_TRIGGER = 'erp_users_stamp_truncate';
const SQLITE_TRIGGERS = [
  'erp_users_stamp_insert',
  'erp_users_stamp_update',
  'erp_users_stamp_delete',
] as const;

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

/** The schema of a table this connection sees through its search path (PostgreSQL). */
async function schemaOf(knex: Knex, table: string): Promise<string> {
  const found = await knex.raw<{ rows: { schema: string }[] }>(
    `SELECT n.nspname AS schema FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = to_regclass(?)`,
    [quote(table)],
  );
  const schema = found.rows[0]?.schema;
  if (!schema) throw new Error(`Table ${table} not found.`);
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
    if (connection.dialect === 'postgres') {
      const schema = quote(await schemaOf(knex, STAMPS_TABLE));
      const stamps = `${schema}.${quote(STAMPS_TABLE)}`;
      const user = `${quote(await schemaOf(knex, USER_TABLE))}.${quote(USER_TABLE)}`;
      const fn = `${schema}.${PG_FUNCTION}`;
      // Column names as SQL string literals; the names are this file's constants.
      const columns = USER_COLUMNS.map((column) => `'${column}'`).join(', ');
      await knex.raw(
        `INSERT INTO ${stamps} ("key", "version") VALUES ('users', 0)`,
      );
      await knex.raw(
        `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NOT EXISTS (
    SELECT 1 FROM unnest(ARRAY[${columns}]) AS watched(name)
    WHERE to_jsonb(OLD) -> watched.name IS DISTINCT FROM to_jsonb(NEW) -> watched.name
  ) THEN
    RETURN NULL;
  END IF;
  IF current_setting('erp.users_stamped', true) = 'on' THEN
    RETURN NULL;
  END IF;
  PERFORM set_config('erp.users_stamped', 'on', true);
  UPDATE ${stamps} SET "version" = "version" + 1 WHERE "key" = 'users';
  RETURN NULL;
END
$$`,
      );
      await knex.raw(
        `CREATE CONSTRAINT TRIGGER ${PG_TRIGGER} AFTER INSERT OR UPDATE OR DELETE ON ${user} DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
      );
      await knex.raw(
        `CREATE TRIGGER ${PG_TRUNCATE_TRIGGER} AFTER TRUNCATE ON ${user} FOR EACH STATEMENT EXECUTE FUNCTION ${fn}()`,
      );
    } else if (connection.dialect === 'sqlite') {
      const watched: string[] = [];
      for (const column of USER_COLUMNS)
        if (await knex.schema.hasColumn(USER_TABLE, column))
          watched.push(quote(column));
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
        const user = `${quote(await schemaOf(knex, USER_TABLE))}.${quote(USER_TABLE)}`;
        await knex.raw(`DROP TRIGGER IF EXISTS ${PG_TRIGGER} ON ${user}`);
        await knex.raw(
          `DROP TRIGGER IF EXISTS ${PG_TRUNCATE_TRIGGER} ON ${user}`,
        );
      }
      const schema = quote(await schemaOf(knex, STAMPS_TABLE));
      await knex.raw(`DROP FUNCTION IF EXISTS ${schema}.${PG_FUNCTION}()`);
    } else if (connection.dialect === 'sqlite')
      for (const trigger of SQLITE_TRIGGERS)
        await knex.raw(`DROP TRIGGER IF EXISTS ${trigger}`);
    await builder.dropCollection('erpCacheStamps');
  },
});

export default migration;
