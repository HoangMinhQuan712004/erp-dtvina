import { defineMigration } from '@nocobase/db';

/**
 * Bán hàng dot 3 (docs/design/ban-hang-fields/dot-3-hoa-don.md 3): the two customer boxes of ERPNext's customer.json, `so_required` and
 * `dn_required` ("Allow Sales Invoice Creation Without Sales Order / Delivery Note"). When Thiết lập bán hàng asks for an order or a note
 * on every invoice, a customer with the box on is let off (sales_invoice.py `so_dn_required`, 975-977). Self-contained.
 */
const migration = defineMigration({
  name: '202612270200_customers_so_dn_required',

  async up({ builder }) {
    await builder.alterCollection('customers', (c) => {
      c.boolean('soRequired').notNull().defaultTo(false);
      c.boolean('dnRequired').notNull().defaultTo(false);
    });
  },

  async down({ builder }) {
    await builder.alterCollection('customers', (c) => {
      c.dropFields('soRequired', 'dnRequired');
    });
  },
});

export default migration;
