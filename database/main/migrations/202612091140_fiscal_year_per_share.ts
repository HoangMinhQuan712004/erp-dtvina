import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Cách lấy số" B02 mã 70, 71 (TT99 B02-DN: lãi cơ bản, lãi suy giảm trên cổ phiếu). Hướng dẫn chỉ bắt buộc công ty cổ phần và dùng những số không
 * có trong sổ cái: số cổ phiếu phổ thông bình quân gia quyền của kỳ, số cổ phiếu phổ thông dự kiến phát hành thêm, số ước tính trích quỹ khen thưởng,
 * phúc lợi, và các khoản điều chỉnh lợi nhuận phân bổ cho cổ đông phổ thông. Công ty nhập năm nào ghi năm đó trên năm tài chính; năm chưa nhập số cổ
 * phiếu thì hai dòng để trống (không hiện). Self-contained; `down` bỏ đúng năm cột này.
 */
const COLUMNS = [
  'weightedOrdinaryShares',
  'potentialOrdinaryShares',
  'welfareFundProvision',
  'profitAdjustment',
  'dilutiveAdjustment',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612091140_fiscal_year_per_share',
  async up({ builder }) {
    await builder.alterCollection('fiscalYears', (c) => {
      for (const name of COLUMNS)
        c.decimal(name, { precision: 21, scale: 2 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('fiscalYears', (c) => {
      c.dropFields(...COLUMNS);
    });
  },
});

export default migration;
