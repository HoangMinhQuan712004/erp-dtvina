import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Thông tư 133 in công thức ngay dưới tên mỗi dòng tổng của B01a, B01b, B01-DNNKLT, B01-DNSN, B02-DNN và B02-DNSN (Công báo 1103+1104),
 * ví dụ "TỔNG CỘNG TÀI SẢN (200 = 110 + 120 + 130 + 140 + 150 + 160 + 170 + 180)"; B02-DNN mã 10 in nguyên "(10= 01- 02)". Khuôn đã nạp thiếu phần
 * trong ngoặc; migration này thêm vào đúng 20 dòng và đúng khuôn, `down` trả lại tên cũ. Làm như 202612151740_b03_dnn_total_row_names.
 * Self-contained; chỉ đổi dòng còn đúng chữ cũ (dòng người dùng đã sửa tay giữ nguyên).
 */
const CHANGES: Array<{ template: string; row: string; oldName: string; newName: string }> = [
  { template: 'TT133 B01a-DNN Báo cáo tình hình tài chính', row: 'ms_200', oldName: 'TỔNG CỘNG TÀI SẢN', newName: 'TỔNG CỘNG TÀI SẢN (200 = 110 + 120 + 130 + 140 + 150 + 160 + 170 + 180)' },
  { template: 'TT133 B01a-DNN Báo cáo tình hình tài chính', row: 'ms_500', oldName: 'TỔNG CỘNG NGUỒN VỐN', newName: 'TỔNG CỘNG NGUỒN VỐN (500 = 300 + 400)' },
  { template: 'TT133 B01b-DNN Báo cáo tình hình tài chính', row: 'ms_100', oldName: 'A. TÀI SẢN NGẮN HẠN', newName: 'A. TÀI SẢN NGẮN HẠN (100 = 110 + 120 + 130 + 140 + 150)' },
  { template: 'TT133 B01b-DNN Báo cáo tình hình tài chính', row: 'ms_200', oldName: 'B. TÀI SẢN DÀI HẠN', newName: 'B. TÀI SẢN DÀI HẠN (200 = 210 + 220 + 230 + 240 + 250 + 260)' },
  { template: 'TT133 B01b-DNN Báo cáo tình hình tài chính', row: 'ms_300', oldName: 'TỔNG CỘNG TÀI SẢN', newName: 'TỔNG CỘNG TÀI SẢN (300 = 100 + 200)' },
  { template: 'TT133 B01b-DNN Báo cáo tình hình tài chính', row: 'ms_400', oldName: 'C. NỢ PHẢI TRẢ', newName: 'C. NỢ PHẢI TRẢ (400 = 410 + 420)' },
  { template: 'TT133 B01b-DNN Báo cáo tình hình tài chính', row: 'ms_500', oldName: 'D. VỐN CHỦ SỞ HỮU', newName: 'D. VỐN CHỦ SỞ HỮU (500 = 511 + 512 + 513 + 514 + 515 + 516 + 517)' },
  { template: 'TT133 B01b-DNN Báo cáo tình hình tài chính', row: 'ms_600', oldName: 'TỔNG CỘNG NGUỒN VỐN', newName: 'TỔNG CỘNG NGUỒN VỐN (600 = 400 + 500)' },
  { template: 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_10', oldName: '3. Doanh thu thuần về bán hàng và cung cấp dịch vụ', newName: '3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10= 01- 02)' },
  { template: 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_20', oldName: '5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ', newName: '5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11)' },
  { template: 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_30', oldName: '9. Lợi nhuận thuần từ hoạt động kinh doanh', newName: '9. Lợi nhuận thuần từ hoạt động kinh doanh (30 = 20 + 21 - 22 - 24)' },
  { template: 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_40', oldName: '12. Lợi nhuận khác', newName: '12. Lợi nhuận khác (40 = 31 - 32)' },
  { template: 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_50', oldName: '13. Tổng lợi nhuận kế toán trước thuế', newName: '13. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40)' },
  { template: 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_60', oldName: '15. Lợi nhuận sau thuế thu nhập doanh nghiệp', newName: '15. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51)' },
  { template: 'TT133 B01-DNNKLT Báo cáo tình hình tài chính', row: 'ms_200', oldName: 'TỔNG CỘNG TÀI SẢN', newName: 'TỔNG CỘNG TÀI SẢN (200 = 110 + 120 + 130 + 140 + 150 + 160 + 170)' },
  { template: 'TT133 B01-DNNKLT Báo cáo tình hình tài chính', row: 'ms_500', oldName: 'TỔNG CỘNG NGUỒN VỐN', newName: 'TỔNG CỘNG NGUỒN VỐN (500 = 300 + 400)' },
  { template: 'TT133 B01-DNSN Báo cáo tình hình tài chính', row: 'ms_200', oldName: 'TỔNG CỘNG TÀI SẢN', newName: 'TỔNG CỘNG TÀI SẢN (200 = 110 + 120 + 130 + 140 + 150 + 160)' },
  { template: 'TT133 B01-DNSN Báo cáo tình hình tài chính', row: 'ms_500', oldName: 'TỔNG CỘNG NGUỒN VỐN', newName: 'TỔNG CỘNG NGUỒN VỐN (500 = 300 + 400)' },
  { template: 'TT133 B02-DNSN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_05', oldName: '5. Lợi nhuận kế toán trước thuế', newName: '5. Lợi nhuận kế toán trước thuế (05 = 01 - 02 - 03 + 04)' },
  { template: 'TT133 B02-DNSN Báo cáo kết quả hoạt động kinh doanh', row: 'ms_07', oldName: '7. Lợi nhuận sau thuế thu nhập doanh nghiệp', newName: '7. Lợi nhuận sau thuế thu nhập doanh nghiệp (07 = 05 - 06)' },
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
  name: '202612151900_tt133_b01_b02_total_row_names',
  async up({ connection }) {
    await change(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await change(await connection.client<Knex>(), false);
  },
});
export default migration;
