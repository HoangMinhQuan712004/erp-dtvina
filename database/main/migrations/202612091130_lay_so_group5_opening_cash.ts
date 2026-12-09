import { randomUUID } from 'node:crypto';
import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * "Cách lấy số" nhóm 5: B03 mã 60 "Tiền và tương đương tiền đầu kỳ" của TT99 (gián tiếp, trực tiếp) và TT133 (gián tiếp, trực tiếp) bằng
 * mã 110 của B01 tại ngày trước kỳ báo cáo, nên gồm tương đương tiền theo kỳ hạn gốc (nhóm trống không còn là nguồn). Dòng kiểm tiền cuối kỳ
 * đọc cùng nguồn để mã 70 vẫn so được với B01. Self-contained: dòng cần sửa ghi nguồn mới và cũ, dòng ẩn mới (TT99) được thêm và gỡ ở `down`.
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

const UPDATES: Update[] = [{'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'ms_60', 'up': {'source': 'calculatedAmount', 'formula': 'h_open_cash+h_open_eq', 'reverse': false, 'balance': null, 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}, 'down': {'source': 'accountData', 'formula': '["account_category","in",["TT99-111 Tiền","TT99-112 Các khoản tương đương tiền"]]', 'reverse': false, 'balance': 'openingBalance', 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'h_cash_close', 'up': {'source': 'calculatedAmount', 'formula': 'h_close_cash+h_close_eq', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, 'down': {'source': 'accountData', 'formula': '["account_category","in",["TT99-111 Tiền","TT99-112 Các khoản tương đương tiền"]]', 'reverse': false, 'balance': 'closingBalance', 'name': '', 'hidden': true}}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'ms_60', 'up': {'source': 'calculatedAmount', 'formula': 'h_open_cash+h_open_eq', 'reverse': false, 'balance': null, 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}, 'down': {'source': 'accountData', 'formula': '["account_category","in",["TT99-111 Tiền","TT99-112 Các khoản tương đương tiền"]]', 'reverse': false, 'balance': 'openingBalance', 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'h_cash_close', 'up': {'source': 'calculatedAmount', 'formula': 'h_close_cash+h_close_eq', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, 'down': {'source': 'accountData', 'formula': '["account_category","in",["TT99-111 Tiền","TT99-112 Các khoản tương đương tiền"]]', 'reverse': false, 'balance': 'closingBalance', 'name': '', 'hidden': true}}, {'template': 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'ms_60', 'up': {'source': 'customSource', 'formula': '{"source":"fs.balanceBySide","params":{"categories":["TT133-110 Tiền và các khoản tương đương tiền","TT133-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT133-253 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","term":{"part":"equivalent","lineCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"at":"opening"}}', 'reverse': false, 'balance': null, 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}, 'down': {'source': 'accountData', 'formula': '["account_category","=","TT133-110 Tiền và các khoản tương đương tiền"]', 'reverse': false, 'balance': 'openingBalance', 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}}, {'template': 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'h_cash_close', 'up': {'source': 'customSource', 'formula': '{"source":"fs.balanceBySide","params":{"categories":["TT133-110 Tiền và các khoản tương đương tiền","TT133-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT133-253 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","term":{"part":"equivalent","lineCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"at":"closing"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, 'down': {'source': 'accountData', 'formula': '["account_category","=","TT133-110 Tiền và các khoản tương đương tiền"]', 'reverse': false, 'balance': 'closingBalance', 'name': '', 'hidden': true}}, {'template': 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'ms_60', 'up': {'source': 'customSource', 'formula': '{"source":"fs.balanceBySide","params":{"categories":["TT133-110 Tiền và các khoản tương đương tiền","TT133-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT133-253 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","term":{"part":"equivalent","lineCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"at":"opening"}}', 'reverse': false, 'balance': null, 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}, 'down': {'source': 'accountData', 'formula': '["account_category","=","TT133-110 Tiền và các khoản tương đương tiền"]', 'reverse': false, 'balance': 'openingBalance', 'name': 'Tiền và tương đương tiền đầu kỳ', 'hidden': false}}, {'template': 'TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'h_cash_close', 'up': {'source': 'customSource', 'formula': '{"source":"fs.balanceBySide","params":{"categories":["TT133-110 Tiền và các khoản tương đương tiền","TT133-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT133-253 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","term":{"part":"equivalent","lineCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT133-110 Tiền và các khoản tương đương tiền"],"at":"closing"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, 'down': {'source': 'accountData', 'formula': '["account_category","=","TT133-110 Tiền và các khoản tương đương tiền"]', 'reverse': false, 'balance': 'closingBalance', 'name': '', 'hidden': true}}];
const INSERTS: Insert[] = [{'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'h_open_cash', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-111 Tiền"],"side":"net","excludeRestricted":true,"netCategories":["TT99-111 Tiền"],"at":"opening"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'h_open_eq', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-112 Các khoản tương đương tiền","TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT99-265 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","excludeRestricted":true,"term":{"part":"equivalent","lineCategories":["TT99-112 Các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT99-112 Các khoản tương đương tiền"],"at":"opening"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'h_close_cash', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-111 Tiền"],"side":"net","excludeRestricted":true,"netCategories":["TT99-111 Tiền"],"at":"closing"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'row': 'h_close_eq', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-112 Các khoản tương đương tiền","TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT99-265 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","excludeRestricted":true,"term":{"part":"equivalent","lineCategories":["TT99-112 Các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT99-112 Các khoản tương đương tiền"],"at":"closing"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'h_open_cash', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-111 Tiền"],"side":"net","excludeRestricted":true,"netCategories":["TT99-111 Tiền"],"at":"opening"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'h_open_eq', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-112 Các khoản tương đương tiền","TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT99-265 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","excludeRestricted":true,"term":{"part":"equivalent","lineCategories":["TT99-112 Các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT99-112 Các khoản tương đương tiền"],"at":"opening"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'h_close_cash', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-111 Tiền"],"side":"net","excludeRestricted":true,"netCategories":["TT99-111 Tiền"],"at":"closing"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}, {'template': 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp trực tiếp)', 'row': 'h_close_eq', 'before': 'ms_60', 'source': 'customSource', 'formula': '{"source":"tt99.balanceBySide","params":{"categories":["TT99-112 Các khoản tương đương tiền","TT99-123 Đầu tư nắm giữ đến ngày đáo hạn ngắn hạn","TT99-265 Đầu tư nắm giữ đến ngày đáo hạn dài hạn"],"side":"debit","excludeRestricted":true,"term":{"part":"equivalent","lineCategories":["TT99-112 Các khoản tương đương tiền"],"accounts":["1281","1288"],"equivalentMonths":3},"netCategories":["TT99-112 Các khoản tương đương tiền"],"at":"closing"}}', 'reverse': false, 'balance': null, 'name': '', 'hidden': true}];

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
  name: '202612091130_lay_so_group5_opening_cash',
  async up({ connection }) {
    await change(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await change(await connection.client<Knex>(), false);
  },
});
export default migration;
