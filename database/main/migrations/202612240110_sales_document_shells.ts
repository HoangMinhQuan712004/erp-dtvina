import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Bán hàng dot 0 (docs/design/ban-hang-fields/dot-0-nen.md 3): the tables of the quotation, the sales order and the delivery
 * note with the columns every document has and the few its shell declares (`server/sales/documents.ts`), so the types
 * can be registered and numbered (BG, DBH, PGH). Dot 1 and dot 2 add their own columns and line tables with migrations of
 * their own. Self-contained: every column is written out here. No foreign keys.
 */
const commonColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('number', { length: 64 }).nullable();
  c.string('numberingSeriesId', { length: 64 }).nullable();
  c.string('referenceNo', { length: 100 }).nullable();
  c.string('unitId', { length: 64 }).nullable();
  c.string('status', { length: 32 }).notNull().defaultTo('draft');
  c.text('scopeUsers').nullable();
  c.text('scopeUnits').nullable();
  c.text('viewerUsers').nullable();
  c.text('approverUsers').nullable();
  c.text('workUnits').nullable();
  c.string('paramVersionId', { length: 64 }).nullable();
  c.integer('lifecycleVersion').nullable();
  c.datetimeTz('statusChangedAt').nullable();
  c.string('processDefinition', { length: 100 }).nullable();
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('customer', { length: 64 }).nullable();
  c.string('customerName', { length: 255 }).nullable();
  c.text('remarks').nullable();
};

const commonIndexes = (
  c: CollectionDefinitionBuilder,
  table: string,
  dateField: string,
): void => {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.index(['status'], { name: `ix_${table}_status` });
  c.index(['number'], { name: `ix_${table}_number` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['unitId'], { name: `ix_${table}_unit` });
  c.index(['customer'], { name: `ix_${table}_customer` });
  c.index([dateField, 'id'], { name: `ix_${table}_date` });
};

/**
 * The figures the credit limit reads before dot 1 and dot 2 give the documents their fields (`server/accounting/credit-limit.ts`):
 * what an order or a delivery note is worth in the company's money, how much of it is delivered and billed, and, for a delivery note,
 * the order it was made from and whether it is a return.
 */
const orderFigures = (c: CollectionDefinitionBuilder): void => {
  c.decimal('baseGrandTotal', { precision: 21, scale: 9 }).nullable();
  c.decimal('progressDelivered', { precision: 7, scale: 2 })
    .notNull()
    .defaultTo(0);
  c.decimal('progressInvoiced', { precision: 7, scale: 2 })
    .notNull()
    .defaultTo(0);
};
const deliveryFigures = (c: CollectionDefinitionBuilder): void => {
  c.decimal('baseGrandTotal', { precision: 21, scale: 9 }).nullable();
  c.decimal('progressInvoiced', { precision: 7, scale: 2 })
    .notNull()
    .defaultTo(0);
  c.string('salesOrder', { length: 64 }).nullable();
  c.boolean('isReturn').notNull().defaultTo(false);
};

const SHELLS = [
  {
    name: 'quotations',
    table: 'quotations',
    date: 'transactionDate',
    figures: undefined,
  },
  {
    name: 'salesOrders',
    table: 'sales_orders',
    date: 'transactionDate',
    figures: orderFigures,
  },
  {
    name: 'deliveryNotes',
    table: 'delivery_notes',
    date: 'postingDate',
    figures: deliveryFigures,
  },
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612240110_sales_document_shells',
  async up({ builder }) {
    for (const shell of SHELLS)
      await builder.createCollection(shell.name, (c) => {
        commonColumns(c);
        c.date(shell.date).nullable();
        shell.figures?.(c);
        commonIndexes(c, shell.table, shell.date);
      });
  },
  async down({ builder }) {
    for (const shell of [...SHELLS].reverse())
      await builder.dropCollection(shell.name);
  },
});

export default migration;
