import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The indexes and relations the list rules ask for (`tests/server/documents-indexes.test.ts`) that the migrations of K57a (variants,
 * barcodes) and K57b (serial numbers, lots) and the disposal flag left out: each filterable column of a type has an index that leads
 * with it, each catalog column has its `…Record` relation (the list sorts a catalog column by the named record's code through it), and
 * on PostgreSQL a text column "contains" is searched through a trigram index on `lower(column)`.
 *
 * Self-contained: spells out each index and relation; `down` is the reverse. None of these exists before it.
 */

/** [collection, index name, column] of the plain indexes. */
const PLAIN = [
  ['itemAttributes', 'ix_item_attributes_numeric_values', 'numericValues'],
  ['items', 'ix_items_has_serial_no', 'hasSerialNo'],
  ['items', 'ix_items_has_expiry_date', 'hasExpiryDate'],
  ['items', 'ix_items_has_variants', 'hasVariants'],
  ['items', 'ix_items_variant_based_on', 'variantBasedOn'],
  ['itemBarcodes', 'ix_item_barcodes_barcode_type', 'barcodeType'],
  ['itemBarcodes', 'ix_item_barcodes_uom', 'uom'],
  ['serialNos', 'ix_serial_nos_name', 'name'],
  ['serialNos', 'ix_serial_nos_posting_date', 'postingDate'],
  ['stockEntryTypes', 'ix_stock_entry_types_is_disposal', 'isDisposal'],
] as const;

/** [collection, relation, target collection, column] of the `…Record` relations of catalog columns. */
const RELATIONS = [
  ['batches', 'supplierRecord', 'suppliers', 'supplier'],
  ['serialNos', 'itemCodeRecord', 'items', 'itemCode'],
  ['serialNos', 'warehouseRecord', 'warehouses', 'warehouse'],
] as const;

/** [index name, table, column] of the PostgreSQL trigram indexes of the text columns. */
const TRIGRAM = [
  ['ix_items_variant_based_on_trgm', 'items', 'variant_based_on'],
  ['ix_item_barcodes_barcode_type_trgm', 'item_barcodes', 'barcode_type'],
  ['ix_serial_nos_name_trgm', 'serial_nos', 'name'],
  ['ix_items_variant_of_trgm', 'items', 'variant_of'],
  ['ix_item_attributes_name_trgm', 'item_attributes', 'name'],
] as const;

const tableOf: Record<string, string> = { batches: 'batches', serialNos: 'serial_nos' };
const snake = (name: string): string => name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

const migration: MigrationDefinition = defineMigration({
  name: '202612250400_stock_k57_index_gaps',
  async up({ builder, connection }) {
    for (const [collection, name, column] of PLAIN) {
      await builder.alterCollection(collection, (c: CollectionDefinitionBuilder) => {
        c.index([column], { name });
      });
    }
    for (const [collection, relation, target, column] of RELATIONS) {
      await builder.alterCollection(collection, (c: CollectionDefinitionBuilder) => {
        c.belongsTo(relation, target, { foreignKey: column, targetKey: 'id', constraints: false });
      });
    }
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const [name, table, column] of TRIGRAM)
        await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} USING gin (lower(${column}) ${ops})`);
      // `search_text` is stored in lower case already.
      for (const table of ['item_attributes', 'serial_nos'])
        await knex.raw(`CREATE INDEX IF NOT EXISTS ix_${table}_search_text ON ${table} USING gin (search_text ${ops})`);
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const table of ['serial_nos', 'item_attributes']) await knex.raw(`DROP INDEX IF EXISTS ix_${table}_search_text`);
      for (const [name] of [...TRIGRAM].reverse()) await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    }
    for (const [collection, relation, , column] of [...RELATIONS].reverse()) {
      await builder.alterCollection(collection, (c) => {
        c.dropFields(relation);
      });
      // The relation made the index of its key (`idx_<table>_<column>`); it goes with it, or the next `up` finds it there.
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(`idx_${tableOf[collection]}_${snake(column)}`);
      });
    }
    for (const [collection, name] of [...PLAIN].reverse()) {
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(name);
      });
    }
  },
});

export default migration;
