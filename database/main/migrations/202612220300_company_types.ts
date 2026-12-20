import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * Loại công ty, đợt 2 (docs/design/loai-cong-ty-plan.md, 3.2 and 3.6): the company's type and the parameters of the law with their
 * dates. Structure only; `legalParameters` is filled by the seed `202612220300_legal_parameters` and `companyTypes` by the setup (or
 * by `202612220310_company_type_inferred` for an installation that already declared its company).
 *
 * `companyTypes` holds one row, `id = 'main'`; `version` is compared on every write. `legalParameters.id` is `<key>@<effectiveFrom>`,
 * and `(key, effectiveFrom)` is unique on its own so a second row for the same day cannot be written under another id.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202612220300_company_types',
  async up({ builder }) {
    await builder.createCollection('companyTypes', (c) => {
      c.string('id', { length: 16 }).notNull();
      // JSON array of `trade`, `service`, `manufacturing`, `construction`.
      c.text('industries').notNull();
      c.string('primaryIndustry', { length: 16 }).nullable();
      c.string('scale', { length: 16 }).notNull();
      c.string('regime', { length: 8 }).notNull();
      c.string('employeesBand', { length: 8 }).nullable();
      c.string('revenueBand', { length: 8 }).nullable();
      c.boolean('capitalOver3').nullable();
      c.boolean('selfBooked').nullable();
      c.string('incomeTaxBasis', { length: 8 }).nullable();
      c.date('incomeTaxBasisFrom').nullable();
      // `chosen`, `inferred` (an installation that was already running) or `preset` (the project's configuration).
      c.string('source', { length: 8 }).notNull();
      // JSON array of the parts of the setup already applied: declare, features, masters, choices, location.
      c.text('applied').notNull().defaultTo('[]');
      c.datetimeTz('appliedAt').nullable();
      c.integer('version').notNull();
      c.datetimeTz('updatedAt').notNull();
      c.string('updatedById', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_company_types' });
    });
    await builder.createCollection('legalParameters', (c) => {
      c.string('id', { length: 96 }).notNull();
      c.string('key', { length: 64 }).notNull();
      c.date('effectiveFrom').notNull();
      c.decimal('numericValue', { precision: 20, scale: 6 }).nullable();
      c.text('textValue').nullable();
      // `vnd`, `percent`, `count` or `date`.
      c.string('unit', { length: 16 }).notNull();
      // The document, the article and the line of `storage/legal-sources/` the value is read from.
      c.text('sourceRef').notNull();
      c.primary('id', { name: 'pk_legal_parameters' });
      c.unique(['key', 'effectiveFrom'], { name: 'uq_legal_parameters_key_date' });
    });
  },
  async down({ builder }) {
    await builder.dropCollection('legalParameters');
    await builder.dropCollection('companyTypes');
  },
});

export default migration;
