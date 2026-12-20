import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The relations and indexes the list rules ask for (`tests/server/documents-indexes.test.ts`) on the delivery note the migration
 * 202612260100 made: each catalog column has its `…Record` relation (it makes the index of its key), the head has the relations to its
 * three line tables, the discount basis has its index, and on PostgreSQL a text column searched with "contains" has a trigram index on
 * `lower(column)`. Self-contained; `down` is the reverse.
 */
const BELONGS = [
  ['setWarehouse', 'warehouses'],
  ['sellingPriceList', 'priceLists'],
  ['taxCategory', 'taxCategories'],
  ['taxesAndCharges', 'salesTaxesAndChargesTemplates'],
  ['tcName', 'termsAndConditions'],
] as const;

const LINES = [
  ['items', 'deliveryNoteItems'],
  ['taxes', 'deliveryNoteTaxes'],
  ['itemWiseTaxDetails', 'deliveryNoteItemTaxDetails'],
] as const;

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

const APPLY_INDEX = 'ix_delivery_notes_apply_discount_on';
const APPLY_TRIGRAM = 'ix_delivery_notes_apply_discount_on_trgm';

const migration: MigrationDefinition = defineMigration({
  name: '202612260110_sales_delivery_index_gaps',
  async up({ builder, connection }) {
    for (const [column, target] of BELONGS) {
      await builder.alterCollection('deliveryNotes', (c: CollectionDefinitionBuilder) => {
        c.belongsTo(`${column}Record`, target, {
          foreignKey: column,
          targetKey: 'id',
          constraints: false,
        });
      });
    }
    for (const [name, target] of LINES) {
      await builder.alterCollection('deliveryNotes', (c: CollectionDefinitionBuilder) => {
        c.hasMany(name, target, {
          foreignKey: 'documentId',
          sourceKey: 'id',
          constraints: false,
        });
      });
    }
    await builder.alterCollection('deliveryNotes', (c: CollectionDefinitionBuilder) => {
      c.index(['applyDiscountOn'], { name: APPLY_INDEX });
    });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${APPLY_TRIGRAM} ON delivery_notes USING gin (lower(apply_discount_on) ${ops})`,
      );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw(`DROP INDEX IF EXISTS ${APPLY_TRIGRAM}`);
    }
    await builder.alterCollection('deliveryNotes', (c) => {
      c.dropIndex(APPLY_INDEX);
    });
    for (const [name] of [...LINES].reverse()) {
      await builder.alterCollection('deliveryNotes', (c) => {
        c.dropFields(name);
      });
    }
    for (const [column] of [...BELONGS].reverse()) {
      await builder.alterCollection('deliveryNotes', (c) => {
        c.dropFields(`${column}Record`);
      });
      await builder.alterCollection('deliveryNotes', (c) => {
        c.dropIndex(`idx_delivery_notes_${snake(column)}`);
      });
    }
  },
});

export default migration;
