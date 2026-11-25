import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The fields the owner added to the catalogs on 2026-11-25 (docs/design/catalogs.md, "Đợt 2"):
 *
 * - `uoms.wholeNumber`: a unit that counts whole things only.
 * - `items.standardPrice`, `maxDiscount` (percent, 0 to 100), `defaultWarehouse` and `description`.
 * - `customerGroups.defaultPriceList` and `customers.defaultPriceList`, `onHold`, `holdReason`.
 *
 * A column naming another catalog record is indexed and has its `belongsTo('<field>Record')`, as in the table
 * migration (`.agents/rules/documents.md`), since deleting the named record looks the column up. `onHold` and
 * `wholeNumber` are not null with a default of false, so every record that exists reads false. None of these is
 * searched, so `searchText` is unchanged. `down` drops each relation and column, which takes its index along.
 *
 * Self-contained: the fields are written out here, never imported from the type declarations.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611251200_catalog_extra_fields',
  async up({ builder }) {
    await builder.alterCollection('uoms', (c) => {
      c.boolean('wholeNumber').notNull().defaultTo(false);
    });
    await builder.alterCollection('items', (c) => {
      c.decimal('standardPrice', { precision: 18, scale: 2 }).nullable();
      c.decimal('maxDiscount', { precision: 5, scale: 2 }).nullable();
      c.string('defaultWarehouse', { length: 64 }).nullable();
      c.text('description').nullable();
      c.belongsTo('defaultWarehouseRecord', 'warehouses', {
        foreignKey: 'defaultWarehouse',
        targetKey: 'id',
        constraints: false,
      });
      c.index(['defaultWarehouse'], { name: 'ix_items_default_warehouse' });
    });
    await builder.alterCollection('customerGroups', (c) => {
      c.string('defaultPriceList', { length: 64 }).nullable();
      c.belongsTo('defaultPriceListRecord', 'priceLists', {
        foreignKey: 'defaultPriceList',
        targetKey: 'id',
        constraints: false,
      });
      c.index(['defaultPriceList'], {
        name: 'ix_customer_groups_default_price_list',
      });
    });
    await builder.alterCollection('customers', (c) => {
      c.string('defaultPriceList', { length: 64 }).nullable();
      c.boolean('onHold').notNull().defaultTo(false);
      c.string('holdReason', { length: 255 }).nullable();
      c.belongsTo('defaultPriceListRecord', 'priceLists', {
        foreignKey: 'defaultPriceList',
        targetKey: 'id',
        constraints: false,
      });
      c.index(['defaultPriceList'], {
        name: 'ix_customers_default_price_list',
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('customers', (c) => {
      c.dropFields(
        'defaultPriceListRecord',
        'defaultPriceList',
        'onHold',
        'holdReason',
      );
    });
    await builder.alterCollection('customerGroups', (c) => {
      c.dropFields('defaultPriceListRecord', 'defaultPriceList');
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields(
        'defaultWarehouseRecord',
        'defaultWarehouse',
        'standardPrice',
        'maxDiscount',
        'description',
      );
    });
    await builder.alterCollection('uoms', (c) => {
      c.dropFields('wholeNumber');
    });
  },
});

export default migration;
