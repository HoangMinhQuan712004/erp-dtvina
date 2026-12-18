import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Every filterable or catalog column of the buying cost tables has an index of its own (documents.md, "Filters and line
 * tables"). No stored row is changed.
 */
const INDEXES: readonly (readonly [string, string, string])[] = [
  ['purchaseReceipts', 'chargeDistributeBy', 'ix_pr_charge_distribute_by'],
  ['purchaseReceiptCharges', 'chargeType', 'ix_pr_charges_type'],
  ['purchaseReceiptCharges', 'creditAccount', 'ix_pr_charges_account'],
  ['landedCostReceipts', 'receiptType', 'ix_lc_receipts_type'],
  ['landedCostCharges', 'chargeType', 'ix_lc_charges_type'],
  ['landedCostCharges', 'sourceKind', 'ix_lc_charges_source_kind'],
  ['landedCostCharges', 'creditAccount', 'ix_lc_charges_account'],
  ['landedCostCharges', 'costCenter', 'ix_lc_charges_cost_center'],
  ['landedCostItems', 'receiptType', 'ix_lc_items_receipt_type'],
  ['landedCostItems', 'itemCode', 'ix_lc_items_item'],
  ['landedCostItems', 'warehouse', 'ix_lc_items_warehouse'],
  ['landedCostItems', 'uom', 'ix_lc_items_uom'],
];

const migration: MigrationDefinition = defineMigration({
  name: '202612210130_buying_cost_filter_indexes',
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
