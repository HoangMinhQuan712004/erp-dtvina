import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Thông tư 99/2025/TT-BTC, phần "Kết cấu và nội dung phản ánh" của từng tài khoản: 16 tài khoản chỉ có số dư MỘT bên (không có câu
 * "có thể có số dư bên ..."), nên số dư của chúng phải luôn nằm ở bên đó (`balance_must_be`, posting.ts từ chối bút toán làm nó đổi bên).
 * Self-contained: numbers and sides are written out here. Only the company that loaded `vn_tt99_2025` is touched, and only an account whose
 * `balance_must_be` is still empty (a side someone chose is kept). `down` empties the 16.
 *
 * Nợ:  1362, 1363, 1368 (TK 136, Công báo 1565 + 1566, tr. 78), 1388 (TK 138, tr. 84), 141 (tr. 90), 244 (Công báo 1569 + 1570, tr. 63).
 * Có:  335 (Công báo 1571 + 1572, tr. 6), 3362, 3363, 3368 (TK 336, tr. 8), 3412 (TK 341, tr. 25), 3431 (TK 343, tr. 36),
 *      3521, 3522, 3523, 3525 (TK 352, tr. 52).
 * Not 3387: the circular says Tài khoản 338 "có thể có số dư bên Nợ" (Công báo 1571 + 1572, tr. 15).
 */
const SIDES: readonly [string, readonly string[]][] = [
  ['debit', ['1362', '1363', '1368', '1388', '141', '244']],
  [
    'credit',
    ['335', '3362', '3363', '3368', '3412', '3431', '3521', '3522', '3523', '3525'],
  ],
];

const loaded = async (knex: Knex): Promise<boolean> => {
  const company = (await knex('companies').where('id', 'main').first()) as
    | { chart_of_accounts?: unknown }
    | undefined;
  return company?.chart_of_accounts === 'vn_tt99_2025';
};

const migration: MigrationDefinition = defineMigration({
  name: '202612090200_tt99_balance_must_be',
  async up({ connection }) {
    const knex = await connection.client<Knex>();
    if (!(await loaded(knex))) return;
    for (const [side, numbers] of SIDES)
      await knex('accounts')
        .whereIn('account_number', [...numbers])
        .whereNull('balance_must_be')
        .update({ balance_must_be: side });
  },
  async down({ connection }) {
    const knex = await connection.client<Knex>();
    if (!(await loaded(knex))) return;
    for (const [side, numbers] of SIDES)
      await knex('accounts')
        .whereIn('account_number', [...numbers])
        .where('balance_must_be', side)
        .update({ balance_must_be: null });
  },
});

export default migration;
