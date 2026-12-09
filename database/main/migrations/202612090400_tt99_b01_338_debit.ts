import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B01 mã 135 "Phải thu ngắn hạn khác": hướng dẫn lấy "số dư Nợ chi tiết của ... Tài khoản 338 - Phải trả, phải nộp khác", tức mọi tài khoản
 * chi tiết của 338, kể cả 3387 (nhóm TT99-319). Dòng chỉ đọc 3381 đến 3386 và 3388 (TT99-320) nên dư Nợ của 3387 không vào dòng nào.
 * Migration thêm nhóm TT99-319 vào danh sách nhóm của dòng (chỉ bên Nợ, bên Có của 3387 vẫn ở mã 319 và 336). Self-contained; `down` bỏ lại.
 */
const TEMPLATE = 'TT99 B01-DN Báo cáo tình hình tài chính';
const ROW = 'ms_135';
const CATEGORY = 'TT99-319 Doanh thu chờ phân bổ';

async function change(knex: Knex, add: boolean): Promise<void> {
  if (!(await knex.schema.hasTable('financial_report_templates'))) return;
  const template = (await knex('financial_report_templates').where('name', TEMPLATE).first()) as { id: string } | undefined;
  if (!template) return;
  const row = (await knex('financial_report_rows')
    .where({ document_id: template.id, reference_code: ROW })
    .first()) as { id: string; calculation_formula: string | null } | undefined;
  if (!row?.calculation_formula) return;
  const formula = JSON.parse(row.calculation_formula) as { source: string; params: { categories?: string[] } };
  if (formula.source !== 'tt99.balanceBySide' || !formula.params.categories) return;
  const rest = formula.params.categories.filter((c) => c !== CATEGORY);
  if (add) {
    const at = rest.findIndex((c) => c.startsWith('TT99-320'));
    rest.splice(at < 0 ? rest.length : at, 0, CATEGORY);
  }
  formula.params.categories = rest;
  await knex('financial_report_rows').where('id', row.id).update({ calculation_formula: JSON.stringify(formula) });
  await knex('financial_report_templates').where('id', template.id).update({ updated_at: new Date() });
}

const migration: MigrationDefinition = defineMigration({
  name: '202612090400_tt99_b01_338_debit',
  async up({ connection }) {
    await change(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await change(await connection.client<Knex>(), false);
  },
});

export default migration;
