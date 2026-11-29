import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Indexes the registry expects on the tables of B16 part 1 (`tests/server/documents-indexes.test.ts`): `accountCategories` and
 * `financialReportTemplates` are catalogs, so a list filters by `active` and by `ownerId` (and by the choice columns) and each needs an
 * index that begins with it; the rows of a template the same. The migration
 * `202611292200_accounting_financial_reports` has run on dev, so it stays as it is and this one adds what it left out.
 * Self-contained; `down` drops what `up` made.
 */
const INDEXES: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
  [
    'accountCategories',
    [
      ['active', 'ix_account_categories_active'],
      ['ownerId', 'ix_account_categories_owner'],
    ],
  ],
  [
    'financialReportTemplates',
    [
      ['active', 'ix_financial_report_templates_active'],
      ['ownerId', 'ix_financial_report_templates_owner'],
      ['columnLayout', 'ix_financial_report_templates_layout'],
      ['compareDefault', 'ix_financial_report_templates_compare'],
      ['negativeStyle', 'ix_financial_report_templates_negative'],
    ],
  ],
  [
    'financialReportRows',
    [
      ['dataSource', 'ix_financial_report_rows_source'],
      ['balanceType', 'ix_financial_report_rows_balance'],
      ['fieldtype', 'ix_financial_report_rows_fieldtype'],
    ],
  ],
];

/** PostgreSQL: the catalogs filter by name with "contains" and search by `search_text`: a trigram index each. */
const TRIGRAM_TABLES = ['account_categories', 'financial_report_templates'];

const migration: MigrationDefinition = defineMigration({
  name: '202611292330_accounting_financial_indexes',
  async up({ builder, connection }) {
    for (const [collection, indexes] of INDEXES)
      await builder.alterCollection(collection, (c) => {
        for (const [column, name] of indexes) c.index([column], { name });
      });
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const table of TRIGRAM_TABLES) {
      await knex.raw(
        `CREATE INDEX ix_${table}_name_trgm ON ?? USING gin (lower(??) ${ops})`,
        [table, 'name'],
      );
      await knex.raw(
        `CREATE INDEX ix_${table}_search_text ON ?? USING gin (search_text ${ops})`,
        [table],
      );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const table of [...TRIGRAM_TABLES].reverse()) {
        await knex.raw(`DROP INDEX IF EXISTS ix_${table}_search_text`);
        await knex.raw(`DROP INDEX IF EXISTS ix_${table}_name_trgm`);
      }
    }
    for (const [collection, indexes] of [...INDEXES].reverse())
      await builder.alterCollection(collection, (c) => {
        for (const [, name] of [...indexes].reverse()) c.dropIndex(name);
      });
  },
});

export default migration;
