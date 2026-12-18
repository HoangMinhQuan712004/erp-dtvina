import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Bảng kê thu mua hàng hoá, dịch vụ không có hoá đơn (docs/design/mua-hang-fields/dot-4-tra-hang-va-chi-phi.md, mục 3):
 * a purchase invoice with `purchaseKind` `buyingList`, the seller's facts taken on the day, the place of buying (a small
 * catalog), a note on every line, and the warning of cash from 5,000,000. The supplier already has `idNumber`, `phone` and
 * `address`; it gains only the place it usually buys at. Self-contained; `down` drops what `up` made and nothing else.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612220100_buying_lists',
  async up({ builder }) {
    await builder.createCollection('buyingPlaces', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('code', { length: 100 }).nullable();
      c.boolean('active').notNull().defaultTo(true);
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.text('searchText').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.string('name', { length: 255 }).notNull();
      c.text('address').nullable();
      c.primary('id', { name: 'pk_buying_places' });
      c.index(['createdAt', 'id'], { name: 'ix_buying_places_created' });
      c.unique(['code'], { name: 'uq_buying_places_code' });
      c.index(['active'], { name: 'ix_buying_places_active' });
      c.index(['ownerId'], { name: 'ix_buying_places_owner' });
      c.index(['name'], { name: 'ix_buying_places_name' });
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.string('purchaseKind', { length: 16 }).notNull().defaultTo('invoice');
      c.string('sellerName', { length: 255 }).nullable();
      c.text('sellerAddress').nullable();
      c.string('sellerIdNumber', { length: 32 }).nullable();
      c.string('sellerPhone', { length: 32 }).nullable();
      c.string('buyingPlace', { length: 64 }).nullable();
      c.string('buyerName', { length: 255 }).nullable();
      c.string('signerName', { length: 255 }).nullable();
      c.boolean('cashWarning').notNull().defaultTo(false);
      c.index(['purchaseKind'], { name: 'ix_purchase_invoices_kind' });
      c.index(['sellerIdNumber'], { name: 'ix_purchase_invoices_seller_id' });
      c.index(['buyingPlace'], { name: 'ix_purchase_invoices_place' });
      c.index(['cashWarning'], { name: 'ix_purchase_invoices_cash_warning' });
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.string('lineNote', { length: 255 }).nullable();
    });
    await builder.alterCollection('suppliers', (c) => {
      c.string('buyingPlace', { length: 64 }).nullable();
      c.index(['buyingPlace'], { name: 'ix_suppliers_buying_place' });
    });
  },
  async down({ builder }) {
    // The indexes go in a step of their own: dropped with their columns in one step, SQLite has no index left to drop.
    await builder.alterCollection('suppliers', (c) => {
      c.dropIndex('ix_suppliers_buying_place');
    });
    await builder.alterCollection('suppliers', (c) => {
      c.dropFields('buyingPlace');
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropFields('lineNote');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropIndex('ix_purchase_invoices_cash_warning');
      c.dropIndex('ix_purchase_invoices_place');
      c.dropIndex('ix_purchase_invoices_seller_id');
      c.dropIndex('ix_purchase_invoices_kind');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields(
        'purchaseKind',
        'sellerName',
        'sellerAddress',
        'sellerIdNumber',
        'sellerPhone',
        'buyingPlace',
        'buyerName',
        'signerName',
        'cashWarning',
      );
    });
    await builder.dropCollection('buyingPlaces');
  },
});

export default migration;
