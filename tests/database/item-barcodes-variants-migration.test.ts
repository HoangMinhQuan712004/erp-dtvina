import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'item-barcodes-variants-test',
    directory: path.resolve(
      import.meta.dirname,
      '../../database/main/migrations',
    ),
  },
];

const LINES = [
  'stockEntryItems',
  'stockReconciliationItems',
  'purchaseReceiptItems',
  'purchaseInvoiceItems',
] as const;

// K57a: barcodes of an item, item attributes with their values, the attribute rows of a template and its variants, the settings and
// the scan columns of the four vouchers are made and dropped as one.
describeMigration('202612220160_item_barcodes_variants', {
  sources,
  up: async ({ expectCollection }) => {
    await expectCollection('itemBarcodes').toExist();
    await expectCollection('itemBarcodes').toHaveIndex(['barcode'], {
      unique: true,
    });
    await expectCollection('itemAttributes').toExist();
    await expectCollection('itemAttributeValues').toHaveIndex(
      ['documentId', 'attributeValue'],
      { unique: true },
    );
    await expectCollection('itemVariantAttributes').toHaveIndex(
      ['documentId', 'attribute'],
      { unique: true },
    );
    await expectCollection('items').toHaveField('hasVariants');
    await expectCollection('items').toHaveField('variantOf');
    await expectCollection('stockSettings').toHaveField('showBarcodeField');
    await expectCollection('stockSettings').toHaveField('allowDifferentUom');
    await expectCollection('stockReconciliations').toHaveField('scanMode');
    for (const table of LINES) {
      await expectCollection(table).toHaveField('barcode');
      await expectCollection(table).toHaveField('hasItemScanned');
    }
  },
  down: async ({ expectCollection }) => {
    await expectCollection('itemBarcodes').not.toExist();
    await expectCollection('itemAttributes').not.toExist();
    await expectCollection('itemAttributeValues').not.toExist();
    await expectCollection('itemVariantAttributes').not.toExist();
    await expectCollection('items').not.toHaveField('hasVariants');
    await expectCollection('stockSettings').not.toHaveField('showBarcodeField');
    await expectCollection('stockReconciliations').not.toHaveField('scanMode');
    for (const table of LINES)
      await expectCollection(table).not.toHaveField('barcode');
  },
});
