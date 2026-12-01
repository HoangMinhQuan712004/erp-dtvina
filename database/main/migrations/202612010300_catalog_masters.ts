import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The masters ERPNext and Frappe give the other catalogs to name (the owner's order of 2026-12-01, "Bám theo erpnext á": every catalog
 * ERPNext has), and the fields that name them.
 *
 * - New catalogs: `languages` (frappe core/doctype/language), `countries` (geo/doctype/country), `marketSegments`
 *   (crm/doctype/market_segment), `industryTypes` (selling/doctype/industry_type), `uomCategories` (stock/doctype/uom_category),
 *   `letterHeads` (printing/doctype/letter_head), `printHeadings` (printing/doctype/print_heading) and `termsAndConditions`
 *   (setup/doctype/terms_and_conditions). The records ERPNext installs with them come from the seed `202612010310_catalog_masters`.
 * - Customer: `language`, `marketSegment`, `industry` (customer.json). Supplier: `country`, `language` (supplier.json). Unit: `category`.
 * - Company: `defaultLetterHead`, `defaultSellingTerms`, `defaultBuyingTerms` (company.json), and `country`, which was the two letters of
 *   the country and is now the id of its record: `country-vn` is the id the seed gives Vietnam (the id is `country-` and the lower case
 *   code), so the company keeps pointing at the country it had.
 * - Sales and purchase invoice: `tcName`, `terms`, `letterHead`, `groupSameItems`, `language`, `selectPrintHeading` (sales_invoice.json,
 *   purchase_invoice.json). `terms` is text, the rest name the catalogs above.
 * - Dunning: `language` and `letterHead` named a language and a letter head by free text; they are links now (a value that is not the id of
 *   a record is emptied: nothing could have made one before these catalogs).
 *
 * Indexes: every filterable and every catalog column, and on PostgreSQL a trigram index for the columns a list searches "contains"
 * (`tests/server/documents-indexes.test.ts`). Nothing has a foreign key (the framework's convention). Self-contained: every column is
 * written out, never imported from the declarations. `down` drops what `up` made; the company's country goes back to the two letters its
 * record had (`VN` when it has none), and the dunning's two columns are emptied.
 */

function catalogColumns(c: CollectionDefinitionBuilder): void {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 255 }).notNull();
}

