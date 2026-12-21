import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K57d, Kho nối với Tài sản (docs/design/kho-fields/k57d-noi-kho-tai-san.md): the stock a repair or a capitalisation takes, and the
 * link of a card to the goods receipt that took the item in.
 *
 * - `assetRepairStockItems`: lines of `assetRepairs` (ERPNext asset_repair_consumed_item.json: item, warehouse, valuation rate, consumed
 *   quantity, total value, serial and batch). `expenseAccount` and `costCenter` are not ERPNext columns: the account the value goes to is
 *   the row's (ERPNext reads it from the Stock Entry row), kept here because the app has no Stock Entry behind the repair.
 *   `assetRepairs.consumedItemsCost` is the sum of the rows' value taken from the ledger (`set_consumed_items_cost_from_stock_entry`).
 * - `assetCapitalizationStockItems`: lines of `assetCapitalizations` (asset_capitalization_stock_item.json). `assetCapitalizations.
 *   stockItemsTotal` is their sum.
 * - `assets.purchaseReceipt` and `assets.purchaseReceiptItem`: the receipt and the line a card was made from, so the invoice that follows the
 *   receipt makes no second card (`purchase_receipt_item` of the ERPNext card).
 * - `purchaseReceiptItems.isFixedAsset`, `assetCategory`, `assetLocation`: the three things a receipt line of a fixed asset carries (the same
 *   three the purchase invoice line has).
 *
 * Self-contained: every column and index is written out. No foreign keys. `down` drops what `up` made and nothing else.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};

const lineColumns = (c: CollectionDefinitionBuilder, table: string): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202612270100_asset_stock_link',
  async up({ builder, connection }) {
    await builder.createCollection('assetRepairStockItems', (c) => {
      const t = 'asset_repair_stock_items';
      lineColumns(c, t);
      c.string('itemCode', { length: 64 }).notNull();
      c.string('itemName', { length: 255 }).nullable();
      c.string('warehouse', { length: 64 }).notNull();
      money(c, 'consumedQuantity');
      money(c, 'valuationRate');
      money(c, 'totalValue');
      c.string('batchNo', { length: 140 }).nullable();
      c.text('serialNo').nullable();
      c.string('expenseAccount', { length: 64 }).nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.index(['itemCode'], { name: `ix_${t}_item_code` });
      c.index(['warehouse'], { name: `ix_${t}_warehouse` });
    });
    await builder.alterCollection('assetRepairs', (c) => {
      c.decimal('consumedItemsCost', MONEY).notNull().defaultTo(0);
      c.hasMany('stockItems', 'assetRepairStockItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });

    await builder.createCollection('assetCapitalizationStockItems', (c) => {
      const t = 'asset_capitalization_stock_items';
      lineColumns(c, t);
      c.string('itemCode', { length: 64 }).notNull();
      c.string('itemName', { length: 255 }).nullable();
      c.string('warehouse', { length: 64 }).notNull();
      money(c, 'stockQty');
      c.string('stockUom', { length: 64 }).nullable();
      money(c, 'valuationRate');
      money(c, 'amount');
      c.string('batchNo', { length: 140 }).nullable();
      c.text('serialNo').nullable();
      c.string('costCenter', { length: 64 }).nullable();
      c.string('purchaseReceiptItem', { length: 64 }).nullable();
      c.index(['itemCode'], { name: `ix_${t}_item_code` });
      c.index(['warehouse'], { name: `ix_${t}_warehouse` });
    });
    await builder.alterCollection('assetCapitalizations', (c) => {
      c.decimal('stockItemsTotal', MONEY).notNull().defaultTo(0);
      c.hasMany('stockItems', 'assetCapitalizationStockItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });

    await builder.alterCollection('assets', (c) => {
      c.string('purchaseReceipt', { length: 64 }).nullable();
      c.string('purchaseReceiptItem', { length: 64 }).nullable();
    });
    const knex = await connection.client<Knex>();
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_assets_purchase_receipt ON assets (purchase_receipt)',
    );
    await knex.raw(
      'CREATE INDEX IF NOT EXISTS ix_assets_purchase_receipt_item ON assets (purchase_receipt_item)',
    );
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      c.boolean('isFixedAsset').notNull().defaultTo(false);
      c.string('assetCategory', { length: 64 }).nullable();
      c.string('assetLocation', { length: 64 }).nullable();
    });
  },
  async down({ builder, connection }) {
    await builder.alterCollection('purchaseReceiptItems', (c) => {
      c.dropFields('assetLocation', 'assetCategory', 'isFixedAsset');
    });
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS ix_assets_purchase_receipt_item');
    await knex.raw('DROP INDEX IF EXISTS ix_assets_purchase_receipt');
    await builder.alterCollection('assets', (c) => {
      c.dropFields('purchaseReceiptItem', 'purchaseReceipt');
    });
    await builder.alterCollection('assetCapitalizations', (c) => {
      c.dropFields('stockItems', 'stockItemsTotal');
    });
    await builder.dropCollection('assetCapitalizationStockItems');
    await builder.alterCollection('assetRepairs', (c) => {
      c.dropFields('stockItems', 'consumedItemsCost');
    });
    await builder.dropCollection('assetRepairStockItems');
  },
});

export default migration;
