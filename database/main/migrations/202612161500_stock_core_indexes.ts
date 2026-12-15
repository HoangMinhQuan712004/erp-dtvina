import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K1a follow-up: the indexes the document list asks of every filterable or catalog column (`tests/server/documents-indexes.test.ts`),
 * which `202612160900_stock_core` missed, and the relation the list sorts a warehouse's stock account by. Every index is
 * `IF NOT EXISTS`, so a database that already has one is not an error.
 *
 * - `items.isStockItem` (filterable), `itemDefaultRows.defaultInventoryAccount` and `itemGroupDefaultRows.defaultInventoryAccount`
 *   (catalog links of the default rows): leading indexes.
 * - `warehouses.account`: the `belongsTo` relation `accountRecord`, which also makes the index of its foreign key.
 */
const LEADING = [
  ['ix_items_is_stock_item', 'items', 'is_stock_item'],
  ['ix_item_default_rows_default_inventory_account', 'item_default_rows', 'default_inventory_account'],
  ['ix_item_group_default_rows_default_inventory_account', 'item_group_default_rows', 'default_inventory_account'],
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612161500_stock_core_indexes',
  async up({ builder, connection }) {
    await builder.alterCollection('warehouses', (c) => {
      c.belongsTo('accountRecord', 'accounts', {
        foreignKey: 'account',
        targetKey: 'id',
        constraints: false,
      });
    });
    const knex = await connection.client<Knex>();
    for (const [name, table, columns] of LEADING)
      await knex.raw(`CREATE INDEX IF NOT EXISTS ${name} ON ${table} (${columns})`);
  },
  async down({ builder, connection }) {
    await builder.alterCollection('warehouses', (c) => {
      c.dropFields('accountRecord');
    });
    const knex = await connection.client<Knex>();
    // The index the relation made for its foreign key.
    await knex.raw('DROP INDEX IF EXISTS idx_warehouses_account');
    for (const [name] of [...LEADING].reverse()) await knex.raw(`DROP INDEX IF EXISTS ${name}`);
  },
});

export default migration;
