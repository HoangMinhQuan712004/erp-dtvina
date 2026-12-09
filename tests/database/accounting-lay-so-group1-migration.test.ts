import path from 'node:path';
import type { MigrationSource } from '@nocobase/db';
import { describeMigration } from '@nocobase/app-testing/server';
import type { Knex } from 'knex';
import { expect } from 'vitest';

const sources: readonly MigrationSource[] = [
  { packageName: 'accounting-lay-so-g1-test', directory: path.resolve(import.meta.dirname, '../../database/main/migrations') },
];
const T99 = 'TT99 B02-DN Báo cáo kết quả hoạt động kinh doanh';
const T133 = 'TT133 B02-DNN Báo cáo kết quả hoạt động kinh doanh';
const OLD_22 = JSON.stringify({ source: 'tt99.plMovement', params: { categories: ['x'], side: 'credit', excludeCounter: ['911'] } });
const OLD_02 = JSON.stringify({ source: 'fs.plMovement', params: { categories: ['x'], side: 'debit', excludeCounter: ['911', '333'] } });

const read = async (knex: Knex, document: string, code: string) =>
  (await knex('financial_report_rows').where({ document_id: document, reference_code: code }).first()) as {
    data_source: string;
    calculation_formula: string;
  };

describeMigration('202612091000_lay_so_group1_formulas', {
  sources,
  before: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    for (const [id, name] of [['g1-99', T99], ['g1-133', T133]] as const) {
      const old = (await knex('financial_report_templates').where('name', name).first()) as { id: string } | undefined;
      if (old) {
        await knex('financial_report_rows').where('document_id', old.id).delete();
        await knex('financial_report_templates').where('id', old.id).delete();
      }
      await knex('financial_report_templates').insert({
        id, name, code: id, report_type: 'incomeStatement', created_at: new Date(), updated_at: new Date(),
      });
    }
    const row = (id: string, document: string, code: string, source: string, formula: string, sort: number) => ({
      id, document_id: document, sort, reference_code: code, display_name: 'x', indentation_level: 0, data_source: source,
      bold_text: false, italic_text: false, hidden_calculation: false, hide_when_empty: false, reverse_sign: false,
      calculation_formula: formula, include_in_charts: false, advanced_filtering: false,
    });
    await knex('financial_report_rows').insert([
      row('g1-r22', 'g1-99', 'ms_22', 'customSource', OLD_22, 1),
      row('g1-r23', 'g1-99', 'ms_23', 'calculatedAmount', 'h23_a+h23_b', 2),
      row('g1-r02', 'g1-133', 'ms_02', 'customSource', OLD_02, 1),
    ]);
  },
  up: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect(JSON.parse((await read(knex, 'g1-99', 'ms_22')).calculation_formula).source).toBe('tt99.fxSplit');
    const r23 = await read(knex, 'g1-99', 'ms_23');
    expect(r23.data_source).toBe('customSource');
    expect(JSON.parse(r23.calculation_formula).params.kind).toBe('expense');
    const r02 = JSON.parse((await read(knex, 'g1-133', 'ms_02')).calculation_formula);
    expect(r02.params.requireCounter).toEqual(['111', '112', '131']);
    expect(r02.params.excludeCounter).toEqual(['911']);
  },
  down: async ({ connection }) => {
    const knex = await connection.client<Knex>();
    expect(JSON.parse((await read(knex, 'g1-99', 'ms_22')).calculation_formula)).toEqual({
      source: 'tt99.plMovement',
      params: { categories: ['TT99-B02-22 Doanh thu hoạt động tài chính'], side: 'credit', excludeCounter: ['911'] },
    });
    const r23 = await read(knex, 'g1-99', 'ms_23');
    expect([r23.data_source, r23.calculation_formula]).toEqual(['calculatedAmount', 'h23_a+h23_b']);
    expect(JSON.parse((await read(knex, 'g1-133', 'ms_02')).calculation_formula)).toEqual(JSON.parse(OLD_02));
  },
});
