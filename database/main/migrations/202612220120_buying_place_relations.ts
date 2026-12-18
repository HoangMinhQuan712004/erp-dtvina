import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The relation a list reads the place of buying through, on the sheet and on the supplier (the column of 202612220100 names a record
 * of the catalog `buyingPlaces`; a list sorts it by the place's code). Self-contained; `down` drops the two relations.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612220120_buying_place_relations',
  async up({ builder }) {
    for (const collection of ['purchaseInvoices', 'suppliers'])
      await builder.alterCollection(collection, (c) => {
        c.belongsTo('buyingPlaceRecord', 'buyingPlaces', {
          foreignKey: 'buyingPlace',
          targetKey: 'id',
          constraints: false,
        });
      });
  },
  async down({ builder }) {
    for (const collection of ['suppliers', 'purchaseInvoices'])
      await builder.alterCollection(collection, (c) => {
        c.dropFields('buyingPlaceRecord');
      });
  },
});

export default migration;
