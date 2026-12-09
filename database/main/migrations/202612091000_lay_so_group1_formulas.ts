import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * "Cách lấy số" nhóm 1 (nhóm/tài khoản sai và công thức). Self-contained; `down` trả đúng công thức cũ.
 *
 * - TT99 B02 mã 22, 23: doanh thu/chi phí tài chính tách chênh lệch tỷ giá thuần (nguồn tt99.fxSplit).
 * - TT99 B02 mã 31, 32 và TT133 B02 mã 31, 32: thanh lý TSCĐ ghi tổng (711/811), báo cáo lấy chênh lệch (nguồn disposalSplit).
 * - TT99 B01 mã 320 thêm dư Có chi tiết 138 (hướng dẫn: "số dư Có chi tiết của các tài khoản 338, 138, 344"). 1381 và 1383 chỉ còn dòng tài sản bên Nợ (balanceBySide), dư Có đi sang mã 320. 344 dư Nợ giữ ở mã 135 để B01 cân.
 * - B03 gián tiếp TT99 mã 09/11 và TT133 mã 10/12: thêm thay đổi số dư "trái bên" theo từng đối tượng (331 dư Nợ, 131 dư Có).
 * - TT133 B02 mã 02: các khoản giảm trừ chỉ gồm Nợ 511 đối ứng Có 111, 112, 131 (requireCounter), bỏ loại trừ 333.
 * - TT133 B01a mã 134/315 và B01b mã 133/415: loại các tài khoản (335, 3368 ở bên Nợ; 1368, 141 ở bên Có)
 *   không thuộc dòng theo hướng dẫn lập. 1381 và 1386 dư Có không có dòng nào trong hướng dẫn và thông tư không cấm số dư Có,
 *   nên giữ ở mã 315 để B01 vẫn cân.
 */
interface Whole {
  template: string;
  row: string;
  up: { source: string; formula: string };
  down: { source: string; formula: string };
}
interface Patch {
  template: string;
  row: string;
  key: string;
  value: unknown;
}

const FX = (kind: string) =>
  JSON.stringify({
    source: 'tt99.fxSplit',
    params: {
      kind,
      incomeCategories: ['TT99-B02-22 Doanh thu hoạt động tài chính'],
      expenseCategories: ['TT99-B02-23 Chi phí tài chính', 'TT99-B02-24 Chi phí đi vay'],
    },
  });
const SPLIT = (source: string, kind: string, category: string, framework: string) =>
  JSON.stringify({ source, params: { kind, categories: [category], framework } });
const PL = (source: string, category: string, side: string) =>
  JSON.stringify({ source, params: { categories: [category], side, excludeCounter: ['911'] } });

const T99_B01_NAME = 'TT99 B01-DN Báo cáo tình hình tài chính';
const T99_B02 = 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh';
const T133_B02 = 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh';

const BAL = (category: string) =>
  JSON.stringify({ source: 'tt99.balanceBySide', params: { categories: [category], side: 'debit' } });
const BYCAT = (category: string) => JSON.stringify(['account_category', '=', category]);
const C137 = 'TT99-137 Tài sản thiếu chờ xử lý';
const C163 = 'TT99-163 Thuế và các khoản khác phải thu Nhà nước';

const WHOLE: Whole[] = [
  { template: T99_B01_NAME, row: 'ms_137', up: { source: 'customSource', formula: BAL(C137) }, down: { source: 'accountData', formula: BYCAT(C137) } },
  { template: T99_B01_NAME, row: 'h163_ad', up: { source: 'customSource', formula: BAL(C163) }, down: { source: 'accountData', formula: BYCAT(C163) } },
  {
    template: T99_B02,
    row: 'ms_22',
    up: { source: 'customSource', formula: FX('income') },
    down: { source: 'customSource', formula: PL('tt99.plMovement', 'TT99-B02-22 Doanh thu hoạt động tài chính', 'credit') },
  },
  {
    template: T99_B02,
    row: 'ms_23',
    up: { source: 'customSource', formula: FX('expense') },
    down: { source: 'calculatedAmount', formula: 'h23_a+h23_b' },
  },
  {
    template: T99_B02,
    row: 'ms_31',
    up: { source: 'customSource', formula: SPLIT('tt99.disposalSplit', 'income', 'TT99-B02-31 Thu nhập khác', 'tt99') },
    down: { source: 'customSource', formula: PL('tt99.plMovement', 'TT99-B02-31 Thu nhập khác', 'credit') },
  },
  {
    template: T99_B02,
    row: 'ms_32',
    up: { source: 'customSource', formula: SPLIT('tt99.disposalSplit', 'expense', 'TT99-B02-32 Chi phí khác', 'tt99') },
    down: { source: 'customSource', formula: PL('tt99.plMovement', 'TT99-B02-32 Chi phí khác', 'debit') },
  },
  {
    template: T133_B02,
    row: 'ms_31',
    up: { source: 'customSource', formula: SPLIT('fs.disposalSplit', 'income', 'TT133-B02-31 Thu nhập khác', 'tt133') },
    down: { source: 'customSource', formula: PL('fs.plMovement', 'TT133-B02-31 Thu nhập khác', 'credit') },
  },
  {
    template: T133_B02,
    row: 'ms_32',
    up: { source: 'customSource', formula: SPLIT('fs.disposalSplit', 'expense', 'TT133-B02-32 Chi phí khác', 'tt133') },
    down: { source: 'customSource', formula: PL('fs.plMovement', 'TT133-B02-32 Chi phí khác', 'debit') },
  },
];

