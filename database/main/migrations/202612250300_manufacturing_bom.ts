import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Sản xuất đợt 1, Định mức nguyên vật liệu (docs/design/san-xuat-fields/dot-1-bom.md): the columns of the BOM head on the shell `boms`
 * that `202612250100_manufacturing_foundation` made, and the two line tables `bomItems` (the materials) and `bomOperations` (the
 * operations of a BOM that has them).
 *
 * Self-contained: every column and index is written out here, none read from the evolving type declaration. No foreign keys. The
 * business key of a BOM is its number, unique through the registry's `(type, number)`. The one-default-per-item rule is kept by the
 * service under a lock on the item (a partial unique index cannot hold it: a draft keeps the wish to be the default, and the
 * approval that makes it so runs after the status is written).
 */
const MONEY = { precision: 21, scale: 9 } as const;
const money = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).nullable();
};

const LISTS = [
  'scope_users',
  'scope_units',
  'viewer_users',
  'approver_users',
  'work_units',
] as const;

/** The trigram operator class with the schema of `pg_trgm` (it need not be on the search path of an isolated test schema). */
async function trigramOps(knex: Knex): Promise<string> {
  const found = await knex.raw<{ rows: { schema: string }[] }>(
    "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
  );
  return `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
}

async function postgres(
  connection: MigrationContext['connection'],
): Promise<Knex | undefined> {
  return connection.dialect === 'postgres'
    ? await connection.client<Knex>()
    : undefined;
}

const migration: MigrationDefinition = defineMigration({
  name: '202612250300_manufacturing_bom',
  async up({ builder, connection }) {
    await builder.createCollection('bomItems', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      money(c, 'qty');
      c.string('uomId', { length: 64 }).nullable();
      money(c, 'conversionFactor');
      c.string('stockUomId', { length: 64 }).nullable();
      money(c, 'stockQty');
      c.string('sourceWarehouseId', { length: 64 }).nullable();
      c.string('operationId', { length: 64 }).nullable();
      money(c, 'rate');
      money(c, 'amount');
      c.boolean('includeItemInManufacturing').notNull().defaultTo(true);
      c.primary('id', { name: 'pk_bom_items' });
      c.index(['documentId'], { name: 'ix_bom_items_document' });
      c.index(['itemId', 'documentId'], { name: 'ix_bom_items_item' });
      c.index(['uomId', 'documentId'], { name: 'ix_bom_items_uom' });
      c.index(['sourceWarehouseId', 'documentId'], {
        name: 'ix_bom_items_source_warehouse',
      });
      c.index(['operationId', 'documentId'], { name: 'ix_bom_items_operation' });
    });

    await builder.createCollection('bomOperations', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.integer('sequence').nullable();
      c.string('operationId', { length: 64 }).nullable();
      c.string('workstationId', { length: 64 }).nullable();
      money(c, 'timeInMins');
      money(c, 'hourRate');
      money(c, 'operatingCost');
      c.primary('id', { name: 'pk_bom_operations' });
      c.index(['documentId'], { name: 'ix_bom_operations_document' });
      c.index(['operationId', 'documentId'], {
        name: 'ix_bom_operations_operation',
      });
      c.index(['workstationId', 'documentId'], {
        name: 'ix_bom_operations_workstation',
      });
    });

    await builder.alterCollection('boms', (c) => {
      c.string('itemId', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.decimal('quantity', MONEY).notNull().defaultTo(1);
      c.string('uomId', { length: 64 }).nullable();
      c.boolean('isActive').notNull().defaultTo(true);
      c.boolean('isDefault').notNull().defaultTo(false);
      c.boolean('withOperations').notNull().defaultTo(false);
      c.decimal('processLossPercentage', { precision: 9, scale: 4 })
        .notNull()
        .defaultTo(0);
      c.decimal('processLossQty', MONEY).notNull().defaultTo(0);
      c.string('currency', { length: 8 }).nullable();
      c.decimal('rawMaterialCost', MONEY).notNull().defaultTo(0);
      c.decimal('operatingCost', MONEY).notNull().defaultTo(0);
      c.decimal('totalCost', MONEY).notNull().defaultTo(0);
      c.integer('operationCount').notNull().defaultTo(0);
      c.string('materialSummary', { length: 500 }).nullable();
      c.text('description').nullable();
      c.belongsTo('itemIdRecord', 'items', {
        foreignKey: 'itemId',
        targetKey: 'id',
        constraints: false,
      });
      c.belongsTo('uomIdRecord', 'uoms', {
        foreignKey: 'uomId',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('items', 'bomItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.hasMany('operations', 'bomOperations', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.index(['itemId'], { name: 'ix_boms_item' });
      c.index(['itemId', 'isDefault'], { name: 'ix_boms_item_default' });
      c.index(['uomId'], { name: 'ix_boms_uom' });
      c.index(['isActive'], { name: 'ix_boms_active' });
      c.index(['isDefault'], { name: 'ix_boms_default' });
      c.index(['withOperations'], { name: 'ix_boms_with_operations' });
    });

    const knex = await postgres(connection);
    if (!knex) return;
    const ops = await trigramOps(knex);
    for (const column of LISTS)
      await knex.raw(
        `CREATE INDEX ix_boms_${column} ON boms USING gin (${column} ${ops})`,
      );
    await knex.raw(
      `CREATE INDEX ix_boms_search_text ON boms USING gin (search_text ${ops})`,
    );
  },
  async down({ builder, connection }) {
    const knex = await postgres(connection);
    if (knex) {
      await knex.raw('DROP INDEX IF EXISTS ix_boms_search_text');
      for (const column of LISTS)
        await knex.raw(`DROP INDEX IF EXISTS ix_boms_${column}`);
    }
    // Each change on its own: on SQLite one that also drops columns rebuilds the table first.
    await builder.alterCollection('boms', (c) => {
      c.dropIndex('ix_boms_with_operations');
      c.dropIndex('ix_boms_default');
      c.dropIndex('ix_boms_active');
      c.dropIndex('ix_boms_uom');
      c.dropIndex('ix_boms_item_default');
      c.dropIndex('ix_boms_item');
    });
    await builder.alterCollection('boms', (c) => {
      c.dropFields(
        'itemIdRecord',
        'uomIdRecord',
        'items',
        'operations',
        'itemId',
        'itemName',
        'quantity',
        'uomId',
        'isActive',
        'isDefault',
        'withOperations',
        'processLossPercentage',
        'processLossQty',
        'currency',
        'rawMaterialCost',
        'operatingCost',
        'totalCost',
        'operationCount',
        'materialSummary',
        'description',
      );
    });
    await builder.dropCollection('bomOperations');
    await builder.dropCollection('bomItems');
  },
});

export default migration;
