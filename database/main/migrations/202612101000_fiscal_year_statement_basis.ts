import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Bộ báo cáo tài chính của từng năm tài chính (docs/design/accounting-fields/bctc-bo-sung.md mục 1): thông tư xét giả định hoạt động
 * liên tục "tại thời điểm báo cáo" (TT133 Điều 74, TT99 Điều 24), nên tình trạng lưu theo năm. Giá trị: goingConcern (đáp ứng giả định hoạt
 * động liên tục, mặc định), notGoingConcern (không đáp ứng), micro (doanh nghiệp siêu nhỏ, chỉ TT133). Mọi năm đã có là goingConcern, nên
 * không báo cáo nào đổi. Self-contained; `down` bỏ đúng cột này.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612101000_fiscal_year_statement_basis',
  async up({ builder }) {
    await builder.alterCollection('fiscalYears', (c) => {
      c.string('statementBasis', { length: 24 })
        .notNull()
        .defaultTo('goingConcern');
    });
  },
  async down({ builder }) {
    await builder.alterCollection('fiscalYears', (c) => {
      c.dropFields('statementBasis');
    });
  },
});

export default migration;
