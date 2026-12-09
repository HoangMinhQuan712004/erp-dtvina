import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Cách lấy số" nhóm 3 và 4: dữ liệu kỳ hạn và cờ phân loại trên tài khoản chi tiết của công ty.
 * Self-contained: mọi cột được viết ra đây; `down` bỏ đúng những gì `up` thêm.
 *
 * Trên bảng `accounts` (tài khoản chi tiết công ty tự mở, TT99 Điều 11 khoản 2, TT133 Điều 10 đã sửa bởi TT46/2025):
 * - `originalTermMonths`: kỳ hạn gốc tính từ ngày đầu tư hoặc ngày phát sinh (tháng). Chỉ dùng cho các dòng hướng dẫn nói "kỳ hạn gốc" (tương đương tiền
 *   không quá 3 tháng, chi phí chờ phân bổ 242 không quá 12 tháng).
 * - `restrictedUse`: tiền và tương đương tiền bị hạn chế sử dụng (theo bản chất, không theo thời gian).
 * - `liabilityClass`: cổ phiếu ưu đãi phân loại là nợ phải trả (41112 của TT99, 4111 của TT133).
 * - `cashFlowRole`: vai trò của tài khoản chi tiết trong báo cáo lưu chuyển tiền tệ (`interest` lãi vay, `investing` đầu tư, `financing` tài chính): tiền chi qua
 *   tài khoản này vào dòng tương ứng của B03 (mã 04, 21, 36 hoặc 35) và không tính vào biến động phải thu, phải trả của hoạt động kinh doanh.
 * - `provisionFor`: số hiệu tài khoản tài sản (và các tài khoản con của nó) mà khoản dự phòng này lập cho; dự phòng kế thừa kỳ hạn của tài sản đó.
 * Bảng con `accountTermSchedules` (ngày đến hạn, số tiền): lịch trả còn lại của khoản; kỳ hạn còn lại được tính tại ngày báo cáo từ lịch này.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612091100_account_term_data',
  async up({ builder }) {
    await builder.createCollection('accountTermSchedules', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.date('dueDate').notNull();
      c.decimal('amount', { precision: 21, scale: 9 }).notNull().defaultTo(0);
      c.primary('id', { name: 'pk_account_term_schedules' });
      c.index(['documentId'], { name: 'ix_account_term_schedules_document' });
      c.index(['documentId', 'dueDate'], { name: 'ix_account_term_schedules_due' });
    });
    await builder.alterCollection('accounts', (c) => {
      c.integer('originalTermMonths').nullable();
      c.boolean('restrictedUse').notNull().defaultTo(false);
      c.boolean('liabilityClass').notNull().defaultTo(false);
      c.string('provisionFor', { length: 32 }).nullable();
      c.string('cashFlowRole', { length: 16 }).nullable();
      c.hasMany('termSchedule', 'accountTermSchedules', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
  },
  async down({ builder }) {
    await builder.alterCollection('accounts', (c) => {
      c.dropFields('termSchedule', 'originalTermMonths', 'restrictedUse', 'liabilityClass', 'provisionFor', 'cashFlowRole');
    });
    await builder.dropCollection('accountTermSchedules');
  },
});

export default migration;
