import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The indexes the buying reports read by (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 4): the open
 * orders and requests by status and date, receipts not yet invoiced, what a day of invoices bought from a supplier, the
 * history of one item, and the buying lists of a month. No stored row is changed.
 */
const INDEXES: readonly (readonly [string, readonly string[], string])[] = [
  [
    'purchaseOrders',
    ['status', 'transactionDate'],
    'ix_purchase_orders_status_date',
  ],
  [
    'materialRequests',
    ['status', 'scheduleDate'],
    'ix_material_requests_status_schedule',
  ],
  [
    'purchaseReceipts',
    ['progressInvoiced', 'postingDate'],
    'ix_purchase_receipts_invoiced_date',
  ],
  [
    'purchaseInvoices',
    ['postingDate', 'supplier'],
    'ix_purchase_invoices_date_supplier',
  ],
  [
    'purchaseInvoices',
    ['purchaseKind', 'postingDate'],
    'ix_purchase_invoices_kind_date',
  ],
  [
    'purchaseInvoices',
    ['sellerIdNumber', 'postingDate'],
    'ix_purchase_invoices_seller_date',
  ],
  [
    'purchaseInvoiceItems',
    ['itemCode', 'documentId'],
    'ix_purchase_invoice_items_item_doc',
  ],
];

const migration: MigrationDefinition = defineMigration({
  name: '202612220110_buying_report_indexes',
  async up({ builder }) {
    for (const [collection, columns, name] of INDEXES)
      await builder.alterCollection(collection, (c) => {
        c.index([...columns], { name });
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
