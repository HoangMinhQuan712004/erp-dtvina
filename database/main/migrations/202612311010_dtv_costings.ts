import { defineMigration, type MigrationDefinition } from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Bảng tính giá thành of DT Vina (`server/project/dtvina/costing/`): the estimates with their lines, and which quotation took its
 * price from which. Self-contained: every column is written out. No foreign keys. `down` drops exactly what `up` made.
 */
const MONEY = { precision: 21, scale: 9 } as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612311010_dtv_costings',
  async up({ builder, connection }) {
    await builder.createCollection('dtvCostingLines', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('group', { length: 16 }).nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.string('workstationId', { length: 64 }).nullable();
      c.string('name', { length: 255 }).nullable();
      c.string('basis', { length: 140 }).nullable();
      c.decimal('qty', MONEY).nullable();
      c.decimal('price', MONEY).nullable();
      c.primary('id', { name: 'pk_dtv_costing_lines' });
      c.index(['documentId'], { name: 'ix_dtv_costing_lines_document' });
      c.index(['itemId', 'documentId'], { name: 'ix_dtv_costing_lines_item' });
      c.index(['workstationId', 'documentId'], {
        name: 'ix_dtv_costing_lines_station',
      });
    });
    await builder.createCollection('dtvCostings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('number', { length: 64 }).nullable();
      c.string('numberingSeriesId', { length: 64 }).nullable();
      c.string('referenceNo', { length: 100 }).nullable();
      c.string('unitId', { length: 64 }).nullable();
      c.string('status', { length: 32 }).notNull().defaultTo('draft');
      c.text('scopeUsers').nullable();
      c.text('scopeUnits').nullable();
      c.text('viewerUsers').nullable();
      c.text('approverUsers').nullable();
      c.text('workUnits').nullable();
      c.string('paramVersionId', { length: 64 }).nullable();
      c.integer('lifecycleVersion').nullable();
      c.datetimeTz('statusChangedAt').nullable();
      c.string('processDefinition', { length: 100 }).nullable();
      c.string('ownerId', { length: 64 }).nullable();
      c.string('createdById', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.text('searchText').nullable();
      c.datetime('createdAt').notNull();
      c.datetime('updatedAt').notNull();
      c.string('name', { length: 255 }).nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.belongsTo('itemIdRecord', 'items', {
        foreignKey: 'itemId',
        targetKey: 'id',
        constraints: false,
      });
      c.date('postingDate').nullable();
      c.decimal('lot', MONEY).nullable();
      c.text('note').nullable();
      for (const total of [
        'matTotal',
        'addTotal',
        'deprTotal',
        'laborTotal',
        'mgmtTotal',
        'unitCost',
        'lotTotal',
      ])
        c.decimal(total, MONEY).nullable();
      c.hasMany('items', 'dtvCostingLines', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_dtv_costings' });
      c.index(['createdAt', 'id'], { name: 'ix_dtv_costings_created' });
      c.index(['status'], { name: 'ix_dtv_costings_status' });
      c.index(['number'], { name: 'ix_dtv_costings_number' });
      c.index(['ownerId'], { name: 'ix_dtv_costings_owner' });
      c.index(['unitId'], { name: 'ix_dtv_costings_unit' });
      c.index(['postingDate', 'id'], { name: 'ix_dtv_costings_date' });
      c.index(['itemId'], { name: 'ix_dtv_costings_item' });
    });
    await builder.createCollection('dtvQuotationCostings', (c) => {
      // The quotation's: a quotation is made from one estimate.
      c.string('id', { length: 64 }).notNull();
      c.string('costingId', { length: 64 }).notNull();
      c.decimal('margin', { precision: 9, scale: 4 }).notNull();
      c.decimal('unitCost', MONEY).notNull();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_dtv_quotation_costings' });
      c.index(['costingId'], { name: 'ix_dtv_quotation_costings_costing' });
    });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const column of [
      'scope_users',
      'scope_units',
      'viewer_users',
      'approver_users',
      'work_units',
      'search_text',
    ])
      await knex.raw(
        `CREATE INDEX ix_dtv_costings_${column} ON ?? USING gin (?? ${ops})`,
        ['dtv_costings', column],
      );
  },
  async down({ builder }) {
    // The indexes go with the tables.
    await builder.dropCollection('dtvQuotationCostings');
    await builder.dropCollection('dtvCostings');
    await builder.dropCollection('dtvCostingLines');
  },
});

export default migration;
