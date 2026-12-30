import {
  defineMigration,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Phiếu KCS of DT Vina: `dtvInspections` with their defects. `workOrderId` is the work order checked; the three `waive` columns are
 * who let its finished goods in although the check failed, when and why.
 *
 * Self-contained: every column is written out. No foreign keys. `down` drops exactly what `up` made.
 */
const QTY = { precision: 21, scale: 9 } as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612311230_dtv_inspections',
  async up({ builder, connection }) {
    await builder.createCollection('dtvInspectionDefects', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('kind', { length: 32 }).nullable();
      c.decimal('qty', QTY).nullable();
      c.string('note', { length: 500 }).nullable();
      c.primary('id', { name: 'pk_dtv_inspection_defects' });
      c.index(['documentId'], { name: 'ix_dtv_inspection_defects_document' });
    });
    await builder.createCollection('dtvInspections', (c) => {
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
      c.string('workOrderId', { length: 64 }).nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.belongsTo('itemIdRecord', 'items', {
        foreignKey: 'itemId',
        targetKey: 'id',
        constraints: false,
      });
      c.string('operationId', { length: 64 }).nullable();
      c.belongsTo('operationIdRecord', 'operations', {
        foreignKey: 'operationId',
        targetKey: 'id',
        constraints: false,
      });
      c.date('inspectedOn').nullable();
      c.string('inspector', { length: 140 }).nullable();
      c.decimal('checkedQty', QTY).nullable();
      c.decimal('passedQty', QTY).nullable();
      c.decimal('failedQty', QTY).nullable();
      c.string('result', { length: 32 }).nullable();
      c.text('note').nullable();
      c.datetime('waivedAt').nullable();
      c.string('waivedByName', { length: 255 }).nullable();
      c.text('waiveReason').nullable();
      c.hasMany('defects', 'dtvInspectionDefects', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.primary('id', { name: 'pk_dtv_inspections' });
      c.index(['createdAt', 'id'], { name: 'ix_dtv_inspections_created' });
      c.index(['status'], { name: 'ix_dtv_inspections_status' });
      c.index(['number'], { name: 'ix_dtv_inspections_number' });
      c.index(['ownerId'], { name: 'ix_dtv_inspections_owner' });
      c.index(['unitId'], { name: 'ix_dtv_inspections_unit' });
      c.index(['workOrderId', 'inspectedOn'], {
        name: 'ix_dtv_inspections_order',
      });
      c.index(['itemId'], { name: 'ix_dtv_inspections_item' });
      c.index(['operationId'], { name: 'ix_dtv_inspections_operation' });
      c.index(['inspectedOn', 'id'], { name: 'ix_dtv_inspections_day' });
      c.index(['result'], { name: 'ix_dtv_inspections_result' });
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
        `CREATE INDEX ix_dtv_inspections_${column} ON ?? USING gin (?? ${ops})`,
        ['dtv_inspections', column],
      );
  },
  async down({ builder }) {
    // The indexes go with the tables.
    await builder.dropCollection('dtvInspections');
    await builder.dropCollection('dtvInspectionDefects');
  },
});

export default migration;
