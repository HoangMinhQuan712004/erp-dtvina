import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Tự nhắc đặt hàng (docs/design/mua-hang-fields/dot-3-yeu-cau-va-hoi-gia.md, mục 2 và 9): the reorder levels of an item,
 * the days it takes to arrive, the settings of the nightly run, how far an order may go past its request, and the contact
 * columns of a supplier (mục 9.5, one migration for both rounds).
 */
const MONEY = { precision: 21, scale: 9 } as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612190110_reorder_levels',
  async up({ builder }) {
    await builder.createCollection('itemReorders', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('warehouseGroup', { length: 64 }).nullable();
      c.string('warehouse', { length: 64 }).notNull();
      c.decimal('reorderLevel', MONEY).nullable();
      c.decimal('reorderQty', MONEY).nullable();
      c.string('purpose', { length: 16 }).notNull().defaultTo('purchase');
      c.string('fromWarehouse', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_item_reorders' });
      c.index(['documentId'], { name: 'ix_item_reorders_document' });
      c.index(['warehouse'], { name: 'ix_item_reorders_warehouse' });
      c.unique(['documentId', 'warehouse', 'purpose'], {
        name: 'uq_item_reorders_item_warehouse_purpose',
      });
    });
    await builder.alterCollection('items', (c) => {
      c.integer('leadTimeDays').notNull().defaultTo(0);
    });
    await builder.alterCollection('stockSettings', (c) => {
      c.boolean('autoReorder').notNull().defaultTo(false);
      c.string('reorderTime', { length: 5 }).notNull().defaultTo('06:00');
      c.string('reorderNotifyRole', { length: 64 }).nullable();
      // The company's day of the last finished run, so a tick after it does nothing.
      c.string('reorderRunDay', { length: 10 }).nullable();
    });
    await builder.alterCollection('buyingSettings', (c) => {
      c.decimal('overOrderAllowance', { precision: 9, scale: 4 })
        .notNull()
        .defaultTo(0);
    });
    await builder.alterCollection('suppliers', (c) => {
      c.string('email', { length: 255 }).nullable();
      c.string('phone', { length: 64 }).nullable();
      c.string('address', { length: 500 }).nullable();
      c.string('contactPerson', { length: 255 }).nullable();
      c.string('idNumber', { length: 32 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('suppliers', (c) => {
      c.dropFields('email', 'phone', 'address', 'contactPerson', 'idNumber');
    });
    await builder.alterCollection('buyingSettings', (c) => {
      c.dropFields('overOrderAllowance');
    });
    await builder.alterCollection('stockSettings', (c) => {
      c.dropFields(
        'autoReorder',
        'reorderTime',
        'reorderNotifyRole',
        'reorderRunDay',
      );
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields('leadTimeDays');
    });
    await builder.dropCollection('itemReorders');
  },
});

export default migration;
