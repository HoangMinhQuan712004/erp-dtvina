import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
  type QueryAdapter,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * The owner approved on 2026-12-22 that the boxes neither side needs go for good, not merely hidden:
 * - both invoices: `selectPrintHeading`, `groupSameItems`, `language`, and the print heading catalog (`printHeadings`);
 * - customers: `language`, `marketSegment`, `industry`, `accountManager`, `website`; suppliers: `language`, `website`;
 * - the catalogs `marketSegments`, `industryTypes`, `uomCategories`, and a unit's `category` and `commonCode`;
 * - locations: `isContainer`, `latitude`, `longitude`; warehouses: `mobileNo`, `addressLine2`, `state`, `pin`.
 *
 * `up` also takes away what would name a removed catalog: a role's grant of `doc.<catalog>` (the authorization engine refuses a
 * grant of a resource it does not know), a restriction rule on it, and it turns off an accounting dimension made of it (its
 * ledger column and what was posted in it stay).
 *
 * `down` brings the columns, tables, relations and indexes back as `202612010300_catalog_masters`,
 * `202611302300_accounting_add_e1_catalog_fields`, `202611302500_accounting_add_e4_catalog_fields` and
 * `202611302830_accounting_warehouse_address_lines` made them, all empty: the values, the records of the four catalogs and the
 * removed grants and rules are not restored.
 *
 * Self-contained: every field is written out here, never imported from the type declarations.
 */

const CATALOGS = [
  ['marketSegments', 'market_segments', 'marketSegment'],
  ['industryTypes', 'industry_types', 'industryType'],
  ['uomCategories', 'uom_categories', 'uomCategory'],
  ['printHeadings', 'print_headings', 'printHeading'],
] as const;

const REMOVED_KEYS: readonly string[] = CATALOGS.map(([, , key]) => key);
const REMOVED_RESOURCES = new Set(REMOVED_KEYS.map((key) => `doc.${key}`));

const INVOICE_TABLES = ['salesInvoices', 'purchaseInvoices'] as const;

/** `[table, column]` of the columns of the four catalogs a list searches "contains" (PostgreSQL). */
const TRIGRAM = CATALOGS.flatMap(([, table]) => [
  [table, 'name'] as const,
  [table, 'search_text'] as const,
]);
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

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

/** The id of a record of a catalog and its relation, which makes the index `idx_<table>_<column>`. */
function link(
  c: CollectionDefinitionBuilder,
  field: string,
  target: string,
): void {
  c.string(field, { length: 64 }).nullable();
  c.belongsTo(`${field}Record`, target, {
    foreignKey: field,
    targetKey: 'id',
    constraints: false,
  });
}

/** A JSON column comes back as the value, or as JSON text of it (SQLite). */
function parsed(value: unknown): { value: unknown; wrapped: boolean } {
  let current = value;
  let wrapped = false;
  while (typeof current === 'string') {
    current = JSON.parse(current);
    wrapped = true;
  }
  return { value: current, wrapped };
}

interface Grant {
  readonly resource?: { readonly type?: string; readonly id?: string };
}

async function removeGrants(query: QueryAdapter): Promise<void> {
  const rows = await query
    .selectFrom('authorizationPermissionSets')
    .select(['id', 'grants'])
    .execute<{ id: string; grants: unknown }>();
  for (const row of rows) {
    const { value, wrapped } = parsed(row.grants);
    if (!Array.isArray(value)) continue;
    const next = (value as Grant[]).filter(
      (grant) =>
        !(
          grant.resource?.type === 'composite' &&
          REMOVED_RESOURCES.has(grant.resource.id ?? '')
        ),
    );
    if (next.length === value.length) continue;
    await query
      .updateTable('authorizationPermissionSets')
      .set({ grants: wrapped ? JSON.stringify(next) : next })
      .where('id', '=', row.id)
      .execute();
  }
}