function catalogIndexes(c: CollectionDefinitionBuilder, table: string): void {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.unique(['code'], { name: `uq_${table}_code` });
  c.index(['active'], { name: `ix_${table}_active` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['name'], { name: `ix_${table}_name` });
  c.unique(['name'], { name: `uq_${table}_name` });
}

/**
 * A column that names a record of a catalog: the id and its relation (the list sorts by it). The relation makes the index of the column
 * (`idx_<table>_<column>`), which is the one a list filters and a delete looks up by.
 */
function link(
  c: CollectionDefinitionBuilder,
  field: string,
  target: string,
): void {
  c.string(field, { length: 64 }).nullable();
  relation(c, field, target);
}

function relation(
  c: CollectionDefinitionBuilder,
  field: string,
  target: string,
): void {
  c.belongsTo(`${field}Record`, target, {
    foreignKey: field,
    targetKey: 'id',
    constraints: false,
  });
}

const choice = (
  c: CollectionDefinitionBuilder,
  field: string,
  table: string,
  column: string,
  fallback?: string,
): void => {
  const definition = c.string(field, { length: 32 });
  if (fallback) definition.notNull().defaultTo(fallback);
  else definition.nullable();
  c.index([field], { name: `ix_${table}_${column}` });
};

/** The columns the invoices gain, in both tables. */
function invoiceColumns(c: CollectionDefinitionBuilder): void {
  link(c, 'tcName', 'termsAndConditions');
  c.text('terms').nullable();
  link(c, 'letterHead', 'letterHeads');
  c.boolean('groupSameItems').notNull().defaultTo(false);
  link(c, 'language', 'languages');
  link(c, 'selectPrintHeading', 'printHeadings');
}

const INVOICE_COLUMNS = [
  'tcName',
  'terms',
  'letterHead',
  'groupSameItems',
  'language',
  'selectPrintHeading',
  'tcNameRecord',
  'letterHeadRecord',
  'languageRecord',
  'selectPrintHeadingRecord',
] as const;

/** `[table, column]` of the text columns a list searches "contains" (PostgreSQL), and `search_text` of each catalog. */
const TRIGRAM: readonly (readonly [table: string, column: string])[] = [
  ['languages', 'name'],
  ['languages', 'search_text'],
  ['languages', 'language_name'],
  ['countries', 'name'],
  ['countries', 'search_text'],
  ['countries', 'country_code'],
  ['market_segments', 'name'],
  ['market_segments', 'search_text'],
  ['industry_types', 'name'],
  ['industry_types', 'search_text'],
  ['uom_categories', 'name'],
  ['uom_categories', 'search_text'],
  ['letter_heads', 'name'],
  ['letter_heads', 'search_text'],
  ['print_headings', 'name'],
  ['print_headings', 'search_text'],
  ['terms_and_conditions', 'name'],
  ['terms_and_conditions', 'search_text'],
];
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

const migration: MigrationDefinition = defineMigration({
  name: '202612010300_catalog_masters',
  async up({ builder, connection, query }) {
    // ------------------------------------------------------------------------------------------------ catalogs
    await builder.createCollection('languages', (c) => {
      catalogColumns(c);
      c.string('languageName', { length: 140 }).notNull();
      c.string('flag', { length: 140 }).nullable();
      c.string('basedOn', { length: 64 }).nullable();
      choice(c, 'dateFormat', 'languages', 'date_format');
      choice(c, 'timeFormat', 'languages', 'time_format');
      choice(c, 'numberFormat', 'languages', 'number_format');
      choice(c, 'firstDayOfTheWeek', 'languages', 'first_day_of_the_week');
      catalogIndexes(c, 'languages');
    });
    await builder.createCollection('countries', (c) => {
      catalogColumns(c);
      c.string('countryCode', { length: 2 }).notNull();
      c.string('dateFormat', { length: 140 }).nullable();
      c.string('timeFormat', { length: 140 }).nullable().defaultTo('HH:mm:ss');
      c.text('timeZones').nullable();
      catalogIndexes(c, 'countries');
      c.index(['countryCode'], { name: 'ix_countries_country_code' });
    });
    for (const [collection, table] of [
      ['marketSegments', 'market_segments'],
      ['industryTypes', 'industry_types'],
      ['uomCategories', 'uom_categories'],
    ] as const)
      await builder.createCollection(collection, (c) => {
        catalogColumns(c);
        catalogIndexes(c, table);
      });
    await builder.createCollection('letterHeads', (c) => {
      catalogColumns(c);
      choice(c, 'letterHeadFor', 'letter_heads', 'letter_head_for', 'docType');
      choice(c, 'source', 'letter_heads', 'source', 'image');
      choice(c, 'footerSource', 'letter_heads', 'footer_source', 'image');
      c.boolean('isDefault').notNull().defaultTo(false);
      choice(c, 'align', 'letter_heads', 'align', 'left');
      c.text('image').nullable();
      c.decimal('imageHeight', { precision: 12, scale: 2 }).nullable();
      c.decimal('imageWidth', { precision: 12, scale: 2 }).nullable();
      choice(c, 'footerAlign', 'letter_heads', 'footer_align', 'left');
      c.text('footerImage').nullable();
      c.decimal('footerImageHeight', { precision: 12, scale: 2 }).nullable();
      c.decimal('footerImageWidth', { precision: 12, scale: 2 }).nullable();
      c.text('content').nullable();
      c.text('customCss').nullable();
      c.text('footer').nullable();
      c.text('headerScript').nullable();
      c.text('footerScript').nullable();
      catalogIndexes(c, 'letter_heads');
      c.index(['isDefault'], { name: 'ix_letter_heads_is_default' });
    });
    await builder.createCollection('printHeadings', (c) => {
      catalogColumns(c);
      c.text('description').nullable();
      catalogIndexes(c, 'print_headings');
    });
    await builder.createCollection('termsAndConditions', (c) => {
      catalogColumns(c);
      c.text('terms').nullable();
      c.boolean('selling').notNull().defaultTo(true);
      c.boolean('buying').notNull().defaultTo(true);
      c.boolean('copyAttachmentsToTransaction').notNull().defaultTo(false);
      catalogIndexes(c, 'terms_and_conditions');
      c.index(['selling'], { name: 'ix_terms_and_conditions_selling' });
      c.index(['buying'], { name: 'ix_terms_and_conditions_buying' });
    });

    // ------------------------------------------------------------------------------------------------ the fields that name them
    await builder.alterCollection('customers', (c) => {
      link(c, 'language', 'languages');
      link(c, 'marketSegment', 'marketSegments');
      link(c, 'industry', 'industryTypes');
    });
    await builder.alterCollection('suppliers', (c) => {
      link(c, 'country', 'countries');
      link(c, 'language', 'languages');
    });
    await builder.alterCollection('uoms', (c) => {
      link(c, 'category', 'uomCategories');
    });
    await builder.alterCollection('salesInvoices', (c) => {
      invoiceColumns(c);
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      invoiceColumns(c);
    });

    // The dunning's language and letter head become links; whatever text they held cannot name a record.
    await query
      .updateTable('dunnings')
      .set({ language: null, letterHead: null })
      .allowAllRows()
      .execute();
    await builder.alterCollection('dunnings', (c) => {
      relation(c, 'language', 'languages');
      relation(c, 'letterHead', 'letterHeads');
    });

    // The company: three new columns and its country as the id of the country's record.
    const company = await query
      .selectFrom('companies')
      .select(['id', 'country'])
      .execute<{ id: string; country: string | null }>();
    await builder.alterCollection('companies', (c) => {
      c.dropFields('country');
    });
    await builder.alterCollection('companies', (c) => {
      c.string('country', { length: 64 }).nullable();
      c.string('defaultLetterHead', { length: 64 }).nullable();
      c.string('defaultSellingTerms', { length: 64 }).nullable();
      c.string('defaultBuyingTerms', { length: 64 }).nullable();
    });
    for (const row of company)
      await query
        .updateTable('companies')
        .set({ country: `country-${(row.country ?? 'VN').toLowerCase()}` })
        .where('id', '=', row.id)
        .execute();

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      // `search_text` is searched as it is; every other text column is compared as `lower(column)`.
      const expression = column === 'search_text' ? '??' : 'lower(??)';
      await knex.raw(`CREATE INDEX ?? ON ?? USING gin (${expression} ${ops})`, [
        trigramName(table, column),
        table,
        column,
      ]);
    }
  },
  async down({ builder, connection, query }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const [table, column] of [...TRIGRAM].reverse())
        await knex.raw('DROP INDEX IF EXISTS ??', [trigramName(table, column)]);
    }
    // The company's country goes back to the two letters of its record (`VN` when it names none).
    const company = await query
      .selectFrom('companies')
      .select(['id', 'country'])
      .execute<{ id: string; country: string | null }>();
    const codes = new Map<string, string>();
    for (const row of company) {
      const found = row.country
        ? await query
            .selectFrom('countries')
            .select(['countryCode'])
            .where('id', '=', row.country)
            .executeTakeFirst<{ countryCode: string }>()
        : undefined;
      codes.set(row.id, found?.countryCode ?? 'VN');
    }
    await builder.alterCollection('companies', (c) => {
      c.dropFields(
        'country',
        'defaultLetterHead',
        'defaultSellingTerms',
        'defaultBuyingTerms',
      );
    });
    await builder.alterCollection('companies', (c) => {
      c.string('country', { length: 2 }).notNull().defaultTo('VN');
    });
    for (const [id, code] of codes)
      await query
        .updateTable('companies')
        .set({ country: code })
        .where('id', '=', id)
        .execute();

    await builder.alterCollection('dunnings', (c) => {
      c.dropIndex('idx_dunnings_language');
      c.dropIndex('idx_dunnings_letter_head');
    });
    await builder.alterCollection('dunnings', (c) => {
      c.dropFields('languageRecord', 'letterHeadRecord');
    });
    await builder.alterCollection('purchaseInvoices', (c) => {
      c.dropFields(...INVOICE_COLUMNS);
    });
    await builder.alterCollection('salesInvoices', (c) => {
      c.dropFields(...INVOICE_COLUMNS);
    });
    await builder.alterCollection('uoms', (c) => {
      c.dropFields('category', 'categoryRecord');
    });
    await builder.alterCollection('suppliers', (c) => {
      c.dropFields('country', 'countryRecord', 'language', 'languageRecord');
    });
    await builder.alterCollection('customers', (c) => {
      c.dropFields(
        'language',
        'languageRecord',
        'marketSegment',
        'marketSegmentRecord',
        'industry',
        'industryRecord',
      );
    });
    for (const collection of [
      'termsAndConditions',
      'printHeadings',
      'letterHeads',
      'uomCategories',
      'industryTypes',
      'marketSegments',
      'countries',
      'languages',
    ])
      await builder.dropCollection(collection);
  },
});

export default migration;
