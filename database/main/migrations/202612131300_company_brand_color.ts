import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * `companies.brandColor`: the company's brand colour as `#rrggbb`. The app takes its accent (`--primary`) from it
 * (docs: .agents/rules/components.md, "Brand colour"). Null means the Superb default. Rows keep null until someone sets it.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612131300_company_brand_color',
  async up({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.string('brandColor', { length: 7 }).nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('companies', (c) => {
      c.dropFields('brandColor');
    });
  },
});

export default migration;