async function removeRules(query: QueryAdapter): Promise<void> {
  const rules = await query
    .selectFrom('authorizationRestrictionRules')
    .select(['id'])
    .where('resourceType', '=', 'composite')
    .where('resourceId', 'in', [...REMOVED_RESOURCES])
    .execute<{ id: string }>();
  if (!rules.length) return;
  const ids = rules.map((rule) => rule.id);
  await query
    .deleteFrom('authorizationRestrictionRuleAssignments')
    .where('restrictionRuleId', 'in', ids)
    .execute();
  await query
    .deleteFrom('authorizationRestrictionRules')
    .where('id', 'in', ids)
    .execute();
}

const migration: MigrationDefinition = defineMigration({
  name: '202612290500_drop_unused_fields',
  async up({ builder, connection, query }) {
    const knex = await connection.client<Knex>();
    if (await knex.schema.hasTable('authorization_permission_sets'))
      await removeGrants(query);
    if (await knex.schema.hasTable('authorization_restriction_rules'))
      await removeRules(query);
    await query
      .updateTable('accountingDimensions')
      .set({ active: false })
      .where('documentType', 'in', [...REMOVED_KEYS])
      .execute();

    for (const table of INVOICE_TABLES)
      await builder.alterCollection(table, (c) => {
        c.dropFields(
          'groupSameItems',
          'language',
          'selectPrintHeading',
          'languageRecord',
          'selectPrintHeadingRecord',
        );
      });
    await builder.alterCollection('customers', (c) => {
      c.dropFields(
        'language',
        'languageRecord',
        'marketSegment',
        'marketSegmentRecord',
        'industry',
        'industryRecord',
        'accountManager',
        'website',
      );
    });
    await builder.alterCollection('suppliers', (c) => {
      c.dropFields('language', 'languageRecord', 'website');
    });
    await builder.alterCollection('uoms', (c) => {
      c.dropFields('category', 'categoryRecord', 'commonCode');
    });
    await builder.alterCollection('locations', (c) => {
      c.dropFields('isContainer', 'latitude', 'longitude');
    });
    await builder.alterCollection('warehouses', (c) => {
      c.dropFields('mobileNo', 'addressLine2', 'state', 'pin');
    });
    // Nothing names them any more; their indexes, trigram ones included, go with the tables.
    for (const [collection] of CATALOGS)
      await builder.dropCollection(collection);
  },
  async down({ builder, connection }) {
    for (const [collection, table] of CATALOGS)
      await builder.createCollection(collection, (c) => {
        catalogColumns(c);
        if (collection === 'printHeadings') c.text('description').nullable();
        catalogIndexes(c, table);
      });

    await builder.alterCollection('warehouses', (c) => {
      c.string('mobileNo', { length: 140 }).nullable();
      c.string('addressLine2', { length: 140 }).nullable();
      c.string('state', { length: 140 }).nullable();
      c.string('pin', { length: 140 }).nullable();
    });
    await builder.alterCollection('locations', (c) => {
      c.boolean('isContainer').notNull().defaultTo(false);
      c.decimal('latitude', { precision: 10, scale: 7 }).nullable();
      c.decimal('longitude', { precision: 10, scale: 7 }).nullable();
    });
    await builder.alterCollection('uoms', (c) => {
      c.string('commonCode', { length: 140 }).nullable();
      link(c, 'category', 'uomCategories');
    });
    await builder.alterCollection('suppliers', (c) => {
      link(c, 'language', 'languages');
      c.string('website', { length: 255 }).nullable();
    });
    await builder.alterCollection('customers', (c) => {
      link(c, 'language', 'languages');
      link(c, 'marketSegment', 'marketSegments');
      link(c, 'industry', 'industryTypes');
      c.string('accountManager', { length: 64 }).nullable();
      c.string('website', { length: 255 }).nullable();
    });
    for (const table of INVOICE_TABLES)
      await builder.alterCollection(table, (c) => {
        c.boolean('groupSameItems').notNull().defaultTo(false);
        link(c, 'language', 'languages');
        link(c, 'selectPrintHeading', 'printHeadings');
      });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      // `search_text` is searched as it is; the name is compared as `lower(name)`.
      const expression = column === 'search_text' ? '??' : 'lower(??)';
      await knex.raw(`CREATE INDEX ?? ON ?? USING gin (${expression} ${ops})`, [
        trigramName(table, column),
        table,
        column,
      ]);
    }
  },
});

export default migration;
