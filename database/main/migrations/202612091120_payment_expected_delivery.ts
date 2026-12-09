import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Cách lấy số" nhóm 3: `paymentEntries.expectedDeliveryDate`, ngày dự kiến giao hàng (phiếu thu của người mua) hoặc nhận hàng (phiếu chi cho người bán)
 * của khoản ứng trước. Hướng dẫn B01 chia "Người mua trả tiền trước" và "Trả trước cho người bán" ngắn hạn / dài hạn theo thời hạn giao nhận; sổ thanh toán
 * của phiếu mang ngày này làm ngày đến hạn (`dueDate`), nên báo cáo chia được khoản ứng trước. Self-contained; `down` bỏ đúng cột này.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612091120_payment_expected_delivery',
  async up({ builder }) {
    await builder.alterCollection('paymentEntries', (c) => {
      c.date('expectedDeliveryDate').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('paymentEntries', (c) => {
      c.dropFields('expectedDeliveryDate');
    });
  },
});

export default migration;
