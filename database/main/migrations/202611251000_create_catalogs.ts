import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The tables of the Sales and Stock catalogs (docs/design/catalogs.md): units of measure, item groups, warehouses,
 * customer groups, territories, items, price lists with their price lines, and customers.
 *
 * Every catalog table has the framework's common columns (`.agents/rules/documents.md`), an index on `(createdAt, id)`,
 * a unique `code`, an index on every column the list filters on, and a price line one on its price list with the item
 * unique within it. Each column naming another catalog record is indexed, since deleting that record looks it up. On
 * PostgreSQL the free-text filter column (`name`) and `searchText` get trigram GIN indexes; `down` drops the tables,
 * their indexes with them, and leaves the `pg_trgm` extension.
 *
 * Self-contained: the fields are written out here, never imported from the type declarations.
 */

/** Collection and physical table of each catalog, in creation order. */
const CATALOGS = [
  ['uoms', 'uoms'],
  ['itemGroups', 'item_groups'],
  ['warehouses', 'warehouses'],
  ['customerGroups', 'customer_groups'],
  ['territories', 'territories'],
  ['items', 'items'],
  ['priceLists', 'price_lists'],
  ['customers', 'customers'],
] as const;

/** The catalog columns of a table and the collection each names. */
const REFERENCES: Readonly<
  Record<string, readonly (readonly [string, string])[]>
> = {
  items: [
    ['itemGroup', 'itemGroups'],
    ['uom', 'uoms'],
  ],
  customers: [
    ['customerGroup', 'customerGroups'],
    ['territory', 'territories'],
  ],
};

const migration: MigrationDefinition = defineMigration({
  name: '202611251000_create_catalogs',
  async up({ builder, connection }) {
    // Lines first: the price list declares its relation to them.
    await builder.createCollection('priceListLines', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('item', { length: 64 }).notNull();
      c.decimal('price', { precision: 18, scale: 2 }).notNull();
      c.primary('id', { name: 'pk_price_list_lines' });
      c.index(['documentId'], { name: 'ix_price_list_lines_document' });
      c.unique(['documentId', 'item'], {
        name: 'uq_price_list_lines_document_item',
      });
      c.index(['item', 'documentId'], { name: 'ix_price_list_lines_item' });
    });
    for (const [collection, table] of CATALOGS)
      await builder.createCollection(collection, (c) => {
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
        if (collection === 'warehouses') c.text('address').nullable();
        if (collection === 'items') {
          c.string('itemGroup', { length: 64 }).notNull();
          c.string('uom', { length: 64 }).notNull();
          c.string('itemType', { length: 32 }).notNull();
          c.text('note').nullable();
        }
        if (collection === 'customers') {
          c.string('customerType', { length: 32 }).notNull();
          c.string('customerGroup', { length: 64 }).nullable();
          c.string('territory', { length: 64 }).nullable();
          c.string('taxId', { length: 32 }).nullable();
          c.text('address').nullable();
          c.string('contactName', { length: 255 }).nullable();
          c.string('phone', { length: 32 }).nullable();
          c.string('email', { length: 255 }).nullable();
          c.decimal('creditLimit', { precision: 18, scale: 2 }).nullable();
          c.integer('creditDays').nullable();
        }
        if (collection === 'priceLists')
          c.hasMany('items', 'priceListLines', {
            foreignKey: 'documentId',
            sourceKey: 'id',
            constraints: false,
          });
        // What a column naming another catalog record sorts through (by that record's code); no foreign key.
        for (const [field, target] of REFERENCES[collection] ?? [])
          c.belongsTo(`${field}Record`, target, {
            foreignKey: field,
            targetKey: 'id',
            constraints: false,
          });
        c.primary('id', { name: `pk_${table}` });
        c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
        c.unique(['code'], { name: `uq_${table}_code` });
        c.index(['active'], { name: `ix_${table}_active` });
        c.index(['ownerId'], { name: `ix_${table}_owner` });
        c.index(['name'], { name: `ix_${table}_name` });
        if (collection === 'items') {
          c.index(['itemGroup'], { name: 'ix_items_item_group' });
          c.index(['uom'], { name: 'ix_items_uom' });
          c.index(['itemType'], { name: 'ix_items_item_type' });
        }
        if (collection === 'customers') {
          c.index(['customerType'], { name: 'ix_customers_type' });
          c.index(['customerGroup'], { name: 'ix_customers_group' });
          c.index(['territory'], { name: 'ix_customers_territory' });
        }
      });
    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    // The operator class is named with the extension's schema, which need not be on the search path.
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [, table] of CATALOGS) {
      await knex.raw(
        `CREATE INDEX ix_${table}_name_trgm ON ?? USING gin (lower(??) ${ops})`,
        [table, 'name'],
      );
      await knex.raw(
        `CREATE INDEX ix_${table}_search_text ON ?? USING gin (search_text ${ops})`,
        [table],
      );
    }
  },
  async down({ builder }) {
    for (const [collection] of [...CATALOGS].reverse())
      await builder.dropCollection(collection);
    await builder.dropCollection('priceListLines');
  },
});
export default migration;
