import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Thông tư 133 mẫu B03-DNN in công thức ngay trong tên hai dòng tổng: "Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)" và
 * "Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)" (Công báo 1105+1106). Khuôn đã nạp thiếu phần trong ngoặc; migration này thêm vào
 * đúng dòng và đúng khuôn, `down` trả lại tên cũ. Self-contained; chỉ đổi dòng còn đúng chữ cũ (dòng người dùng đã sửa tay giữ nguyên).
 */
const DIRECT = 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)';
const INDIRECT = 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)';
const CHANGES: Array<{ template: string; row: string; oldName: string; newName: string }> = [
  {
    template: DIRECT,
    row: 'ms_50',
    oldName: 'Lưu chuyển tiền thuần trong kỳ',
    newName: 'Lưu chuyển tiền thuần trong kỳ (50 = 20 + 30 + 40)',
  },
  {
    template: DIRECT,
    row: 'ms_70',
    oldName: 'Tiền và tương đương tiền cuối kỳ',
    newName: 'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)',
  },
  {
    template: INDIRECT,
    row: 'ms_70',
    oldName: 'Tiền và tương đương tiền cuối kỳ',
    newName: 'Tiền và tương đương tiền cuối kỳ (70 = 50 + 60 + 61)',
  },
];

async function change(knex: Knex, up: boolean): Promise<void> {
  if (!(await knex.schema.hasTable('financial_report_templates'))) return;
  const touched = new Set<string>();
  for (const c of CHANGES) {
    const tpl = (await knex('financial_report_templates').where('name', c.template).first()) as { id: string } | undefined;
    if (!tpl) continue;
    const done = await knex('financial_report_rows')
      .where({ document_id: tpl.id, reference_code: c.row, display_name: up ? c.oldName : c.newName })
      .update({ display_name: up ? c.newName : c.oldName });
    if (done) touched.add(tpl.id);
  }
  if (touched.size) await knex('financial_report_templates').whereIn('id', [...touched]).update({ updated_at: new Date() });
}

const migration: MigrationDefinition = defineMigration({
  name: '202612151740_b03_dnn_total_row_names',
  async up({ connection }) {
    await change(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await change(await connection.client<Knex>(), false);
  },
});
export default migration;
