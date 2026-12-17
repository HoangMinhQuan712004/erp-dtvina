import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * What the lists of Yêu cầu vật tư and the reorder rows of an item read through, beyond the columns of 202612190100 and
 * 202612190110: the relations to the warehouses and to the lines, an index for each column that is filtered or names a
 * catalog, and on PostgreSQL the trigram indexes of the search and scope columns. Self-contained.
 */

/** collection → [column, index name]. */
const INDEXES: Readonly<Record<string, readonly (readonly [string, string])[]>> = {
  materialRequests: [
    ['setWarehouse', 'ix_material_requests_set_warehouse'],
    ['setFromWarehouse', 'ix_material_requests_set_from_warehouse'],
    ['progressReceived', 'ix_material_requests_received'],
  ],
  materialRequestItems: [
    ['uom', 'ix_material_request_items_uom'],
    ['warehouse', 'ix_material_request_items_warehouse'],
    ['fromWarehouse', 'ix_material_request_items_from_warehouse'],
    ['supplier', 'ix_material_request_items_supplier'],
    ['scheduleDate', 'ix_material_request_items_schedule'],
    ['expenseAccount', 'ix_material_request_items_expense_account'],
    ['costCenter', 'ix_material_request_items_cost_center'],
    ['project', 'ix_material_request_items_project'],
  ],
  itemReorders: [
    ['warehouseGroup', 'ix_item_reorders_warehouse_group'],
    ['fromWarehouse', 'ix_item_reorders_from_warehouse'],
    ['purpose', 'ix_item_reorders_purpose'],
  ],
};
const TRIGRAMS = [
  'scope_users',
  'scope_units',
  'viewer_users',
  'approver_users',
  'work_units',
  'search_text',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612190120_material_request_relations',
  async up({ builder, connection }) {
    await builder.alterCollection('materialRequests', (c) => {
      for (const field of ['setWarehouse', 'setFromWarehouse'])
        c.belongsTo(`${field}Record`, 'warehouses', {
          foreignKey: field,
          targetKey: 'id',
          constraints: false,
        });
      c.hasMany('items', 'materialRequestItems', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
    await builder.alterCollection('items', (c) => {
      c.hasMany('itemReorders', 'itemReorders', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });
    for (const [collection, indexes] of Object.entries(INDEXES))
      await builder.alterCollection(collection, (c) => {
        for (const [column, name] of indexes) c.index([column], { name });
      });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const column of TRIGRAMS)
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_material_requests_${column} ON ?? USING gin (?? ${ops})`,
          ['material_requests', column],
        );
    }
  },
  async down({ builder, connection }) {
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const column of TRIGRAMS)
        await knex.raw(`DROP INDEX IF EXISTS ix_material_requests_${column}`);
    }
    for (const [collection, indexes] of Object.entries(INDEXES))
      await builder.alterCollection(collection, (c) => {
        for (const [, name] of indexes) c.dropIndex(name);
      });
    await builder.alterCollection('items', (c) => {
      c.dropFields('itemReorders');
    });
    await builder.alterCollection('materialRequests', (c) => {
      c.dropFields('setWarehouseRecord', 'setFromWarehouseRecord', 'items');
    });
  },
});

export default migration;
