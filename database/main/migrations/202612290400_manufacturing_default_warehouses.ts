import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The workshop and the finished goods warehouse of Thiết lập sản xuất, filled where still empty with the two warehouses every new
 * company is given (ERPNext fills them when it makes the company). A work order then needs neither typed. A warehouse that was
 * deleted, switched off or turned into a group is not used. A new installation gets them from the first setup
 * (`server/catalogs/default-masters/install.ts`). `down` does nothing: a choice of a person cannot be told from this one.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612290400_manufacturing_default_warehouses',
  async up({ query }) {
    for (const [field, id] of [
      ['defaultWipWarehouseId', 'default-warehouse-kho-san-xuat-do-dang'],
      ['defaultFgWarehouseId', 'default-warehouse-kho-thanh-pham'],
    ] as const) {
      const rows = await query
        .selectFrom('warehouses')
        .select(['id'])
        .where('id', '=', id)
        .where('active', '=', true)
        .where('isGroup', '=', false)
        .execute<{ id: string }>();
      if (!rows.length) continue;
      await query
        .updateTable('manufacturingSettings')
        .set({ [field]: id })
        .where(field, 'is', null)
        .execute();
    }
  },
  async down(): Promise<void> {},
});
export default migration;
