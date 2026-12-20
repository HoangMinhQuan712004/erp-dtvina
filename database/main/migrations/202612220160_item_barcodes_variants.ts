import { defineMigration, type CollectionDefinitionBuilder, type MigrationDefinition } from '@nocobase/db';

/**
 * K57a, the barcodes of an item and the variants of an item (docs/design/kho-fields/k5-k6-ma-vach-se-ri-bien-the.md, parts 1 and 5; the
 * names follow ERPNext: `Item Barcode`, `Item Attribute`, `Item Variant Attribute`, `Item Variant Settings`).
 *
 * New tables:
 * - `itemBarcodes` (the child table of an item): `barcode` is unique over the whole table (a code names one item), `barcodeType` is one
 *   of the types ERPNext lists (empty is allowed), `uom` is the unit the code stands for (a unit of the item).
 * - `itemAttributes` (a catalog, "Thuộc tính mặt hàng") and its table `itemAttributeValues` (value and abbreviation). A numeric
 *   attribute has `fromRange`, `toRange` and `increment` instead of values.
 * - `itemVariantAttributes` (the child table of an item, the attributes a template varies by or a variant carries).
 *
 * New columns: `items.hasVariants`, `variantOf`, `variantBasedOn`; the settings `stockSettings.showBarcodeField` (on) and the three
 * boxes of Item Variant Settings (off); `barcode` and `hasItemScanned` on the lines that are scanned (stock entry, stock count,
 * purchase receipt, purchase invoice) and `stockReconciliations.scanMode`. The features that use them start off, so nothing is
 * switched on for an installation that exists.
 *
 * Self-contained; `down` drops what `up` made and the barcodes and variants with it.
 */

const SCANNED_LINES = [
  'stockEntryItems',
  'stockReconciliationItems',
  'purchaseReceiptItems',
  'purchaseInvoiceItems',
] as const;

const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 140 }).notNull();
};

const migration: MigrationDefinition = defineMigration({
  name: '202612220160_item_barcodes_variants',
  async up({ builder }) {
    await builder.createCollection('itemBarcodes', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('barcode', { length: 140 }).notNull();
      c.string('barcodeType', { length: 32 }).nullable();
      c.string('uom', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_item_barcodes' });
      c.unique(['barcode'], { name: 'uq_item_barcodes_barcode' });
      c.index(['documentId', 'sort'], { name: 'ix_item_barcodes_document' });
    });
    await builder.createCollection('itemAttributes', (c: CollectionDefinitionBuilder) => {
      catalogColumns(c);
      c.boolean('numericValues').notNull().defaultTo(false);
      c.decimal('fromRange', { precision: 21, scale: 9 }).nullable();
      c.decimal('increment', { precision: 21, scale: 9 }).nullable();
      c.decimal('toRange', { precision: 21, scale: 9 }).nullable();
      c.primary('id', { name: 'pk_item_attributes' });
      c.index(['createdAt', 'id'], { name: 'ix_item_attributes_created' });
      c.unique(['code'], { name: 'uq_item_attributes_code' });
      c.unique(['name'], { name: 'uq_item_attributes_name' });
      c.index(['active'], { name: 'ix_item_attributes_active' });
      c.index(['ownerId'], { name: 'ix_item_attributes_owner' });
      c.hasMany('values', 'itemAttributeValues', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
    });
    await builder.createCollection('itemAttributeValues', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('attributeValue', { length: 140 }).notNull();
      c.string('abbr', { length: 140 }).notNull();
      c.primary('id', { name: 'pk_item_attribute_values' });
      c.unique(['documentId', 'attributeValue'], { name: 'uq_item_attribute_values_value' });
      c.unique(['documentId', 'abbr'], { name: 'uq_item_attribute_values_abbr' });
    });
    await builder.createCollection('itemVariantAttributes', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('attribute', { length: 64 }).notNull();
      c.string('attributeValue', { length: 140 }).nullable();
      c.primary('id', { name: 'pk_item_variant_attributes' });
      c.unique(['documentId', 'attribute'], { name: 'uq_item_variant_attributes_attribute' });
      c.index(['attribute', 'attributeValue'], { name: 'ix_item_variant_attributes_value' });
      c.belongsTo('attributeRecord', 'itemAttributes', { foreignKey: 'attribute', targetKey: 'id', constraints: false });
    });
    await builder.alterCollection('items', (c) => {
      c.boolean('hasVariants').notNull().defaultTo(false);
      c.string('variantOf', { length: 64 }).nullable();
      c.string('variantBasedOn', { length: 32 }).nullable();
      c.index(['variantOf'], { name: 'ix_items_variant_of' });
      c.hasMany('barcodes', 'itemBarcodes', { foreignKey: 'documentId', sourceKey: 'id', constraints: false });
      c.hasMany('variantAttributes', 'itemVariantAttributes', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
    await builder.alterCollection('stockSettings', (c) => {
      c.boolean('showBarcodeField').notNull().defaultTo(true);
      c.boolean('doNotUpdateVariants').notNull().defaultTo(false);
      c.boolean('allowRenameAttributeValue').notNull().defaultTo(false);
      c.boolean('allowDifferentUom').notNull().defaultTo(false);
    });
    for (const table of SCANNED_LINES)
      await builder.alterCollection(table, (c) => {
        c.string('barcode', { length: 140 }).nullable();
        c.boolean('hasItemScanned').notNull().defaultTo(false);
      });
    await builder.alterCollection('stockReconciliations', (c) => {
      c.boolean('scanMode').notNull().defaultTo(false);
    });
  },

  async down({ builder }) {
    await builder.alterCollection('stockReconciliations', (c) => {
      c.dropFields('scanMode');
    });
    for (const table of [...SCANNED_LINES].reverse())
      await builder.alterCollection(table, (c) => {
        c.dropFields('hasItemScanned', 'barcode');
      });
    await builder.alterCollection('stockSettings', (c) => {
      c.dropFields('allowDifferentUom', 'allowRenameAttributeValue', 'doNotUpdateVariants', 'showBarcodeField');
    });
    await builder.alterCollection('items', (c) => {
      c.dropIndex('ix_items_variant_of');
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields('variantAttributes', 'barcodes', 'variantBasedOn', 'variantOf', 'hasVariants');
    });
    await builder.dropCollection('itemVariantAttributes');
    await builder.dropCollection('itemAttributeValues');
    await builder.dropCollection('itemAttributes');
    await builder.dropCollection('itemBarcodes');
  },
});

export default migration;