const B01A = 'TT133 B01a-DNN Báo cáo tình hình tài chính';
const B01B = 'TT133 B01b-DNN Báo cáo tình hình tài chính';
const DEBIT_OUT = ['335', '3368'];
const CREDIT_OUT = ['1368', '141'];

/** Tham số thêm vào công thức JSON hiện có (down: bỏ khoá). */
const T99_B03 = 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)';
const T133_B03 = 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)';
const ADV99 = { receivable: ['TT99-131 Phải thu của khách hàng'], payable: ['TT99-311 Phải trả người bán'] };
const ADV133 = { receivable: ['TT133-131 Phải thu của khách hàng'], payable: ['TT133-411 Phải trả người bán'] };
const PATCHES: Patch[] = [
  { template: T99_B03, row: 'ms_09', key: 'advances', value: ADV99 },
  { template: T99_B03, row: 'ms_11', key: 'advances', value: ADV99 },
  { template: T99_B03, row: 'ms_09', key: 'excludeInvestingPayables', value: true },
  { template: T133_B03, row: 'ms_10', key: 'excludeInvestingPayables', value: true },
  { template: T133_B03, row: 'ms_10', key: 'advances', value: ADV133 },
  { template: T133_B03, row: 'ms_12', key: 'advances', value: ADV133 },
  { template: B01A, row: 'ms_134', key: 'excludeAccounts', value: DEBIT_OUT },
  { template: B01A, row: 'ms_315', key: 'excludeAccounts', value: CREDIT_OUT },
  { template: B01B, row: 'ms_133', key: 'excludeAccounts', value: DEBIT_OUT },
  { template: B01B, row: 'ms_415', key: 'excludeAccounts', value: CREDIT_OUT },
  { template: T99_B01_NAME, row: 'ms_320', key: 'includeAccounts', value: ['138'] },
  { template: T133_B02, row: 'ms_02', key: 'requireCounter', value: ['111', '112', '131'] },
];

async function rowOf(knex: Knex, template: string, row: string) {
  const t = (await knex('financial_report_templates').where('name', template).first()) as { id: string } | undefined;
  if (!t) return null;
  const r = (await knex('financial_report_rows').where({ document_id: t.id, reference_code: row }).first()) as
    | { id: string; calculation_formula: string | null }
    | undefined;
  return r ? { templateId: t.id, row: r } : null;
}

async function change(knex: Knex, up: boolean): Promise<void> {
  if (!(await knex.schema.hasTable('financial_report_templates'))) return;
  const touched = new Set<string>();
  for (const w of WHOLE) {
    const found = await rowOf(knex, w.template, w.row);
    if (!found) continue;
    const to = up ? w.up : w.down;
    await knex('financial_report_rows')
      .where('id', found.row.id)
      .update({ data_source: to.source, calculation_formula: to.formula });
    touched.add(found.templateId);
  }
  for (const p of PATCHES) {
    const found = await rowOf(knex, p.template, p.row);
    if (!found?.row.calculation_formula) continue;
    const formula = JSON.parse(found.row.calculation_formula) as { params: Record<string, unknown> };
    if (up) formula.params[p.key] = p.value;
    else delete formula.params[p.key];
    // TT133 B02 mã 02: bản cũ loại trừ thêm 333 (lúc up đã thay bằng requireCounter).
    if (p.key === 'requireCounter') formula.params.excludeCounter = up ? ['911'] : ['911', '333'];
    await knex('financial_report_rows')
      .where('id', found.row.id)
      .update({ calculation_formula: JSON.stringify(formula) });
    touched.add(found.templateId);
  }
  if (touched.size)
    await knex('financial_report_templates').whereIn('id', [...touched]).update({ updated_at: new Date() });
}

const migration: MigrationDefinition = defineMigration({
  name: '202612091000_lay_so_group1_formulas',
  async up({ connection }) {
    await change(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await change(await connection.client<Knex>(), false);
  },
});

export default migration;
