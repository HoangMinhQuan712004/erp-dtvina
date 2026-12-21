import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Bán hàng đợt 6 (docs/design/ban-hang-fields/dot-6-nganh-thue-dia-diem.md, mục 1 và 4): the tax industry groups of Điều 12 khoản 2
 * Luật GTGT and the places a sale is made from.
 *
 * New tables:
 * - `taxIndustryGroups` ("Nhóm ngành tính thuế"), a catalog named `G{#####}`, with its child table `taxIndustryRates` (the rate of a
 *   kind of tax from a day: unique `(documentId, kind, effectiveFrom)`; the spec's `group` link is the catalog's `documentId`);
 * - `businessLocations` ("Địa điểm kinh doanh"), a catalog named `DD{#####}`: address, province (a territory), `isHead`, the code on
 *   the e-invoice (free text: no article gives it a form), the opening and closing day. Exactly one row has `isHead`: a partial
 *   unique index on `isHead` where it is true (the same rule as `businessLocationRules`).
 *
 * The seed `202612270810_sales_tax_industry_groups` makes the four groups, their rates and the head office. Self-contained; `down`
 * drops what `up` made.
 */

const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 140 }).notNull();
};

const catalogIndexes = (c: CollectionDefinitionBuilder, table: string): void => {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.unique(['code'], { name: `uq_${table}_code` });
  c.unique(['name'], { name: `uq_${table}_name` });
  c.index(['active'], { name: `ix_${table}_active` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202612270800_sales_tax_groups_locations',
  async up({ builder, connection }) {
    await builder.createCollection('taxIndustryRates', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('kind', { length: 8 }).notNull().defaultTo('vat');
      c.decimal('rate', { precision: 7, scale: 4 }).notNull();
      c.date('effectiveFrom').notNull();
      c.primary('id', { name: 'pk_tax_industry_rates' });
      c.index(['documentId', 'sort'], { name: 'ix_tax_industry_rates_document' });
      c.unique(['documentId', 'kind', 'effectiveFrom'], { name: 'uq_tax_industry_rates_day' });
      // The list filters each filterable column of a line on its own.
      c.index(['kind'], { name: 'ix_tax_industry_rates_kind' });
      c.index(['effectiveFrom'], { name: 'ix_tax_industry_rates_from' });
    });

    await builder.createCollection('taxIndustryGroups', (c: CollectionDefinitionBuilder) => {
      catalogColumns(c);
      c.text('description').nullable();
      catalogIndexes(c, 'tax_industry_groups');
      c.hasMany('rates', 'taxIndustryRates', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });

    await builder.createCollection('businessLocations', (c: CollectionDefinitionBuilder) => {
      catalogColumns(c);
      c.text('address').nullable();
      c.string('province', { length: 64 }).nullable();
      c.boolean('isHead').notNull().defaultTo(false);
      c.string('tcEinvoiceCode', { length: 20 }).nullable();
      c.date('openedOn').nullable();
      c.date('closedOn').nullable();
      catalogIndexes(c, 'business_locations');
      c.index(['province'], { name: 'ix_business_locations_province' });
      c.index(['isHead'], { name: 'ix_business_locations_is_head' });
      c.belongsTo('provinceRecord', 'territories', {
        foreignKey: 'province',
        targetKey: 'id',
        constraints: false,
      });
    });

    // Exactly one head office (a second `isHead` is refused by the database too).
    const knex = await connection.client<Knex>();
    await knex.raw(
      'CREATE UNIQUE INDEX uq_business_locations_head ON business_locations (is_head) WHERE is_head = true',
    );
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    await knex.raw('DROP INDEX IF EXISTS uq_business_locations_head');
    await builder.dropCollection('businessLocations');
    await builder.dropCollection('taxIndustryGroups');
    await builder.dropCollection('taxIndustryRates');
  },
});

export default migration;
