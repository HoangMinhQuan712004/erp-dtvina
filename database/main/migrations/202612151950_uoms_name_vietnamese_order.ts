import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The Đơn vị tính list sorts by name (owner 2026-12-15). The PostgreSQL of the deployment runs on Alpine, where the
 * database collation `en_US.utf8` orders by byte: "Cuộn" came before "Cái", "Đôi" after every other letter, and the
 * lower-case symbols (cm, kg) after all the capitalised counting units. The ICU collation `vi-x-icu` sorts as a
 * Vietnamese reader expects (Bao, Cái, cm, Cuộn, Dây, Đôi, Hộp, kg) and is deterministic, so equality and the indexes
 * behave as before. PostgreSQL only, and only when the server was built with ICU; SQLite keeps its own order.
 * `down` returns the column to the database default.
 */
const COLLATION = 'vi-x-icu';

async function setCollation(knex: Knex, collate: string): Promise<void> {
  if (!(await knex.schema.hasTable('uoms'))) return;
  const found = await knex.raw<{ rows: unknown[] }>('SELECT 1 FROM pg_collation WHERE collname = ?', [collate]);
  if (!found.rows.length) return;
  await knex.raw(`ALTER TABLE uoms ALTER COLUMN name TYPE varchar(255) COLLATE "${collate}"`);
}

const migration: MigrationDefinition = defineMigration({
  name: '202612151950_uoms_name_vietnamese_order',
  async up({ connection }) {
    if (connection.dialect !== 'postgres') return;
    await setCollation(await connection.client<Knex>(), COLLATION);
  },
  async down({ connection }) {
    if (connection.dialect !== 'postgres') return;
    await setCollation(await connection.client<Knex>(), 'default');
  },
});
export default migration;
