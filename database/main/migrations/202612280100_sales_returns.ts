import { defineMigration } from '@nocobase/db';

/**
 * Bán hàng đợt 4, trả hàng bán (docs/design/ban-hang-fields/dot-4-tra-hang.md 2 and 7). Self-contained: every column and index is
 * written out here.
 *
 * - The delivery note that returns goods (`isReturn`, `returnAgainst`, `dnDetail`, `returnedQty` come from dot 2) says why: `returnReason`.
 * - The sales invoice that returns goods or gives a price reduction (`isReturn`, `returnAgainst`, `salesInvoiceItem` come with the invoices)
 *   says which kind it is (`returnKind`: `goods` or `discount`, the reduction of price with no goods coming back), which electronic
 *   invoice it adjusts (`einvoiceRefNumber`, `einvoiceRefSeries`, `einvoiceRefDate`; nothing is sent to a provider yet, the boxes are
 *   there for the person to fill) and how much of it is returned (`progressReturned`, written by the server). Its rows keep how much of
 *   the row came back (`returnedQty`, in the unit of the row, written by the server).
 * - Indexes for the columns the return lists and the "Liên kết" tab filter by.
 */
const MONEY = { precision: 21, scale: 9 } as const;

const INVOICE_COLUMNS = [
  'returnKind',
  'einvoiceRefNumber',
  'einvoiceRefSeries',
  'einvoiceRefDate',
  'progressReturned',
] as const;

const migration = defineMigration({
  name: '202612280100_sales_returns',

  async up({ builder }) {
    await builder.alterCollection('deliveryNotes', (c) => {
      c.string('returnReason', { length: 255 }).nullable();
    });
    await builder.alterCollection('deliveryNotes', (c) => {
      c.index(['returnAgainst'], { name: 'ix_delivery_notes_return_against' });
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.string('returnKind', { length: 16 }).nullable();
      c.string('einvoiceRefNumber', { length: 20 }).nullable();
      c.string('einvoiceRefSeries', { length: 20 }).nullable();
      c.date('einvoiceRefDate').nullable();
      c.decimal('progressReturned', MONEY).nullable();
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.index(['isReturn', 'status'], {
        name: 'ix_sales_invoices_is_return_status',
      });
      c.index(['returnKind'], { name: 'ix_sales_invoices_return_kind' });
    });
    await builder.alterCollection('salesInvoiceItems', (c) => {
      c.decimal('returnedQty', MONEY).nullable();
    });
    await builder.alterCollection('salesInvoiceItems', (c) => {
      c.index(['salesInvoiceItem'], {
        name: 'ix_sales_invoice_items_sales_invoice_item',
      });
    });
  },

  async down({ builder }) {
    // Indexes first, in a change of their own: on SQLite one that also drops columns rebuilds the table before the index goes.
    await builder.alterCollection('salesInvoiceItems', (c) => {
      c.dropIndex('ix_sales_invoice_items_sales_invoice_item');
    });
    await builder.alterCollection('salesInvoiceItems', (c) => {
      c.dropFields('returnedQty');
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropIndex('ix_sales_invoices_return_kind');
      c.dropIndex('ix_sales_invoices_is_return_status');
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropFields(...INVOICE_COLUMNS);
    });
    await builder.alterCollection('deliveryNotes', (c) => {
      c.dropIndex('ix_delivery_notes_return_against');
    });
    await builder.alterCollection('deliveryNotes', (c) => {
      c.dropFields('returnReason');
    });
  },
});

export default migration;
