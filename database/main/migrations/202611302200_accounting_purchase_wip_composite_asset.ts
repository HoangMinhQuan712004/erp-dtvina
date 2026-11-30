import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * P5: `purchaseInvoiceItems.wipCompositeAsset` (purchase_invoice_item.json `wip_composite_asset`, link to Asset): the composite card
 * (still a draft) that a purchase row's cost is being gathered for. `202611301200` left it out until the composite asset existed (B20-4).
 * Not filterable, so it takes no index.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302200_accounting_purchase_wip_composite_asset',
  async up({ builder }) {
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.string('wipCompositeAsset', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropFields('wipCompositeAsset');
    });
  },
});

export default migration;
