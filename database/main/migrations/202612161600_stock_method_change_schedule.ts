import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K2u-b, a change of method set for a day to come (docs/design/kho-fields/k1-phuong-phap.md 4.9, decision Q12: "đặt lịch đổi từ đầu năm").
 *
 * `inventoryMethodChanges.appliedAt`: the instant the column the change writes (the item's or the company's valuation method) took its
 * new value. A change whose day has not come yet is stored with it empty and waits; the stock core reads the method of a row by its
 * posting day (`methodOn`), so the row posted on or after the day is valued by the new method even before the column is written.
 * Every change made before this migration was written on the spot: they take their `createdAt`.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612161600_stock_method_change_schedule',
  async up({ builder, connection }) {
    await builder.alterCollection('inventoryMethodChanges', (c) => {
      c.datetime('appliedAt').nullable();
    });
    const knex = await connection.client<Knex>();
    await knex('inventory_method_changes').update({ applied_at: knex.ref('created_at') });
  },
  async down({ builder }) {
    await builder.alterCollection('inventoryMethodChanges', (c) => {
      c.dropFields('appliedAt');
    });
  },
});

export default migration;
