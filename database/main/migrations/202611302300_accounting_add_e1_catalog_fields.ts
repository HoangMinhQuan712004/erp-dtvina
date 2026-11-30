import { defineMigration, type MigrationDefinition } from '@nocobase/db';

/**
 * The small fields ERPNext's masters have and ours lacked (add-e1; each is the field of that doctype's JSON):
 * - `accounts.includeInGross` (account.json `include_in_gross`, a check, default 0);
 * - `currencies.numberFormat` (currency.json `number_format`, one of the ten Frappe formats, stored under a name);
 * - `projects.priority` (project.json `priority`, Low / Medium / High, default Medium) and `projects.estimatedCosting`
 *   (`estimated_costing`, a currency);
 * - `locations.isContainer`, `latitude`, `longitude` (location.json `is_container`, `latitude`, `longitude`; the map, `area` and
 *   `area_uom` come from a drawn map the app has no part for);
 * - `uoms.symbol`, `commonCode`, `description` (uom.json; `enabled` is the catalog's own `active`, `category` needs the UOM Category
 *   master, which the app has not).
 * Every new column is null (the check is false, the priority is medium) for a row that exists. None is searched or filtered, so no
 * index and `searchText` is unchanged. Self-contained: the fields are written out here, never imported from the declarations.
 */
const migration: MigrationDefinition = defineMigration({
  name: '202611302300_accounting_add_e1_catalog_fields',
  async up({ builder }) {
    await builder.alterCollection('accounts', (c) => {
      c.boolean('includeInGross').notNull().defaultTo(false);
    });
    await builder.alterCollection('currencies', (c) => {
      c.string('numberFormat', { length: 32 }).nullable();
    });
    await builder.alterCollection('projects', (c) => {
      c.string('priority', { length: 16 }).notNull().defaultTo('medium');
      c.decimal('estimatedCosting', { precision: 21, scale: 9 }).nullable();
    });
    await builder.alterCollection('locations', (c) => {
      c.boolean('isContainer').notNull().defaultTo(false);
      c.decimal('latitude', { precision: 10, scale: 7 }).nullable();
      c.decimal('longitude', { precision: 10, scale: 7 }).nullable();
    });
    await builder.alterCollection('uoms', (c) => {
      c.string('symbol', { length: 140 }).nullable();
      c.string('commonCode', { length: 140 }).nullable();
      c.text('description').nullable();
    });
  },
  async down({ builder }) {
    await builder.alterCollection('uoms', (c) => {
      c.dropFields('symbol', 'commonCode', 'description');
    });
    await builder.alterCollection('locations', (c) => {
      c.dropFields('isContainer', 'latitude', 'longitude');
    });
    await builder.alterCollection('projects', (c) => {
      c.dropFields('priority', 'estimatedCosting');
    });
    await builder.alterCollection('currencies', (c) => {
      c.dropFields('numberFormat');
    });
    await builder.alterCollection('accounts', (c) => {
      c.dropFields('includeInGross');
    });
  },
});

export default migration;
