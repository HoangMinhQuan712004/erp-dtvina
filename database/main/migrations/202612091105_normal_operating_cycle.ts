import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Cách lấy số" nhóm 3: `accountSettings.normalOperatingCycleMonths`, chu kỳ kinh doanh thông thường (tháng, tối thiểu 12, mặc định 12).
 * Hướng dẫn lập các dòng ngắn hạn / dài hạn của B01 TT99 và TT133 nói "từ 12 tháng trở xuống hoặc trong một chu kỳ kinh doanh thông thường";
 * chu kỳ dài hơn 12 tháng thì mốc ngắn hạn là chu kỳ đó. Self-contained; `down` bỏ đúng cột này.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612091105_normal_operating_cycle',
  async up({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.integer('normalOperatingCycleMonths').notNull().defaultTo(12);
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accountSettings', (c) => {
      c.dropFields('normalOperatingCycleMonths');
    });
  },
});

export default migration;
