import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  {
    packageName: 'accounting-tt99-b03-investing-payables-test',
    directory: path.resolve(import.meta.dirname, '../../database/main/migrations'),
  },
];

const NAME = 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)';
const FORMULA = {
  source: 'tt99.accountMovement',
  params: { categories: ['TT99-311 Phải trả người bán'], side: 'credit_minus_debit' },
};

const formulaOf = async (knex: Knex): Promise<{ params: Record<string, unknown> }> =>
  JSON.parse(
    (
      (await knex('financial_report_rows')
        .where({ document_id: 'ip-template', reference_code: 'ms_11' })
        .first()) as { calculation_formula: string }
    ).calculation_formula,
  );

describeMigration('202612090300_tt99_b03_investing_payables', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    const [template] = (await knex('financial_report_templates').where('name', NAME)) as { id: string }[];
    if (template) {
      await knex('financial_report_rows').where('document_id', template.id).delete();
      await knex('financial_report_templates').where('id', template.id).delete();
    }
    await knex('financial_report_templates').insert({
      id: 'ip-template',
      name: NAME,
      code: 'ip-template',
      report_type: 'cashFlow',
      created_at: new Date(),
      updated_at: new Date(),
    });
    await knex('financial_report_rows').insert({
      id: 'ip-row',
      document_id: 'ip-template',
      sort: 1,
      reference_code: 'ms_11',
      display_name: 'x',
      indentation_level: 0,
      data_source: 'customSource',
      bold_text: false,
      italic_text: false,
      hidden_calculation: false,
      hide_when_empty: false,
      reverse_sign: false,
      calculation_formula: JSON.stringify(FORMULA),
      include_in_charts: false,
      advanced_filtering: false,
    });
  },
  up: async ({ connection }) => {
    const formula = await formulaOf(await connection.client<Knex>());
    expect(formula.params.excludeInvestingPayables).toBe(true);
    expect(formula.params.side).toBe('credit_minus_debit');
  },
  down: async ({ connection }) => {
    const formula = await formulaOf(await connection.client<Knex>());
    expect('excludeInvestingPayables' in formula.params).toBe(false);
  },
});
