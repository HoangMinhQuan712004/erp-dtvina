import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Sản xuất, dot 1 (docs/design/san-xuat-fields/dot-1-bom.md, 2.6): the switch "Bật công đoạn và phiếu công đoạn" of Thiết lập sản xuất
 * (ERPNext Manufacturing Settings `enable_operations_and_job_cards`, manufacturing_settings.json 264-269, default 0). While it is off a
 * BOM cannot be given operations (`bom.py` `validate_operations_enabled_in_manufacturing_settings`, 829-839); a BOM that already has
 * them keeps them. Self-contained; `down` drops the column.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612250310_manufacturing_operations_switch',

  async up({ builder }) {
    await builder.alterCollection('manufacturingSettings', (c) => {
      c.boolean('enableOperationsAndJobCards').notNull().defaultTo(false);
    });
  },

  async down({ builder }) {
    await builder.alterCollection('manufacturingSettings', (c) => {
      c.dropFields('enableOperationsAndJobCards');
    });
  },
});

export default migration;
