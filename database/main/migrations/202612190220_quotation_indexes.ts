import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The remaining filterable columns of Yêu cầu báo giá and Báo giá nhà cung cấp, which 202612190200 and 202612190210
 * left without an index (tests/server/documents-indexes.test.ts). Self-contained.
 */

/** collection → [column, index name]. */
const INDEXES: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  requestForQuotations: [['scheduleDate', 'ix_rfqs_schedule']],
  requestForQuotationItems: [['scheduleDate', 'ix_rfq_items_schedule']],
  supplierQuotations: [['validThrough', 'ix_sqs_valid_through']],
  supplierQuotationTaxes: [
    ['category', 'ix_sq_taxes_category'],
    ['addDeductTax', 'ix_sq_taxes_add_deduct'],
    ['chargeType', 'ix_sq_taxes_charge_type'],
  ],
};

const migration: MigrationDefinition = defineMigration({
  name: '202612190220_quotation_indexes',
  async up({ builder }) {
    for (const [collection, indexes] of Object.entries(INDEXES))
      await builder.alterCollection(collection, (c) => {
        for (const [column, name] of indexes) c.index([column], { name });
      });
  },
  async down({ builder }) {
    for (const [collection, indexes] of Object.entries(INDEXES))
      await builder.alterCollection(collection, (c) => {
        for (const [, name] of indexes) c.dropIndex(name);
      });
  },
});

export default migration;
