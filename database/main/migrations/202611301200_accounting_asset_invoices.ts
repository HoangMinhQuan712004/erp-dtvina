import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B20-3: the columns of the invoice side of the fixed assets (docs/design/accounting-fields/gd3-tai-san.md, sections 2.3, 10 and 12).
 * It is a new file because `202611301000` to `202611301110` are applied on the development database.
 *
 * - `purchaseInvoiceItems` (purchase_invoice_item.json): `isFixedAsset`, `assetLocation`, `assetCategory`. `wipCompositeAsset` waits for
 *   the composite asset of B20-4.
 * - `salesInvoiceItems` (sales_invoice_item.json): `isFixedAsset`, `asset`, `assetGrossValue`, `assetValueAfterDepreciation` (the two
 *   values the sale stores, so a repost gives the same entries). `financeBook` is there since B17.
 * - `assets`: `purchaseInvoice` and `purchaseInvoiceItem` (the row an auto-created card came from; asset.json). A card is "sold" when an
 *   approved sale names it, so there is no column for that.
 * - `depreciationScheduleRows.bookedVoucherType`: what `journalEntry` points at. A row is booked by a journal entry (blank) or, when a
 *   sales invoice depreciates the card up to the day of the sale in its own transaction, by that invoice (`salesInvoice`): erp2 cannot
 *   make a journal entry inside another document's transaction, so those entries are written under the invoice's voucher, as the
 *   deferred entries of B19 are, and are reversed with it.
 *
 * Indexes: every filterable column (`tests/server/documents-indexes.test.ts`), and, on PostgreSQL, trigram indexes for the filterable
 * strings. `IF NOT EXISTS`, so a database that has one is not an error.
 */

const INDEXES = [
  ['ix_purchase_invoice_items_asset_location', 'purchase_invoice_items', 'asset_location'],
  ['ix_purchase_invoice_items_asset_category', 'purchase_invoice_items', 'asset_category'],
  ['ix_sales_invoice_items_asset', 'sales_invoice_items', 'asset'],
  ['ix_assets_purchase_invoice', 'assets', 'purchase_invoice'],
  ['ix_assets_purchase_invoice_item', 'assets', 'purchase_invoice_item'],
  ['ix_depreciation_schedule_rows_booked_voucher', 'depreciation_schedule_rows', 'booked_voucher_type, journal_entry'],
] as const;

/** `[index, table, column]` of the filterable strings that take a trigram index on PostgreSQL. */
const TRIGRAMS = [
  ['ix_purchase_invoice_items_asset_location_trgm', 'purchase_invoice_items', 'asset_location'],
  ['ix_purchase_invoice_items_asset_category_trgm', 'purchase_invoice_items', 'asset_category'],
  ['ix_sales_invoice_items_asset_trgm', 'sales_invoice_items', 'asset'],
  ['ix_assets_purchase_invoice_trgm', 'assets', 'purchase_invoice'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202611301200_accounting_asset_invoices',
  async up({ builder, connection }) {
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.boolean('isFixedAsset').notNull().defaultTo(false);
      c.string('assetLocation', { length: 64 }).nullable();
      c.string('assetCategory', { length: 64 }).nullable();
    });
    await builder.alterCollection('salesInvoiceItems', (c) => {
      c.boolean('isFixedAsset').notNull().defaultTo(false);
      c.string('asset', { length: 64 }).nullable();
      c.decimal('assetGrossValue', { precision: 21, scale: 9 }).nullable();
      c.decimal('assetValueAfterDepreciation', { precision: 21, scale: 9 }).nullable();
    });
    await builder.alterCollection('assets', (c) => {
      c.string('purchaseInvoice', { length: 64 }).nullable();
      c.string('purchaseInvoiceItem', { length: 64 }).nullable();
    });
    await builder.alterCollection('depreciationScheduleRows', (c) => {
      c.string('bookedVoucherType', { length: 32 }).nullable();
    });
    const knex = await connection.client<Knex>();
    for (const [name, table, columns] of INDEXES)
      await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${columns})`);
    if (connection.dialect !== 'postgres') return;
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [name, table, column] of TRIGRAMS)
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ${name} ON ${table} USING gin (lower(${column}) ${ops})`,
      );
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    for (const [name] of [...TRIGRAMS].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    for (const [name] of [...INDEXES].reverse())
      await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    await builder.alterCollection('depreciationScheduleRows', (c) => {
      c.dropFields('bookedVoucherType');
    });
    await builder.alterCollection('assets', (c) => {
      c.dropFields('purchaseInvoice', 'purchaseInvoiceItem');
    });
    await builder.alterCollection('salesInvoiceItems', (c) => {
      c.dropFields('isFixedAsset', 'asset', 'assetGrossValue', 'assetValueAfterDepreciation');
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropFields('isFixedAsset', 'assetLocation', 'assetCategory');
    });
  },
});

export default migration;
