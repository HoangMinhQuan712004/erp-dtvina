import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Bán hàng dot 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md 1 and 8): the sales invoice learns to be made from a sales order or a
 * delivery note, and to take the goods out of the warehouse itself (`updateStock`). Self-contained: every column is written out here, no
 * foreign keys. `down` drops exactly what `up` adds.
 *
 * Not here: the tax mode and the electronic invoice boxes (`202612240100_sales_core_settings`, which already holds the unique key of
 * the electronic invoice number); the return columns (`isReturn`, `returnAgainst`, `salesInvoiceItem`, in the invoice tables since
 * `202611281300_accounting_invoices`). Named after the migrations that already ran (the spec said 202612240400, which sorts before them).
 *
 * The columns on the line that name the order and the note are plain text keys (`soDetail` is the id of the order line, `dnDetail` of the
 * note line), as on a delivery note; the head carries `salesOrder` and `deliveryNote` only to show where the invoice came from: the rule
 * lives on the lines.
 */
const MONEY = { precision: 21, scale: 9 } as const;

const HEAD_PLAIN = [
  'updateStock',
  'setWarehouse',
  'salesOrder',
  'deliveryNote',
  'updateOrderInvoiced',
  'costOfGoods',
] as const;

const HEAD_BELONGS = [
  ['setWarehouse', 'warehouses'],
  ['salesOrder', 'salesOrders'],
  ['deliveryNote', 'deliveryNotes'],
] as const;

const LINE_COLUMNS = [
  'salesOrder',
  'soDetail',
  'deliveryNote',
  'dnDetail',
  'warehouse',
  'batchNo',
  'serialNo',
  'incomingRate',
  'deliveredQty',
  'expenseAccount',
] as const;

const LINE_INDEXES = [
  ['ix_sales_invoice_items_sales_order', ['salesOrder']],
  ['ix_sales_invoice_items_so_detail', ['soDetail']],
  ['ix_sales_invoice_items_delivery_note', ['deliveryNote']],
  ['ix_sales_invoice_items_dn_detail', ['dnDetail']],
  ['ix_sales_invoice_items_warehouse', ['warehouse', 'documentId']],
  ['ix_sales_invoice_items_batch_no', ['batchNo']],
  ['ix_sales_invoice_items_expense_account', ['expenseAccount', 'documentId']],
] as const;

const TRIGRAM = 'ix_sales_invoice_items_batch_no_trgm';

const snake = (name: string): string =>
  name.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

const ref = (c: CollectionDefinitionBuilder, ...names: string[]): void => {
  for (const name of names) c.string(name, { length: 64 }).nullable();
};

const migration: MigrationDefinition = defineMigration({
  name: '202612260700_sales_invoice_chain',

  async up({ builder, connection }) {
    await builder.alterCollection('salesInvoices', (c) => {
      c.boolean('updateStock').notNull().defaultTo(false);
      ref(c, 'setWarehouse', 'salesOrder', 'deliveryNote');
      // "Trừ vào đơn bán": a return takes back what the order counted as billed (sales_invoice.py `update_billed_amount_in_sales_order`).
      c.boolean('updateOrderInvoiced').notNull().defaultTo(true);
      // The cost of what the invoice took out of the warehouse, read from the stock ledger when it is approved.
      c.decimal('costOfGoods', MONEY).nullable();
    });
    for (const [column, target] of HEAD_BELONGS) {
      await builder.alterCollection('salesInvoices', (c) => {
        c.belongsTo(`${column}Record`, target, {
          foreignKey: column,
          targetKey: 'id',
          constraints: false,
        });
      });
    }
    await builder.alterCollection('salesInvoiceItems', (c) => {
      ref(c, 'salesOrder', 'soDetail', 'deliveryNote', 'dnDetail', 'warehouse');
      c.string('batchNo', { length: 140 }).nullable();
      c.text('serialNo').nullable();
      // The cost of what left, read from the stock ledger when the invoice is approved; and what the line counts as delivered.
      c.decimal('incomingRate', MONEY).nullable();
      c.decimal('deliveredQty', MONEY).nullable();
      ref(c, 'expenseAccount');
    });
    for (const [name, columns] of LINE_INDEXES) {
      await builder.alterCollection('salesInvoiceItems', (c) => {
        c.index([...columns], { name });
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
        `CREATE INDEX IF NOT EXISTS ${TRIGRAM} ON sales_invoice_items USING gin (lower(batch_no) ${ops})`,
      );
    }
  },

  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw(`DROP INDEX IF EXISTS ${TRIGRAM}`);
    }
    // The indexes go in their own changes: on SQLite one that also drops columns rebuilds the table first.
    for (const [name] of [...LINE_INDEXES].reverse()) {
      await builder.alterCollection('salesInvoiceItems', (c) => {
        c.dropIndex(name);
      });
    }
    await builder.alterCollection('salesInvoiceItems', (c) => {
      c.dropFields(...LINE_COLUMNS);
    });
    for (const [column] of [...HEAD_BELONGS].reverse()) {
      await builder.alterCollection('salesInvoices', (c) => {
        c.dropFields(`${column}Record`);
      });
      await builder.alterCollection('salesInvoices', (c) => {
        c.dropIndex(`idx_sales_invoices_${snake(column)}`);
      });
    }
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropFields(...HEAD_PLAIN);
    });
  },
});

export default migration;
