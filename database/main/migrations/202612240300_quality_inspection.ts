import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * K57c, quality inspection (docs/design/kho-fields/k7-chat-luong-chot-ky-tai-san.md, part A; the names follow ERPNext: `Quality Inspection`,
 * `Quality Inspection Reading`, `Quality Inspection Template`, `Item Quality Inspection Parameter`, `Quality Inspection Parameter`,
 * `Quality Inspection Parameter Group`).
 *
 * New tables:
 * - three catalogs named by their own name (`autoname: field:…`): `qualityInspectionParameterGroups` ("Nhóm chỉ tiêu"),
 *   `qualityInspectionParameters` ("Chỉ tiêu", with its group) and `qualityInspectionTemplates` ("Mẫu kiểm") with its child table
 *   `qualityInspectionTemplateParameters` (the parameters a template reads and how each is judged);
 * - the document `qualityInspections` ("Phiếu kiểm", numbered KN-{YYYY}-{#####} from the numbering page) with its child table
 *   `qualityInspectionReadings` (ten readings per parameter, and the parameter's own status). The inspection posts nothing: it has no
 *   entry in the stock ledger or the general ledger.
 *
 * New columns: on `items` the two flags and the template (`inspectionRequiredBeforePurchase`, `inspectionRequiredBeforeDelivery`,
 * `qualityInspectionTemplate`); on `stockSettings` the three boxes (`actionIfQualityInspectionIsNotSubmitted` and
 * `actionIfQualityInspectionIsRejected`, each `Stop` or `Warn`, and `allowToMakeQualityInspectionAfterPurchaseOrDelivery`); on the lines
 * of the purchase receipt, the purchase invoice and the stock entry `qualityInspection` (the inspection of the row); on `stockEntries`
 * `inspectionRequired`. The feature starts off, so nothing is switched on for an installation that exists.
 *
 * Self-contained; `down` drops what `up` made.
 */

const INSPECTED_LINES = ['purchaseReceiptItems', 'purchaseInvoiceItems', 'stockEntryItems'] as const;

const catalogColumns = (c: CollectionDefinitionBuilder): void => {
  c.string('id', { length: 64 }).notNull();
  c.string('code', { length: 100 }).nullable();
  c.boolean('active').notNull().defaultTo(true);
  c.string('ownerId', { length: 64 }).nullable();
  c.string('createdById', { length: 64 }).nullable();
  c.string('updatedById', { length: 64 }).nullable();
  c.text('searchText').nullable();
  c.datetime('createdAt').notNull();
  c.datetime('updatedAt').notNull();
  c.string('name', { length: 140 }).notNull();
};

const catalogIndexes = (c: CollectionDefinitionBuilder, table: string): void => {
  c.primary('id', { name: `pk_${table}` });
  c.index(['createdAt', 'id'], { name: `ix_${table}_created` });
  c.unique(['code'], { name: `uq_${table}_code` });
  c.unique(['name'], { name: `uq_${table}_name` });
  c.index(['active'], { name: `ix_${table}_active` });
  c.index(['ownerId'], { name: `ix_${table}_owner` });
};

const migration: MigrationDefinition = defineMigration({
  name: '202612240300_quality_inspection',
  async up({ builder, connection }) {
    await builder.createCollection('qualityInspectionParameterGroups', (c: CollectionDefinitionBuilder) => {
      catalogColumns(c);
      catalogIndexes(c, 'qi_parameter_groups');
    });

    await builder.createCollection('qualityInspectionParameters', (c: CollectionDefinitionBuilder) => {
      catalogColumns(c);
      c.text('description').nullable();
      c.string('parameterGroup', { length: 64 }).nullable();
      catalogIndexes(c, 'qi_parameters');
      c.index(['parameterGroup'], { name: 'ix_qi_parameters_group' });
      c.belongsTo('parameterGroupRecord', 'qualityInspectionParameterGroups', {
        foreignKey: 'parameterGroup',
        targetKey: 'id',
        constraints: false,
      });
    });

    await builder.createCollection('qualityInspectionTemplateParameters', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('specification', { length: 64 }).notNull();
      c.string('value', { length: 140 }).nullable();
      c.boolean('numeric').notNull().defaultTo(true);
      c.boolean('formulaBasedCriteria').notNull().defaultTo(false);
      c.decimal('minValue', { precision: 21, scale: 9 }).nullable();
      c.decimal('maxValue', { precision: 21, scale: 9 }).nullable();
      c.text('acceptanceFormula').nullable();
      c.primary('id', { name: 'pk_qi_template_parameters' });
      c.index(['documentId', 'sort'], { name: 'ix_qi_template_parameters_document' });
      c.index(['documentId', 'specification'], { name: 'ix_qi_template_parameters_specification' });
      c.belongsTo('specificationRecord', 'qualityInspectionParameters', {
        foreignKey: 'specification',
        targetKey: 'id',
        constraints: false,
      });
    });

    await builder.createCollection('qualityInspectionTemplates', (c: CollectionDefinitionBuilder) => {
      catalogColumns(c);
      catalogIndexes(c, 'qi_templates');
      c.hasMany('parameters', 'qualityInspectionTemplateParameters', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });

    await builder.createCollection('qualityInspectionReadings', (c: CollectionDefinitionBuilder) => {
      c.string('id', { length: 64 }).notNull();
      c.string('documentId', { length: 64 }).notNull();
      c.integer('sort').nullable();
      c.string('specification', { length: 64 }).notNull();
      c.string('parameterGroup', { length: 64 }).nullable();
      c.string('value', { length: 140 }).nullable();
      for (let i = 1; i <= 10; i += 1) c.string(`reading${i}`, { length: 140 }).nullable();
      c.string('readingValue', { length: 140 }).nullable();
      c.string('status', { length: 16 }).nullable();
      c.boolean('numeric').notNull().defaultTo(true);
      c.boolean('manualInspection').notNull().defaultTo(false);
      c.boolean('formulaBasedCriteria').notNull().defaultTo(false);
      c.decimal('minValue', { precision: 21, scale: 9 }).nullable();
      c.decimal('maxValue', { precision: 21, scale: 9 }).nullable();
      c.text('acceptanceFormula').nullable();
      c.primary('id', { name: 'pk_qi_readings' });
      c.index(['documentId', 'sort'], { name: 'ix_qi_readings_document' });
      c.index(['documentId', 'specification'], { name: 'ix_qi_readings_specification' });
      c.index(['documentId', 'parameterGroup'], { name: 'ix_qi_readings_group' });
      // The document list's rule: each filterable column of a line has an index of its own.
      c.index(['specification'], { name: 'ix_qi_readings_specification_only' });
      c.index(['parameterGroup'], { name: 'ix_qi_readings_group_only' });
      c.index(['status'], { name: 'ix_qi_readings_status' });
    });

    await builder.createCollection('qualityInspections', (c: CollectionDefinitionBuilder) => {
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
      c.date('reportDate').nullable();
      /** `Accepted` or `Rejected`: worked out from the readings unless `manualInspection`. (ERPNext's `status`.) */
      c.string('inspectionStatus', { length: 16 }).nullable();
      c.boolean('manualInspection').notNull().defaultTo(false);
      c.string('inspectionType', { length: 16 }).notNull().defaultTo('Incoming');
      c.string('referenceType', { length: 32 }).nullable();
      c.string('referenceName', { length: 64 }).nullable();
      c.string('referenceNumber', { length: 64 }).nullable();
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.text('description').nullable();
      c.string('batchNo', { length: 140 }).nullable();
      c.text('serialNo').nullable();
      c.decimal('sampleSize', { precision: 21, scale: 9 }).notNull().defaultTo(1);
      c.string('qualityInspectionTemplate', { length: 64 }).nullable();
      c.string('inspectedBy', { length: 64 }).nullable();
      c.string('verifiedBy', { length: 140 }).nullable();
      c.text('remarks').nullable();
      c.string('childRowReference', { length: 64 }).nullable();
      c.primary('id', { name: 'pk_quality_inspections' });
      c.index(['createdAt', 'id'], { name: 'ix_quality_inspections_created' });
      c.index(['status'], { name: 'ix_quality_inspections_status' });
      c.index(['number'], { name: 'ix_quality_inspections_number' });
      c.index(['ownerId'], { name: 'ix_quality_inspections_owner' });
      c.index(['unitId'], { name: 'ix_quality_inspections_unit' });
      c.index(['reportDate'], { name: 'ix_quality_inspections_report_date' });
      c.index(['inspectionStatus'], { name: 'ix_quality_inspections_result' });
      c.index(['inspectionType'], { name: 'ix_quality_inspections_type' });
      c.index(['referenceType', 'referenceName'], { name: 'ix_quality_inspections_reference' });
      c.index(['referenceName'], { name: 'ix_quality_inspections_reference_name' });
      c.index(['itemCode'], { name: 'ix_quality_inspections_item' });
      c.index(['qualityInspectionTemplate'], { name: 'ix_quality_inspections_template' });
      c.index(['inspectedBy'], { name: 'ix_quality_inspections_inspected_by' });
      c.index(['batchNo'], { name: 'ix_quality_inspections_batch_no' });
      c.belongsTo('itemCodeRecord', 'items', { foreignKey: 'itemCode', targetKey: 'id', constraints: false });
      c.belongsTo('qualityInspectionTemplateRecord', 'qualityInspectionTemplates', {
        foreignKey: 'qualityInspectionTemplate',
        targetKey: 'id',
        constraints: false,
      });
      c.hasMany('readings', 'qualityInspectionReadings', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
    });

    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm');
      const found = await knex.raw<{ rows: { schema: string }[] }>(
        "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
      );
      const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
      for (const column of ['scope_users', 'scope_units', 'viewer_users', 'approver_users', 'work_units', 'search_text', 'inspected_by'])
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_quality_inspections_${column} ON ?? USING gin (?? ${ops})`,
          ['quality_inspections', column],
        );
      // "Contains" on a text column compiles to `lower(column)` (tests/server/documents-indexes.test.ts).
      for (const column of ['reference_name', 'batch_no'])
        await knex.raw(
          `CREATE INDEX IF NOT EXISTS ix_quality_inspections_${column}_trgm ON quality_inspections USING gin (lower(${column}) ${ops})`,
        );
      for (const table of ['quality_inspection_parameter_groups', 'quality_inspection_parameters', 'quality_inspection_templates']) {
        await knex.raw(`CREATE INDEX IF NOT EXISTS ix_${table}_name_trgm ON ${table} USING gin (lower(name) ${ops})`);
        await knex.raw(`CREATE INDEX IF NOT EXISTS ix_${table}_search_text ON ${table} USING gin (search_text ${ops})`);
      }
      await knex.raw(
        `CREATE INDEX IF NOT EXISTS ix_qi_readings_status_trgm ON quality_inspection_readings USING gin (lower(status) ${ops})`,
      );
    }

    await builder.alterCollection('items', (c) => {
      c.boolean('inspectionRequiredBeforePurchase').notNull().defaultTo(false);
      c.boolean('inspectionRequiredBeforeDelivery').notNull().defaultTo(false);
      c.string('qualityInspectionTemplate', { length: 64 }).nullable();
      c.index(['inspectionRequiredBeforePurchase'], { name: 'ix_items_inspection_before_purchase' });
      c.index(['inspectionRequiredBeforeDelivery'], { name: 'ix_items_inspection_before_delivery' });
      c.index(['qualityInspectionTemplate'], { name: 'ix_items_quality_inspection_template' });
      c.belongsTo('qualityInspectionTemplateRecord', 'qualityInspectionTemplates', {
        foreignKey: 'qualityInspectionTemplate',
        targetKey: 'id',
        constraints: false,
      });
    });

    await builder.alterCollection('stockSettings', (c) => {
      c.string('actionIfQualityInspectionIsNotSubmitted', { length: 8 }).notNull().defaultTo('Stop');
      c.string('actionIfQualityInspectionIsRejected', { length: 8 }).notNull().defaultTo('Stop');
      c.boolean('allowToMakeQualityInspectionAfterPurchaseOrDelivery').notNull().defaultTo(false);
    });

    for (const table of INSPECTED_LINES)
      await builder.alterCollection(table, (c) => {
        c.string('qualityInspection', { length: 64 }).nullable();
        c.index(['qualityInspection'], { name: `ix_${table.replace(/([A-Z])/g, '_$1').toLowerCase()}_qi` });
      });

    await builder.alterCollection('stockEntries', (c) => {
      c.boolean('inspectionRequired').notNull().defaultTo(false);
    });
  },

  async down({ builder, connection }) {
    await builder.alterCollection('stockEntries', (c) => {
      c.dropFields('inspectionRequired');
    });
    for (const table of [...INSPECTED_LINES].reverse()) {
      const index = `ix_${table.replace(/([A-Z])/g, '_$1').toLowerCase()}_qi`;
      await builder.alterCollection(table, (c) => {
        c.dropIndex(index);
      });
      await builder.alterCollection(table, (c) => {
        c.dropFields('qualityInspection');
      });
    }
    await builder.alterCollection('stockSettings', (c) => {
      c.dropFields(
        'allowToMakeQualityInspectionAfterPurchaseOrDelivery',
        'actionIfQualityInspectionIsRejected',
        'actionIfQualityInspectionIsNotSubmitted',
      );
    });
    await builder.alterCollection('items', (c) => {
      c.dropIndex('ix_items_quality_inspection_template');
      c.dropIndex('ix_items_inspection_before_delivery');
      c.dropIndex('ix_items_inspection_before_purchase');
    });
    await builder.alterCollection('items', (c) => {
      c.dropFields(
        'qualityInspectionTemplateRecord',
        'qualityInspectionTemplate',
        'inspectionRequiredBeforeDelivery',
        'inspectionRequiredBeforePurchase',
      );
    });
    if (connection.dialect === 'postgres') {
      const knex = await connection.client<Knex>();
      for (const column of ['scope_users', 'scope_units', 'viewer_users', 'approver_users', 'work_units', 'search_text', 'inspected_by'])
        await knex.raw(`DROP INDEX IF EXISTS ix_quality_inspections_${column}`);
      for (const column of ['reference_name', 'batch_no'])
        await knex.raw(`DROP INDEX IF EXISTS ix_quality_inspections_${column}_trgm`);
      for (const table of ['quality_inspection_parameter_groups', 'quality_inspection_parameters', 'quality_inspection_templates']) {
        await knex.raw(`DROP INDEX IF EXISTS ix_${table}_name_trgm`);
        await knex.raw(`DROP INDEX IF EXISTS ix_${table}_search_text`);
      }
      await knex.raw('DROP INDEX IF EXISTS ix_qi_readings_status_trgm');
    }
    await builder.dropCollection('qualityInspections');
    await builder.dropCollection('qualityInspectionReadings');
    await builder.dropCollection('qualityInspectionTemplates');
    await builder.dropCollection('qualityInspectionTemplateParameters');
    await builder.dropCollection('qualityInspectionParameters');
    await builder.dropCollection('qualityInspectionParameterGroups');
  },
});

export default migration;
