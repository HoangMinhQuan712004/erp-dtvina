import {
  defineMigration,
  type MigrationContext,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Sản xuất đợt 2, Lệnh sản xuất: what `202612250700_manufacturing_work_order` left out. The catalog columns of the head
 * (item, unit, the three warehouses) get their `belongsTo` relation, as the BOM's have (a catalog record is not deleted while a
 * work order names it), the planned start date, which the list filters on, gets its index, and on PostgreSQL the two plain
 * string columns a list searches with "contains" (the BOM and the sales order) get a trigram index. No foreign keys.
 */
const RELATIONS = [
  ['itemIdRecord', 'items', 'itemId'],
  ['uomIdRecord', 'uoms', 'uomId'],
  ['wipWarehouseIdRecord', 'warehouses', 'wipWarehouseId'],
  ['fgWarehouseIdRecord', 'warehouses', 'fgWarehouseId'],
  ['sourceWarehouseIdRecord', 'warehouses', 'sourceWarehouseId'],
] as const;

/** The index each `belongsTo` made on its foreign key column. */
const AUTO_INDEXES = [
  'idx_work_orders_item_id',
  'idx_work_orders_uom_id',
  'idx_work_orders_wip_warehouse_id',
  'idx_work_orders_fg_warehouse_id',
  'idx_work_orders_source_warehouse_id',
];

const TRIGRAM = [
  ['ix_work_orders_bom_trgm', 'bom_id'],
  ['ix_work_orders_sales_order_trgm', 'sales_order_id'],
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
  name: '202612260310_manufacturing_work_order_relations',
  async up({ builder, connection }) {
    await builder.alterCollection('workOrders', (c) => {
      for (const [name, target, key] of RELATIONS)
        c.belongsTo(name, target, {
          foreignKey: key,
          targetKey: 'id',
          constraints: false,
        });
      c.index(['plannedStartDate'], { name: 'ix_work_orders_planned_start' });
    });
    const knex = await postgres(connection);
    if (!knex) return;
    const ops = await trigramOps(knex);
    for (const [name, column] of TRIGRAM)
      await knex.raw(
        `CREATE INDEX ${name} ON work_orders USING gin (lower(${column}) ${ops})`,
      );
  },
  async down({ builder, connection }) {
    const knex = await postgres(connection);
    if (knex)
      for (const [name] of TRIGRAM)
        await knex.raw(`DROP INDEX IF EXISTS ${name}`);
    await builder.alterCollection('workOrders', (c) => {
      c.dropIndex('ix_work_orders_planned_start');
      for (const name of AUTO_INDEXES) c.dropIndex(name);
    });
    await builder.alterCollection('workOrders', (c) => {
      c.dropFields(...RELATIONS.map(([name]) => name));
    });
  },
});

export default migration;
