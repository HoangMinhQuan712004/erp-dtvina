import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * B03 by the indirect method, "Tăng, giảm các khoản phải trả" (code 11): a supplier payable that bought a fixed asset (a voucher that
 * credits a supplier's account and debits 211, 213, 217 or 241, and the payments that settle it) belongs to the investing activity, not to
 * the operating one (B03 guidance of indicator 21, Công báo 1581 + 1582, tr. 25 đến 26). The row's source `tt99.accountMovement` takes the
 * parameter `excludeInvestingPayables`; this migration sets it to true on the row of every company that has the template. `down` removes it.
 * Self-contained: the template name, the row code and the parameter are written out.
 */
const TEMPLATE = 'TT99 B03-DN Báo cáo lưu chuyển tiền tệ (phương pháp gián tiếp)';
const ROW = 'ms_11';
const PARAMETER = 'excludeInvestingPayables';

async function setParameter(knex: Knex, value: boolean | null): Promise<void> {
  if (!(await knex.schema.hasTable('financial_report_templates'))) return;
  const template = (await knex('financial_report_templates')
    .where('name', TEMPLATE)
    .first()) as { id: string } | undefined;
  if (!template) return;
  const row = (await knex('financial_report_rows')
    .where({ document_id: template.id, reference_code: ROW })
    .first()) as { id: string; calculation_formula: string | null } | undefined;
  if (!row?.calculation_formula) return;
  const formula = JSON.parse(row.calculation_formula) as {
    source: string;
    params: Record<string, unknown>;
  };
  if (formula.source !== 'tt99.accountMovement') return;
  if (value === null) delete formula.params[PARAMETER];
  else formula.params[PARAMETER] = value;
  await knex('financial_report_rows')
    .where('id', row.id)
    .update({ calculation_formula: JSON.stringify(formula) });
  await knex('financial_report_templates')
    .where('id', template.id)
    .update({ updated_at: new Date() });
}

const migration: MigrationDefinition = defineMigration({
  name: '202612090300_tt99_b03_investing_payables',
  async up({ connection }) {
    await setParameter(await connection.client<Knex>(), true);
  },
  async down({ connection }) {
    await setParameter(await connection.client<Knex>(), null);
  },
});

export default migration;
