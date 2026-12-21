import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Sản xuất đợt 4 (docs/design/san-xuat-fields/dot-4-phieu-cong-doan.md): the columns of the job card (Phiếu công đoạn) on the shell
 * `202612250100_manufacturing_foundation` made, its time log lines `jobCardTimeLogs`, and the four columns the work order's operation
 * rows need to carry what the cards report (`work_order_operation.json`: `pending_qty`, `actual_operation_time`, `actual_start_time`,
 * `actual_end_time`).
 *
 * Self-contained: every column and index is written out. No foreign keys. A line carries `documentId`; the business key of a card is its
 * number, unique through the registry's `(type, number)`. A catalog column gets its `belongsTo`, whose automatic index the `down` drops
 * before the column.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const moneyZero = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).notNull().defaultTo(0);
};

/** [relation name, target collection, column, automatic index]. */
const RELATIONS = [
  ['operationIdRecord', 'operations', 'operationId', 'idx_job_cards_operation_id'],
  [
    'workstationIdRecord',
    'workstations',
    'workstationId',
    'idx_job_cards_workstation_id',
  ],
  ['uomIdRecord', 'uoms', 'uomId', 'idx_job_cards_uom_id'],
  ['itemIdRecord', 'items', 'itemId', 'idx_job_cards_item_id'],
] as const;

const HEAD_COLUMNS = [
  'workOrderId',
  'workOrderOperationId',
  'operationId',
  'workstationId',
  'sequence',
  'itemId',
  'itemName',
  'uomId',
  'forQuantity',
  'totalCompletedQty',
  'processLossQty',
  'pendingQty',
  'totalTimeInMins',
  'timeRequired',
  'hourRate',
  'actualStartDate',
  'actualEndDate',
  'isPaused',
  'workStatus',
] as const;

const OPERATION_COLUMNS = [
  'pendingQty',
  'actualOperationTime',
  'actualStartTime',
  'actualEndTime',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612260500_manufacturing_job_cards',
  async up({ builder }) {
    await builder.createCollection('jobCardTimeLogs', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      // There is no staff catalog in the application: the person who worked is a name.
      c.string('employeeName', { length: 140 }).nullable();
      c.datetime('fromTime').nullable();
      c.datetime('toTime').nullable();
      moneyZero(c, 'timeInMins');
      moneyZero(c, 'completedQty');
      c.primary('id', { name: 'pk_job_card_time_logs' });
      c.index(['documentId'], { name: 'ix_job_card_time_logs_document' });
    });

    await builder.alterCollection('workOrderOperations', (c) => {
      moneyZero(c, 'pendingQty');
      moneyZero(c, 'actualOperationTime');
      c.datetime('actualStartTime').nullable();
      c.datetime('actualEndTime').nullable();
    });

    await builder.alterCollection('jobCards', (c) => {
      c.string('workOrderId', { length: 64 }).nullable();
      // The row of the work order's operations this card is for (`operation_id` of ERPNext).
      c.string('workOrderOperationId', { length: 64 }).nullable();
      c.string('operationId', { length: 64 }).nullable();
      c.string('workstationId', { length: 64 }).nullable();
      c.integer('sequence').nullable();
      c.string('itemId', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('uomId', { length: 64 }).nullable();
      moneyZero(c, 'forQuantity');
      moneyZero(c, 'totalCompletedQty');
      moneyZero(c, 'processLossQty');
      moneyZero(c, 'pendingQty');
      moneyZero(c, 'totalTimeInMins');
      moneyZero(c, 'timeRequired');
      moneyZero(c, 'hourRate');
      c.datetime('actualStartDate').nullable();
      c.datetime('actualEndDate').nullable();
      c.boolean('isPaused').notNull().defaultTo(false);
      c.string('workStatus', { length: 16 }).notNull().defaultTo('open');
      c.hasMany('timeLogs', 'jobCardTimeLogs', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.index(['workOrderId'], { name: 'ix_job_cards_work_order' });
      c.index(['workOrderOperationId'], {
        name: 'ix_job_cards_work_order_operation',
      });
      for (const [relation, target, key] of RELATIONS)
        c.belongsTo(relation, target, {
          foreignKey: key,
          targetKey: 'id',
          constraints: false,
        });
    });
  },
  async down({ builder }) {
    // Each change on its own: on SQLite one that also drops columns rebuilds the table first.
    await builder.alterCollection('jobCards', (c) => {
      c.dropIndex('ix_job_cards_work_order');
      c.dropIndex('ix_job_cards_work_order_operation');
      for (const [, , , auto] of RELATIONS) c.dropIndex(auto);
    });
    await builder.alterCollection('jobCards', (c) => {
      c.dropFields(...RELATIONS.map(([relation]) => relation), 'timeLogs');
    });
    await builder.alterCollection('jobCards', (c) => {
      c.dropFields(...HEAD_COLUMNS);
    });
    await builder.alterCollection('workOrderOperations', (c) => {
      c.dropFields(...OPERATION_COLUMNS);
    });
    await builder.dropCollection('jobCardTimeLogs');
  },
});

export default migration;
