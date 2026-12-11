import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B03 by the indirect method, "Tiền thu khác / Tiền chi khác cho hoạt động kinh doanh" (codes 16, 17 of Circular 99; 17, 18 of
 * Circular 133): the rows read all the money of codes 06 and 07 of the direct method, so money already in the profit of code 01
 * (TK 711, 811) or in a working-capital line (TK 138, 338, …) was counted twice and the closing cash did not equal the balance sheet.
 * The source `cashDirect` takes the parameter `indirect`, which keeps only the money no earlier line counts; this migration sets it on
 * the rows of every company that has the templates. `down` removes it.
 * Self-contained: the template names, the row codes and the parameter are written out.
 */
const ROWS: readonly (readonly [template: string, row: string])[] = [
  ['TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'ms_16'],
  ['TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'ms_17'],
  ['TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'ms_17'],
  ['TT133 B03-DNN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)', 'ms_18'],
];
const PARAMETER = 'indirect';

async function setParameter(knex: Knex, value: boolean | null): Promise<void> {
  if (!(await knex.schema.hasTable('financial_report_templates'))) return;
  for (const [name, code] of ROWS) {
    const template = (await knex('financial_report_templates')
      .where('name', name)
      .first()) as { id: string } | undefined;
    if (!template) continue;
    const row = (await knex('financial_report_rows')
      .where({ document_id: template.id, reference_code: code })
      .first()) as
      { id: string; calculation_formula: string | null } | undefined;
    if (!row?.calculation_formula?.startsWith('{')) continue;
    const formula = JSON.parse(row.calculation_formula) as {
      source: string;
      params: Record<string, unknown>;
    };
    if (!formula.source.endsWith('.cashDirect')) continue;
    if (value === null) delete formula.params[PARAMETER];
    else formula.params[PARAMETER] = value;
    await knex('financial_report_rows')
      .where('id', row.id)
      .update({ calculation_formula: JSON.stringify(formula) });
    await knex('financial_report_templates')
      .where('id', template.id)
      .update({ updated_at: new Date() });
  }
}

const migration: MigrationDefinition = defineMigration({
  name: '202612101300_b03_indirect_other_flows',
  async up({ connection }) {
    await setParameter(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await setParameter(await connection.client<Knex>(), null);
  },
});

export default migration;
