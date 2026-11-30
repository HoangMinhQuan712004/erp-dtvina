import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * "Lãi gộp và lãi ròng" is the gross and net profit report of ERPNext now (`gross_and_net_profit_report`: the account tree split by
 * the account's "Include in gross" flag), not a template of the report engine, so the template that was seeded for it goes (the
 * owner's order of 2026-11-30, "cứ xoá đi, data test không ấy mà"): the row of `financialReportTemplates` named "Lãi gộp và lãi
 * ròng" and its rows in `financialReportRows`. Every other template stays, the Thông tư 99 ones included.
 *
 * Self-contained: the names are written out. `down` restores nothing: the template was a copy of B02 with two rows renamed and
 * three added, and no code reads it any more.
 */
const NAME = 'Lãi gộp và lãi ròng';

const migration: MigrationDefinition = defineMigration({
  name: '202611302630_accounting_gross_net_template_removed',
  async up({ query }) {
    const templates = await query
      .selectFrom('financialReportTemplates')
      .select(['id'])
      .where('name', '=', NAME)
      .execute<{ id: string }>();
    for (const template of templates) {
      await query
        .deleteFrom('financialReportRows')
        .where('documentId', '=', template.id)
        .execute();
      await query
        .deleteFrom('financialReportTemplates')
        .where('id', '=', template.id)
        .execute();
    }
  },
  async down() {
    // Nothing to restore: see the note above.
  },
});

export default migration;
