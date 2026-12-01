import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * company.json `default_letter_head_report` ("Default Letter Head (Report)", a Link to a Letter Head for a report): the letter head the
 * printed reports carry. One nullable column on the company, no foreign key (the framework's convention). Self-contained: the column is
 * written out here. `down` drops it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612010620_company_default_letter_head_report',
  async up({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.string('defaultLetterHeadReport', { length: 64 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.dropFields('defaultLetterHeadReport');
    });
  },
});
export default migration;
