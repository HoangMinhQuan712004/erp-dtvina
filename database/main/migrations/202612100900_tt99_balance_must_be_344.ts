import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Thông tư 99/2025/TT-BTC, Tài khoản 344 - Nhận ký quỹ, ký cược, "Kết cấu và nội dung phản ánh" (Công báo 1571 + 1572, tr. 45-46):
 * chỉ ghi "Số dư bên Có: Số tiền nhận ký quỹ, ký cược chưa trả tại thời điểm kết thúc kỳ kế toán", nên số dư của 344 phải luôn nằm bên Có
 * (`balance_must_be`). Self-contained, như đợt 16 tài khoản (202612090200). Chỉ công ty đã nạp `vn_tt99_2025`, và chỉ khi
 * `balance_must_be` còn trống (bên đã chọn thì giữ). `down` làm trống 344.
 */
const loaded = async (knex: Knex): Promise<boolean> => {
  const company = (await knex('companies').where('id', 'main').first()) as
    | { chart_of_accounts?: unknown }
    | undefined;
  return company?.chart_of_accounts === 'vn_tt99_2025';
};

const migration: MigrationDefinition = defineMigration({
  name: '202612100900_tt99_balance_must_be_344',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    if (!(await loaded(knex))) return;
    await knex('accounts')
      .where('account_number', '344')
      .whereNull('balance_must_be')
      .update({ balance_must_be: 'credit' });
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    if (!(await loaded(knex))) return;
    await knex('accounts')
      .where('account_number', '344')
      .where('balance_must_be', 'credit')
      .update({ balance_must_be: null });
  },
});

export default migration;
