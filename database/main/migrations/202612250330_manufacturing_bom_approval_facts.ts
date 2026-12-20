import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Sản xuất đợt 1: what the record's side column says about an approved BOM and its cost (docs/design/san-xuat-fields/dot-1-bom.md,
 * "Dùng" and "Cập nhật giá"): who approved it and when (`approvedById`, `approvedAt`, written by the approval step), and when its cost
 * was last renewed from today's averages and hour rates (`costUpdatedAt`, ERPNext "Update Cost", bom.py `update_cost`). Self-contained;
 * `down` drops the three columns.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612250330_manufacturing_bom_approval_facts',

  async up({ builder }) {
    await builder.alterCollection('boms', (c) => {
      c.string('approvedById', { length: 64 }).nullable();
      c.datetime('approvedAt').nullable();
      c.datetime('costUpdatedAt').nullable();
    });
  },

  async down({ builder }) {
    await builder.alterCollection('boms', (c) => {
      c.dropFields('approvedById', 'approvedAt', 'costUpdatedAt');
    });
  },
});

export default migration;
