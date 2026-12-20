import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The indexes of the filterable columns of the lines of a delivery note (`tests/server/documents-indexes.test.ts`): the unit, the item
 * tax template, the expense account, cost centre and project of an item line, and the charge type, account and cost centre of a tax
 * line; on PostgreSQL a trigram index on `lower(charge_type)`, the one text column searched with "contains". Self-contained; `down`
 * is the reverse.
 */
const PLAIN = [
  ['deliveryNoteItems', 'ix_delivery_note_items_uom', 'uom'],
  ['deliveryNoteItems', 'ix_delivery_note_items_item_tax_template', 'itemTaxTemplate'],
  ['deliveryNoteItems', 'ix_delivery_note_items_expense_account', 'expenseAccount'],
  ['deliveryNoteItems', 'ix_delivery_note_items_cost_center', 'costCenter'],
  ['deliveryNoteItems', 'ix_delivery_note_items_project', 'project'],
  ['deliveryNoteTaxes', 'ix_delivery_note_taxes_charge_type', 'chargeType'],
  ['deliveryNoteTaxes', 'ix_delivery_note_taxes_account_head', 'accountHead'],
  ['deliveryNoteTaxes', 'ix_delivery_note_taxes_cost_center', 'costCenter'],
] as const;

const TRIGRAM = 'ix_delivery_note_taxes_charge_type_trgm';

const migration: MigrationDefinition = defineMigration({
  name: '202612260120_sales_delivery_line_indexes',
  async up({ builder, connection }) {
    for (const [collection, name, column] of PLAIN) {
      await builder.alterCollection(collection, (c) => {
        c.index([column], { name });
      });
    }
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${TRIGRAM} ON delivery_note_taxes USING gin (lower(charge_type) ${ops})`,
      );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw(`DROP INDEX IF EXISTS ${TRIGRAM}`);
    }
    for (const [collection, name] of [...PLAIN].reverse()) {
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(name);
      });
    }
  },
});

export default migration;
