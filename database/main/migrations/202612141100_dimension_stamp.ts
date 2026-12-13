import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The cache stamp of the accounting dimensions (`erp_cache_stamps`, key `dimensions`; created by
 * `202611231200_create_cache_stamps`). Every server process holds the dimensions as cells on the voucher types
 * (`server/accounting/dimension-schema.ts`, `syncDimensionFields`) and used to re-read the dimension table and every
 * voucher table's fields once a second, on a user's request, to learn that another process had added or removed one.
 * That cost 250 to 400 ms of blocked event loop with 18 dimensions. With this stamp a request reads one row by primary key
 * and syncs only when the number moved.
 *
 * - The number rises in the transaction that writes a dimension row (INSERT, DELETE, or an UPDATE of `fieldname`, `name`
 *   or `active`), at COMMIT on PostgreSQL (a `DEFERRABLE INITIALLY DEFERRED` constraint trigger, once per transaction: a
 *   transaction-local setting marks it), so a reader never sees the new number with the old rows. The columns the
 *   dimension adds to the voucher tables are altered in that same transaction (`addDimensionColumns`), so they become
 *   visible together with the number. A statement trigger covers TRUNCATE.
 * - SQLite: three row triggers (one writer at a time, so no waiting).
 * - Other dialects get the row but no trigger; the process then keeps the once-a-second read.
 * - Same shape as the `users` stamp of the migration above; written out here, never imported.
 */
const STAMPS_TABLE = 'erp_cache_stamps';
const TABLE = 'accounting_dimensions';
const COLUMNS = ['fieldname', 'name', 'active'] as const;
const PG_FUNCTION = 'erp_dimensions_stamp_bump';
const PG_TRIGGER = 'erp_dimensions_stamp';
const PG_TRUNCATE_TRIGGER = 'erp_dimensions_stamp_truncate';
const SQLITE_TRIGGERS = [
  'erp_dimensions_stamp_insert',
  'erp_dimensions_stamp_update',
  'erp_dimensions_stamp_delete',
] as const;

const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;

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
  name: '202612141100_dimension_stamp',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    if (!(await knex.schema.hasTable(TABLE))) return;
    if (connection.dialect === 'postgres') {
      const schema = quote(await schemaOf(knex, STAMPS_TABLE));
      const stamps = `${schema}.${quote(STAMPS_TABLE)}`;
      const table = `${quote(await schemaOf(knex, TABLE))}.${quote(TABLE)}`;
      const fn = `${schema}.${PG_FUNCTION}`;
      const columns = COLUMNS.map((column) => `'${column}'`).join(', ');
      await knex.raw(
        `INSERT INTO ${stamps} ("key", "version") VALUES ('dimensions', 0) ON CONFLICT ("key") DO NOTHING`,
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
  IF current_setting('erp.dimensions_stamped', true) = 'on' THEN
    RETURN NULL;
  END IF;
  PERFORM set_config('erp.dimensions_stamped', 'on', true);
  UPDATE ${stamps} SET "version" = "version" + 1 WHERE "key" = 'dimensions';
  RETURN NULL;
END
$$`,
      );
      await knex.raw(
        `CREATE CONSTRAINT TRIGGER ${PG_TRIGGER} AFTER INSERT OR UPDATE OR DELETE ON ${table} DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
      );
      await knex.raw(
        `CREATE TRIGGER ${PG_TRUNCATE_TRIGGER} AFTER TRUNCATE ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION ${fn}()`,
      );
    } else if (connection.dialect === 'sqlite') {
      const watched = COLUMNS.map(quote).join(', ');
      const table = quote(TABLE);
      const bump = `UPDATE ${quote(STAMPS_TABLE)} SET "version" = "version" + 1 WHERE "key" = 'dimensions';`;
      await knex.raw(
        `INSERT OR IGNORE INTO ${quote(STAMPS_TABLE)} ("key", "version") VALUES ('dimensions', 0)`,
      );
      await knex.raw(
        `CREATE TRIGGER ${SQLITE_TRIGGERS[0]} AFTER INSERT ON ${table} BEGIN ${bump} END`,
      );
      await knex.raw(
        `CREATE TRIGGER ${SQLITE_TRIGGERS[1]} AFTER UPDATE OF ${watched} ON ${table} BEGIN ${bump} END`,
      );
      await knex.raw(
        `CREATE TRIGGER ${SQLITE_TRIGGERS[2]} AFTER DELETE ON ${table} BEGIN ${bump} END`,
      );
    }
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    if (connection.dialect === 'postgres') {
      if (await knex.schema.hasTable(TABLE)) {
        const table = `${quote(await schemaOf(knex, TABLE))}.${quote(TABLE)}`;
        await knex.raw(`DROP TRIGGER IF EXISTS ${PG_TRIGGER} ON ${table}`);
        await knex.raw(
          `DROP TRIGGER IF EXISTS ${PG_TRUNCATE_TRIGGER} ON ${table}`,
        );
      }
      const schema = quote(await schemaOf(knex, STAMPS_TABLE));
      await knex.raw(`DROP FUNCTION IF EXISTS ${schema}.${PG_FUNCTION}()`);
    } else if (connection.dialect === 'sqlite')
      for (const trigger of SQLITE_TRIGGERS)
        await knex.raw(`DROP TRIGGER IF EXISTS ${trigger}`);
    await knex(STAMPS_TABLE).where({ key: 'dimensions' }).delete();
  },
});

export default migration;
