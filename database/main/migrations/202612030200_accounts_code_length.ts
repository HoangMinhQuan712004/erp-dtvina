import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The code of an account is `<account number> - <name>` (chart-load.ts), and the Thông tư 99 chart has names of 94
 * characters, so a code reached 100, the length every catalog's `code` column was created with
 * (`202611271000_accounting_setup`). SQLite does not enforce a length and let it pass; PostgreSQL refused the whole chart
 * ("value too long for type character varying(100)"), found when the Docker staging environment on PostgreSQL loaded the
 * chart for the first time. The column is widened to hold a number (up to 140) and a name (up to 255). Self-contained.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612030200_accounts_code_length',
  async up({ builder }) {
    await builder.alterCollection('accounts', (c) => {
      c.alterField('code', { type: 'string', length: 400 });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accounts', (c) => {
      c.alterField('code', { type: 'string', length: 100 });
    });
  },
});
export default migration;
