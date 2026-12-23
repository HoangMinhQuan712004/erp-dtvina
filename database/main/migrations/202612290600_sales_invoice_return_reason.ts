import { defineMigration } from '@nocobase/db';

/**
 * A return invoice says why the goods come back, the same words its delivery note keeps (chủ dự án 2026-12-22, form
 * "Khách trả hàng"): one confirmation makes both. Self-contained: the column is written out here.
 */
const migration = defineMigration({
  name: '202612290600_sales_invoice_return_reason',

  async up({ builder }) {
    await builder.alterCollection('salesInvoices', (c) => {
      c.string('returnReason', { length: 255 }).nullable();
    });
  },

  async down({ builder }) {
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropFields('returnReason');
    });
  },
});

export default migration;
