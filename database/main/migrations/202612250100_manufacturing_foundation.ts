import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';

/**
 * Sản xuất đợt 0, nền (docs/design/san-xuat-fields/dot-0-nen.md): the two catalogs (`operations`, `workstations`), the one-row
 * settings table (`manufacturingSettings`, row `main`) and the shells of the seven documents (`boms`, `workOrders`, `jobCards`,
 * `manufactureTransfers`, `manufactureEntries`, `manufactureConsumptions`, `productionCostings`), so that they can be registered and
 * numbered (DM, LSX, CD, XNL, NTP, GT). Dots 1 to 6 add their own columns and line tables with migrations of their own.
 *
 * Self-contained: every column is written out. No foreign keys. A catalog's `name` is unique (a duplicate is the framework's 409
 * `NAME_TAKEN`/`ALREADY_EXISTS`) and so is its `code`. `down` drops exactly what `up` made.
 */
const MONEY = { precision: 21, scale: 9 } as const;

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

/** A column that names a record of another table: the id and its relation (the list sorts by it, a delete looks it up). */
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

const documentColumns = (c: CollectionDefinitionBuilder): void => {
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
  c.date('postingDate').nullable();
  c.text('remarks').nullable();
};

const documentIndexes = (
  c: CollectionDefinitionBuilder,
  table: string,
): void => {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.index(['status'], { name: `ix_${table}_status` });
  c.index(['number'], { name: `ix_${table}_number` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
  c.index(['unitId'], { name: `ix_${table}_unit` });
  c.index(['postingDate', 'id'], { name: `ix_${table}_date` });
};

const DOCUMENTS = [
  { name: 'boms', table: 'boms' },
  { name: 'workOrders', table: 'work_orders' },
  { name: 'jobCards', table: 'job_cards' },
  { name: 'manufactureTransfers', table: 'manufacture_transfers' },
  { name: 'manufactureEntries', table: 'manufacture_entries' },
  { name: 'manufactureConsumptions', table: 'manufacture_consumptions' },
  { name: 'productionCostings', table: 'production_costings' },
] as const;

const migration: MigrationDefinition = defineMigration({
  name: '202612250100_manufacturing_foundation',
  async up({ builder, query }) {
    // The station is made first: the operation's default station names it.
    await builder.createCollection('workstations', (c) => {
      catalogColumns(c);
      // workstation.json: `hour_rate` is the sum of the cost rows (`set_hour_rate`); `warehouse` the default workshop warehouse.
      c.decimal('hourRate', MONEY).notNull().defaultTo(0);
      // The parts of the hourly cost (Workstation Cost rows: electricity, consumables, rent, wages): with Kế toán on only.
      c.decimal('hourRateElectricity', MONEY).notNull().defaultTo(0);
      c.decimal('hourRateConsumable', MONEY).notNull().defaultTo(0);
      c.decimal('hourRateRent', MONEY).notNull().defaultTo(0);
      c.decimal('hourRateLabour', MONEY).notNull().defaultTo(0);
      // Rule of the circulars (TT99 TK 154 d), not in ERPNext: hours of a month at normal capacity; with Kế toán on only.
      c.decimal('normalCapacityHours', { precision: 12, scale: 2 }).nullable();
      link(c, 'operatingComponentAccountId', 'accounts');
      link(c, 'warehouseId', 'warehouses');
      c.text('description').nullable();
      catalogIndexes(c, 'workstations');
    });
    await builder.createCollection('operations', (c) => {
      catalogColumns(c);
      link(c, 'defaultWorkstationId', 'workstations');
      c.text('description').nullable();
      catalogIndexes(c, 'operations');
    });

    await builder.createCollection('manufacturingSettings', (c) => {
      c.string('id', { length: 64 }).notNull();
      c.decimal('overproductionPercentageForWorkOrder', {
        precision: 9,
        scale: 4,
      })
        .notNull()
        .defaultTo(0);
      c.decimal('transferExtraMaterialsPercentage', { precision: 9, scale: 4 })
        .notNull()
        .defaultTo(0);
      c.string('backflushRawMaterialsBasedOn', { length: 16 })
        .notNull()
        .defaultTo('bom');
      c.boolean('materialConsumption').notNull().defaultTo(false);
      c.boolean('validateComponentsQuantitiesPerBom').notNull().defaultTo(false);
      c.string('defaultWipWarehouseId', { length: 64 }).nullable();
      c.string('defaultFgWarehouseId', { length: 64 }).nullable();
      c.string('defaultOperatingCostAccountId', { length: 64 }).nullable();
      c.string('updatedById', { length: 64 }).nullable();
      c.datetime('updatedAt').notNull();
      c.primary('id', { name: 'pk_manufacturing_settings' });
    });
    await query
      .insertInto('manufacturingSettings')
      .values({ id: 'main', updatedAt: new Date() })
      .execute();

    for (const document of DOCUMENTS)
      await builder.createCollection(document.name, (c) => {
        documentColumns(c);
        documentIndexes(c, document.table);
      });
  },
  async down({ builder }) {
    for (const document of [...DOCUMENTS].reverse())
      await builder.dropCollection(document.name);
    await builder.dropCollection('manufacturingSettings');
    await builder.dropCollection('operations');
    await builder.dropCollection('workstations');
  },
});

export default migration;
