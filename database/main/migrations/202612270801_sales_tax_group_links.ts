import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Bán hàng đợt 6, second part (docs/design/ban-hang-fields/dot-6-nganh-thue-dia-diem.md 1.4): the four links the spec adds to the item,
 * the invoice line, the sales invoice and the delivery note, and the trigram indexes the two new catalogs' lists need on PostgreSQL
 * (`documents-indexes` finds them missing). Kept apart from `202612270800_sales_tax_groups_locations` because a development database
 * already ran that one. Self-contained; `down` drops what `up` made.
 */

const TRIGRAM = [
  ['tax_industry_groups', 'name'],
  ['tax_industry_groups', 'search_text'],
  ['business_locations', 'name'],
  ['business_locations', 'search_text'],
] as const;
const trigramName = (table: string, column: string): string => `ix_${table}_${column}_trgm`;

/** `[collection, column, target collection, relation name, index name]`. */
const LINKS = [
  ['items', 'taxIndustryGroup', 'taxIndustryGroups', 'taxIndustryGroupRecord', 'ix_items_tax_industry_group'],
  ['salesInvoiceItems', 'taxIndustryGroup', 'taxIndustryGroups', 'taxIndustryGroupRecord', 'ix_sales_invoice_items_tax_industry_group'],
  ['salesInvoices', 'businessLocation', 'businessLocations', 'businessLocationRecord', 'ix_sales_invoices_business_location'],
  ['deliveryNotes', 'businessLocation', 'businessLocations', 'businessLocationRecord', 'ix_delivery_notes_business_location'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612270801_sales_tax_group_links',
  async up({ builder, connection }) {
    for (const [table, column, target, relation, index] of LINKS)
      await builder.alterCollection(table, (c: CollectionDefinitionBuilder) => {
        c.string(column, { length: 64 }).nullable();
        c.index([column], { name: index });
        c.belongsTo(relation, target, { foreignKey: column, targetKey: 'id', constraints: false });
      });
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      const expression = column === 'search_text' ? column : `lower(${column})`;
      await knex.raw(
        `CREATE INDEX ${trigramName(table, column)} ON ${table} USING gin (${expression} ${ops})`,
      );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const [table, column] of [...TRIGRAM].reverse())
        await knex.raw(`DROP INDEX IF EXISTS ${trigramName(table, column)}`);
    }
    for (const [table, column, , relation, index] of [...LINKS].reverse()) {
      await builder.alterCollection(table, (c) => {
        c.dropIndex(index);
      });
      await builder.alterCollection(table, (c) => {
        c.dropFields(relation, column);
      });
    }
  },
});

export default migration;
