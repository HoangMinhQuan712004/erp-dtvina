import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The company's own details (setup/doctype/company/company.json): `country`, `date_of_establishment`, `phone_no`, `email`,
 * `website`, `registration_details`, `company_description`, `company_logo` and `reporting_currency`. erp2 has one company, so
 * `abbr`, `is_group` and `parent_company` are not made. The logo is a small image kept as a data URL in the row (the row is one
 * and the image is capped by the route), not a stored file. `reportingCurrency` follows the company's currency on every save
 * (`set_reporting_currency`, company.py:732) and a row already in use is filled from it here.
 *
 * Self-contained: every column is written out. `down` drops what `up` made and nothing else.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612010100_company_info_fields',
  async up({ builder, query }) {
    await builder.alterCollection('companies', (c) => {
      c.string('country', { length: 2 }).notNull().defaultTo('VN');
      c.date('dateOfEstablishment').nullable();
      c.string('phoneNo', { length: 140 }).nullable();
      c.string('email', { length: 255 }).nullable();
      c.string('website', { length: 255 }).nullable();
      c.text('registrationDetails').nullable();
      c.text('companyDescription').nullable();
      c.text('companyLogo').nullable();
      c.string('reportingCurrency', { length: 8 }).nullable();
    });
    const rows = await query
      .selectFrom('companies')
      .select(['id', 'defaultCurrency'])
      .execute<{ id: string; defaultCurrency: string }>();
    for (const row of rows)
      await query
        .updateTable('companies')
        .set({ reportingCurrency: row.defaultCurrency })
        .where('id', '=', row.id)
        .execute();
  },
  async down({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.dropFields(
        'country',
        'dateOfEstablishment',
        'phoneNo',
        'email',
        'website',
        'registrationDetails',
        'companyDescription',
        'companyLogo',
        'reportingCurrency',
      );
    });
  },
});

export default migration;
