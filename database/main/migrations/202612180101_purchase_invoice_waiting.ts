import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Two things the purchase invoice needs beyond 202612180100: `waitingAmount`, what the goods of a row that are not here
 * are worth (what a month end enters on 151), and the warehouse of the header as a relation, so that the list can name
 * and filter it. The column is nullable and the relation adds no constraint: no row is rewritten.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612180101_purchase_invoice_waiting',
  async up({ builder }) {
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.decimal('waitingAmount', { precision: 21, scale: 9 }).nullable();
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.belongsTo('setWarehouseRecord', 'warehouses', {
        foreignKey: 'setWarehouse',
        targetKey: 'id',
        constraints: false,
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields('setWarehouseRecord');
    });
    await builder.alterCollection('purchaseInvoiceItems', (c) => {
      c.dropFields('waitingAmount');
    });
  },
});

export default migration;
