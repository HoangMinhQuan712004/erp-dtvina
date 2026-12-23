import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Đi đường, nhận sau" needs a warehouse of type transit (ERPNext makes "Goods In Transit" with type Transit when it makes a
 * company). The default warehouse "Kho hàng đang chuyển" was made before the type column existed: it gets the type, and a
 * company that has chosen no transit warehouse takes it. A project whose short forms hide both boxes has no other way.
 */
const WAREHOUSE = 'default-warehouse-kho-hang-dang-chuyen';

const migration: MigrationDefinition = defineMigration({
  name: '202612301000_transit_warehouse',
  async up({ query }) {
    const found = await query
      .selectFrom('warehouses')
      .select(['id', 'warehouseType'])
      .where('id', '=', WAREHOUSE)
      .executeTakeFirst<{ id: string; warehouseType: string | null }>();
    if (!found || (found.warehouseType && found.warehouseType !== 'transit'))
      return;
    await query
      .updateTable('warehouses')
      .set({ warehouseType: 'transit' })
      .where('id', '=', WAREHOUSE)
      .execute();
    await query
      .updateTable('companies')
      .set({ defaultInTransitWarehouse: WAREHOUSE })
      .where('defaultInTransitWarehouse', 'is', null)
      .execute();
  },
  async down({ query }) {
    await query
      .updateTable('companies')
      .set({ defaultInTransitWarehouse: null })
      .where('defaultInTransitWarehouse', '=', WAREHOUSE)
      .execute();
    await query
      .updateTable('warehouses')
      .set({ warehouseType: null })
      .where('id', '=', WAREHOUSE)
      .execute();
  },
});

export default migration;
