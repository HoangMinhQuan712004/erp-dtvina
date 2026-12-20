import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Bán hàng, dot 1: the quotation and the sales order get `contactEmail`, the email of the person to contact on the customer's side
 * (ERPNext Quotation `contact_email`, quotation.json 335-341, a field of type Email next to `contact_person`). This application has no
 * address book of contacts of its own yet, so the address is kept on the document: taken from the customer when a customer is chosen,
 * edited by hand, copied from the quotation to the order made from it, and offered ticked in the box that sends the quotation.
 * Self-contained; `down` drops the two columns.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612250500_sales_contact_email',

  async up({ builder }) {
    await builder.alterCollection('quotations', (c) => {
      c.string('contactEmail', { length: 255 }).nullable();
    });
    await builder.alterCollection('salesOrders', (c) => {
      c.string('contactEmail', { length: 255 }).nullable();
    });
  },

  async down({ builder }) {
    await builder.alterCollection('quotations', (c) => {
      c.dropFields('contactEmail');
    });
    await builder.alterCollection('salesOrders', (c) => {
      c.dropFields('contactEmail');
    });
  },
});

export default migration;
