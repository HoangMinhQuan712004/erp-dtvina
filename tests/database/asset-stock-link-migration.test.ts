import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: '@nocobase/app-plugin-authorization',
    directory: path.resolve(
      import.meta.dirname,
      '../../node_modules/@nocobase/app-plugin-authorization/dist/database/migrations',
    ),
  },
  {
    packageName: 'asset-stock-link-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

// K57d: the stock a repair and a capitalisation take, the receipt a card was made from, the three columns of a receipt line of an asset.
describeMigration('202612270100_asset_stock_link', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('assetRepairStockItems').toHaveField('documentId');
    await expectCollection('assetRepairStockItems').toHaveField('itemCode');
    await expectCollection('assetRepairStockItems').toHaveField('warehouse');
    await expectCollection('assetRepairStockItems').toHaveField('expenseAccount', { nullable: true });
    await expectCollection('assetRepairStockItems').toHaveIndex(['documentId']);
    await expectCollection('assetRepairs').toHaveField('consumedItemsCost');
    await expectCollection('assetCapitalizationStockItems').toHaveField('stockQty');
    await expectCollection('assetCapitalizationStockItems').toHaveIndex(['documentId']);
    await expectCollection('assetCapitalizations').toHaveField('stockItemsTotal');
    await expectCollection('assets').toHaveField('purchaseReceipt', { nullable: true });
    await expectCollection('assets').toHaveField('purchaseReceiptItem', { nullable: true });
    await expectCollection('purchaseReceiptItems').toHaveField('isFixedAsset');
    await expectCollection('purchaseReceiptItems').toHaveField('assetCategory', { nullable: true });
    await expectCollection('purchaseReceiptItems').toHaveField('assetLocation', { nullable: true });
  },
  down: async ({ expectCollection }) => {
    await expectCollection('assetRepairs').not.toHaveField('consumedItemsCost');
    await expectCollection('assetCapitalizations').not.toHaveField('stockItemsTotal');
    await expectCollection('assets').not.toHaveField('purchaseReceipt');
    await expectCollection('assets').not.toHaveField('purchaseReceiptItem');
    await expectCollection('purchaseReceiptItems').not.toHaveField('isFixedAsset');
    await expectCollection('purchaseReceiptItems').not.toHaveField('assetCategory');
    await expectCollection('purchaseReceiptItems').not.toHaveField('assetLocation');
  },
});
