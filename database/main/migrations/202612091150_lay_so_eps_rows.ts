import { randomUUID } from 'node:crypto';
import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * "Cách lấy số" B02-DN TT99 mã 70, 71 (lãi cơ bản, lãi suy giảm trên cổ phiếu): công thức (lợi nhuận sau thuế mã 60 + điều chỉnh) / số cổ phiếu, đọc
 * số cổ phiếu và các khoản điều chỉnh nhập trên năm tài chính (migration 202612091140_fiscal_year_per_share). Năm chưa nhập số cổ phiếu thì hai dòng
 * trống và ẩn (hướng dẫn chỉ bắt buộc công ty cổ phần). Self-contained: dòng sửa ghi công thức mới và cũ, sáu dòng ẩn mới được thêm và gỡ ở `down`.
 */
interface Shape {
  source: string;
  formula: string;
  reverse: boolean;
  balance: string | null;
  name: string;
  hidden: boolean;
}
interface Update {
  template: string;
  row: string;
  up: Shape;
  down: Shape;
}
interface Insert extends Shape {
  template: string;
  row: string;
  before: string;
}

const UPDATES: Update[] = [{'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'ms_70', 'up': {'source': 'calculatedAmount', 'formula': '(ms_60+h_eps_adj)/h_eps_den*h_eps_on', 'reverse': false, 'balance': null, 'name': '19. Lãi cơ bản trên cổ phiếu (*)', 'hidden': false}, 'down': {'source': 'calculatedAmount', 'formula': '0', 'reverse': false, 'balance': null, 'name': '19. Lãi cơ bản trên cổ phiếu (*)', 'hidden': false}}, {'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'ms_71', 'up': {'source': 'calculatedAmount', 'formula': '(ms_60+h_epsd_adj)/h_epsd_den*h_epsd_on', 'reverse': false, 'balance': null, 'name': '20. Lãi suy giảm trên cổ phiếu (*)', 'hidden': false}, 'down': {'source': 'calculatedAmount', 'formula': '0', 'reverse': false, 'balance': null, 'name': '20. Lãi suy giảm trên cổ phiếu (*)', 'hidden': false}}];
const INSERTS: Insert[] = [{'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'h_eps_den', 'before': 'ms_70', 'source': 'customSource', 'formula': '{"source":"tt99.perShareInput","params":{"kind":"basic","part":"divisor"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'h_eps_on', 'before': 'ms_70', 'source': 'customSource', 'formula': '{"source":"tt99.perShareInput","params":{"kind":"basic","part":"on"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'h_eps_adj', 'before': 'ms_70', 'source': 'customSource', 'formula': '{"source":"tt99.perShareInput","params":{"kind":"basic","part":"adjustment"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'h_epsd_den', 'before': 'ms_70', 'source': 'customSource', 'formula': '{"source":"tt99.perShareInput","params":{"kind":"diluted","part":"divisor"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'h_epsd_on', 'before': 'ms_70', 'source': 'customSource', 'formula': '{"source":"tt99.perShareInput","params":{"kind":"diluted","part":"on"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh', 'row': 'h_epsd_adj', 'before': 'ms_70', 'source': 'customSource', 'formula': '{"source":"tt99.perShareInput","params":{"kind":"diluted","part":"adjustment"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}];

async function templateId(knex: Knex, name: string): Promise<string | null> {
  const found = (await knex('financial_report_templates').where('name', name).first()) as { id: string } | undefined;
  return found ? found.id : null;
}

async function change(knex: Knex, up: boolean): Promise<void> {
  if (!(await knex.schema.hasTable('financial_report_templates'))) return;
  const touched = new Set<string>();
  for (const item of INSERTS) {
    const id = await templateId(knex, item.template);
    if (!id) continue;
    touched.add(id);
    await knex('financial_report_rows').where({ document_id: id, reference_code: item.row }).delete();
    if (!up) continue;
    const at = (await knex('financial_report_rows').where({ document_id: id, reference_code: item.before }).first()) as { sort: number } | undefined;
    await knex('financial_report_rows').insert({
      id: randomUUID(),
      document_id: id,
      sort: at ? at.sort : 0,
      reference_code: item.row,
      display_name: item.name,
      indentation_level: 0,
      data_source: item.source,
      balance_type: item.balance,
      bold_text: false,
      italic_text: false,
      hidden_calculation: item.hidden,
      hide_when_empty: false,
      reverse_sign: item.reverse,
      calculation_formula: item.formula,
      include_in_charts: false,
      color: null,
      fieldtype: null,
      advanced_filtering: false,
    });
  }
  for (const item of UPDATES) {
    const id = await templateId(knex, item.template);
    if (!id) continue;
    const to = up ? item.up : item.down;
    const done = await knex('financial_report_rows')
      .where({ document_id: id, reference_code: item.row })
      .update({
        data_source: to.source,
        calculation_formula: to.formula,
        reverse_sign: to.reverse,
        balance_type: to.balance,
        hidden_calculation: to.hidden,
      });
    if (done) touched.add(id);
  }
  if (touched.size) await knex('financial_report_templates').whereIn('id', [...touched]).update({ updated_at: new Date() });
}

const migration: MigrationDefinition = defineMigration({
  name: '202612091150_lay_so_eps_rows',
  async up({ connection }) {
    await change(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await change(await connection.client<Knex>(), false);
  },
});
export default migration;
