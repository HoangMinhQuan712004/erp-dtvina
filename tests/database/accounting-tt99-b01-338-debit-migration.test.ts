import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  { packageName: 'accounting-tt99-b01-338-test', directory: path.resolve(import.meta.dirname, '../../database/main/migrations') },
];
const NAME = 'TT99 B01-DN Báo cáo tình hình tài chính';
const FORMULA = {
  source: 'tt99.balanceBySide',
  params: { categories: ['TT99-135 Phải thu khác', 'TT99-320 Phải trả, phải nộp khác'], side: 'debit' },
};
const categories = async (knex: Knex): Promise<string[]> =>
  JSON.parse(
    ((await knex('financial_report_rows').where({ document_id: 'b338-template', reference_code: 'ms_135' }).first()) as { calculation_formula: string })
      .calculation_formula,
  ).params.categories;

describeMigration('202612090400_tt99_b01_338_debit', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const [old] = (await knex('financial_report_templates').where('name', NAME)) as { id: string }[];
    if (old) {
      await knex('financial_report_rows').where('document_id', old.id).delete();
      await knex('financial_report_templates').where('id', old.id).delete();
    }
    await knex('financial_report_templates').insert({
      id: 'b338-template', name: NAME, code: 'b338-template', report_type: 'balanceSheet', created_at: new Date(), updated_at: new Date(),
    });
    await knex('financial_report_rows').insert({
      id: 'b338-row', document_id: 'b338-template', sort: 1, reference_code: 'ms_135', display_name: 'x', indentation_level: 0,
      data_source: 'customSource', bold_text: false, italic_text: false, hidden_calculation: false, hide_when_empty: false,
      reverse_sign: false, calculation_formula: JSON.stringify(FORMULA), include_in_charts: false, advanced_filtering: false,
    });
  },
  up: async ({ connection }) => {
    expect(await categories(await connection.client<Knex>())).toEqual([
      'TT99-135 Phải thu khác', 'TT99-319 Doanh thu chờ phân bổ', 'TT99-320 Phải trả, phải nộp khác',
    ]);
  },
  down: async ({ connection }) => {
    expect(await categories(await connection.client<Knex>())).toEqual(['TT99-135 Phải thu khác', 'TT99-320 Phải trả, phải nộp khác']);
  },
});
