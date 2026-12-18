import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Two filterable columns of the purchase returns have no index of their own yet (documents.md, "Filters and line tables").
 * No stored row is changed.
 */
const INDEXES: readonly (readonly [string, string, string])[] = [
  ['purchaseInvoices', 'adjustmentBy', 'ix_purchase_invoices_adjustment_by'],
  ['purchaseReceipts', 'isReturn', 'ix_purchase_receipts_is_return'],
];

const migration: MigrationDefinition = defineMigration({
  name: '202612210140_purchase_return_filter_indexes',
  async up({ builder }) {
    for (const [collection, column, name] of INDEXES)
      await builder.alterCollection(collection, (c) => {
        c.index([column], { name });
      });
  },
  async down({ builder }) {
    for (const [collection, , name] of [...INDEXES].reverse())
      await builder.alterCollection(collection, (c) => {
        c.dropIndex(name);
      });
  },
});
export default migration;
