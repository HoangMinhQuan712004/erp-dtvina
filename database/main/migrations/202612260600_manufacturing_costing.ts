import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Sản xuất đợt 6 (docs/design/san-xuat-fields/dot-6-gia-thanh-ky.md): the columns of the period costing (Giá thành kỳ) on the shell
 * `202612250100_manufacturing_foundation` made (`productionCostings`), and its lines, one per work order that had cost in the period
 * (`productionCostingLines`).
 *
 * Self-contained: every column and index is written out. No foreign keys. The business key of a costing is its number, unique through the
 * registry's `(type, number)`; one costing per order in a costing is a unique index on `(documentId, workOrderId)`. A catalog column gets its
 * `belongsTo`, whose automatic index the `down` drops before the column.
 */
const MONEY = { precision: 21, scale: 9 } as const;
const moneyZero = (c: CollectionDefinitionBuilder, name: string): void => {
  c.decimal(name, MONEY).notNull().defaultTo(0);
};

const HEAD_COLUMNS = [
  'periodFrom',
  'periodTo',
  'costCenterId',
  'totalIncurred',
  'totalExcess',
  'totalVariance',
  'booking',
  'runAt',
  'approvedAt',
] as const;

const MONEY_LINE_COLUMNS = [
  'openingWipValue',
  'directMaterialCost',
  'directLaborCost',
  'overheadCost',
  'unabsorbedOverhead',
  'excessCost',
  'completedQty',
  'lossQty',
  'normalLossQty',
  'excessLossQty',
  'excessLossValue',
  'workHours',
  'provisionalCost',
  'totalCost',
  'endingWipQty',
  'endingWipPercent',
  'endingWipValue',
  'actualUnitCost',
  'provisionalUnitCost',
  'variance',
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612260600_manufacturing_costing',
  async up({ builder }) {
    await builder.createCollection('productionCostingLines', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('workOrderId', { length: 64 }).notNull();
      c.string('itemId', { length: 64 }).nullable();
      c.string('uomId', { length: 64 }).nullable();
      for (const name of MONEY_LINE_COLUMNS) moneyZero(c, name);
      c.primary('id', { name: 'pk_production_costing_lines' });
      c.unique(['documentId', 'workOrderId'], {
        name: 'uq_production_costing_lines_order',
      });
      c.index(['workOrderId'], { name: 'ix_production_costing_lines_order' });
    });

    // The overhead the costing keeps out of the cost when the workstations were used less than their normal capacity (TK 627 khoản 6.d): an
    // account (a child of 627) or a cost centre marked fixed. Nothing marked, nothing is fixed: all of it goes into the cost.
    await builder.createCollection('manufacturingFixedOverheads', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.string('kind', { length: 16 }).notNull();
      c.string('targetId', { length: 64 }).notNull();
      c.datetime('createdAt').notNull();
      c.primary('id', { name: 'pk_manufacturing_fixed_overheads' });
      c.unique(['kind', 'targetId'], {
        name: 'uq_manufacturing_fixed_overheads_target',
      });
    });

    await builder.alterCollection('productionCostings', (c) => {
      c.date('periodFrom').nullable();
      c.date('periodTo').nullable();
      c.string('costCenterId', { length: 64 }).nullable();
      moneyZero(c, 'totalIncurred');
      moneyZero(c, 'totalExcess');
      moneyZero(c, 'totalVariance');
      // What the approval worked out and the books are built from, so a rebuild gives the same entries.
      c.text('booking').nullable();
      c.datetime('runAt').nullable();
      c.datetime('approvedAt').nullable();
      c.hasMany('lines', 'productionCostingLines', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      c.index(['periodFrom', 'periodTo'], {
        name: 'ix_production_costings_period',
      });
      c.belongsTo('costCenterIdRecord', 'costCenters', {
        foreignKey: 'costCenterId',
        targetKey: 'id',
        constraints: false,
      });
    });
  },
  async down({ builder }) {
    // Each change on its own: on SQLite one that also drops columns rebuilds the table first.
    await builder.alterCollection('productionCostings', (c) => {
      c.dropIndex('ix_production_costings_period');
      c.dropIndex('idx_production_costings_cost_center_id');
    });
    await builder.alterCollection('productionCostings', (c) => {
      c.dropFields('costCenterIdRecord', 'lines');
    });
    await builder.alterCollection('productionCostings', (c) => {
      c.dropFields(...HEAD_COLUMNS);
    });
    await builder.dropCollection('productionCostingLines');
    await builder.dropCollection('manufacturingFixedOverheads');
  },
});

export default migration;
