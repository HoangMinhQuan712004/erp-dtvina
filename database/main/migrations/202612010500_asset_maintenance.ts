import {
  defineMigration,
  type CollectionDefinitionBuilder,
  type MigrationDefinition,
} from '@nocobase/db';
import type { Knex } from 'knex';

/**
 * Asset maintenance (ERPNext assets/doctype/{asset_maintenance_team, maintenance_team_member, asset_maintenance,
 * asset_maintenance_task, asset_maintenance_log}, and `maintenance_required` of asset.json).
 *
 * - `maintenanceTeams` (asset_maintenance_team.json, a catalog named by `maintenance_team_name`) with `maintenanceTeamMembers`.
 * - `assetMaintenances` (asset_maintenance.json, a catalog named by the asset it keeps: `autoname: field:asset_name`) with
 *   `assetMaintenanceTasks` (asset_maintenance_task.json). `taskKey` is the row's lasting key: a saved row gets a new id on every save,
 *   while a maintenance log names its task, so the log holds this key (assets-maintenance.md).
 * - `assetMaintenanceLogs` (asset_maintenance_log.json, submittable). `certificate_attachement` is not a column: the certificate is a file
 *   of the record's attachments block.
 * - `assets.maintenanceRequired` (asset.json, `allow_on_submit`).
 * - Not made: `company` (one company), `naming_series`, `amended_from` (a wrong document is cancelled and made again).
 *
 * Indexes on every filterable and every catalog column (`tests/server/documents-indexes.test.ts`), trigram on PostgreSQL for the
 * search column. Nothing has a foreign key. Self-contained. `down` drops what `up` made and nothing else.
 */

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
  c.string('postingStatus', { length: 16 }).nullable();
};

const documentIndexes = (c: CollectionDefinitionBuilder, base: string): void => {
  c.index(['createdAt', 'id'], { name: `ix_${base}_created` });
  c.index(['status'], { name: `ix_${base}_status` });
  c.index(['number'], { name: `ix_${base}_number` });
  c.index(['ownerId'], { name: `ix_${base}_owner` });
  c.index(['unitId'], { name: `ix_${base}_unit` });
  c.index(['postingStatus'], { name: `ix_${base}_posting_status` });
};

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

function lineBase(c: CollectionDefinitionBuilder, table: string): void {
  c.string('id', { length: 64 }).notNull();
  c.string('documentId', { length: 64 }).notNull();
  c.integer('sort').nullable();
  c.primary('id', { name: `pk_${table}` });
  c.index(['documentId'], { name: `ix_${table}_document` });
}

const belongs = (
  c: CollectionDefinitionBuilder,
  field: string,
  target: string,
): void => {
  c.belongsTo(`${field}Record`, target, {
    foreignKey: field,
    targetKey: 'id',
    constraints: false,
  });
};

const index = (
  c: CollectionDefinitionBuilder,
  table: string,
  field: string,
  column: string,
): void => {
  c.index([field], { name: `ix_${table}_${column}` });
};

const TRIGRAM: readonly (readonly [table: string, column: string])[] = [
  ['maintenance_teams', 'search_text'],
  ['asset_maintenances', 'search_text'],
  ['asset_maintenance_logs', 'search_text'],
  ['asset_maintenance_logs', 'asset'],
];
const trigramName = (table: string, column: string): string =>
  `ix_${table}_${column}_trgm`;

const migration: MigrationDefinition = defineMigration({
  name: '202612010500_asset_maintenance',
  async up({ builder, connection }) {
    await builder.createCollection('maintenanceTeamMembers', (c) => {
      const t = 'maintenance_team_members';
      lineBase(c, t);
      c.string('teamMember', { length: 64 }).notNull();
      c.string('maintenanceRole', { length: 140 }).notNull();
      index(c, t, 'teamMember', 'team_member');
      index(c, t, 'maintenanceRole', 'maintenance_role');
    });
    await builder.createCollection('maintenanceTeams', (c) => {
      catalogColumns(c);
      c.string('maintenanceManager', { length: 64 }).nullable();
      c.hasMany('members', 'maintenanceTeamMembers', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      catalogIndexes(c, 'maintenance_teams');
      index(c, 'maintenance_teams', 'maintenanceManager', 'maintenance_manager');
    });

    await builder.createCollection('assetMaintenanceTasks', (c) => {
      const t = 'asset_maintenance_tasks';
      lineBase(c, t);
      c.string('taskKey', { length: 64 }).notNull();
      c.string('maintenanceTask', { length: 255 }).notNull();
      c.string('maintenanceType', { length: 32 }).nullable();
      c.string('maintenanceStatus', { length: 16 }).notNull().defaultTo('planned');
      c.date('startDate').notNull();
      c.string('periodicity', { length: 16 }).notNull();
      c.date('endDate').nullable();
      c.boolean('certificateRequired').notNull().defaultTo(false);
      c.string('assignTo', { length: 64 }).nullable();
      c.date('nextDueDate').nullable();
      c.date('lastCompletionDate').nullable();
      c.text('description').nullable();
      index(c, t, 'taskKey', 'task_key');
      index(c, t, 'maintenanceStatus', 'maintenance_status');
      index(c, t, 'assignTo', 'assign_to');
      index(c, t, 'nextDueDate', 'next_due_date');
    });
    await builder.createCollection('assetMaintenances', (c) => {
      const t = 'asset_maintenances';
      catalogColumns(c);
      c.string('referenceDoctype', { length: 16 }).notNull().defaultTo('asset');
      c.string('asset', { length: 64 }).notNull();
      c.string('assetCategory', { length: 64 }).nullable();
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('maintenanceTeam', { length: 64 }).notNull();
      c.string('maintenanceManager', { length: 64 }).nullable();
      c.hasMany('tasks', 'assetMaintenanceTasks', {
        foreignKey: 'documentId',
        sourceKey: 'id',
        constraints: false,
      });
      belongs(c, 'assetCategory', 'assetCategories');
      belongs(c, 'maintenanceTeam', 'maintenanceTeams');
      catalogIndexes(c, t);
      c.unique(['asset'], { name: `uq_${t}_asset` });
      index(c, t, 'assetCategory', 'asset_category');
      index(c, t, 'maintenanceTeam', 'maintenance_team');
      index(c, t, 'maintenanceManager', 'maintenance_manager');
    });

    await builder.createCollection('assetMaintenanceLogs', (c) => {
      const t = 'asset_maintenance_logs';
      documentColumns(c);
      c.string('assetMaintenance', { length: 64 }).nullable();
      c.string('asset', { length: 64 }).nullable();
      c.string('itemCode', { length: 64 }).nullable();
      c.string('itemName', { length: 255 }).nullable();
      c.string('task', { length: 64 }).nullable();
      c.string('taskName', { length: 255 }).nullable();
      c.string('maintenanceType', { length: 32 }).nullable();
      c.string('periodicity', { length: 16 }).nullable();
      c.string('assignee', { length: 64 }).nullable();
      c.date('dueDate').nullable();
      c.date('completionDate').nullable();
      c.string('maintenanceStatus', { length: 16 }).notNull().defaultTo('planned');
      c.boolean('hasCertificate').notNull().defaultTo(false);
      c.text('description').nullable();
      c.text('actionsPerformed').nullable();
      belongs(c, 'assetMaintenance', 'assetMaintenances');
      c.primary('id', { name: `pk_${t}` });
      documentIndexes(c, t);
      index(c, t, 'assetMaintenance', 'asset_maintenance');
      index(c, t, 'asset', 'asset');
      index(c, t, 'task', 'task');
      index(c, t, 'assignee', 'assignee');
      index(c, t, 'dueDate', 'due_date');
      index(c, t, 'completionDate', 'completion_date');
      index(c, t, 'maintenanceStatus', 'maintenance_status');
    });

    await builder.alterCollection('assets', (c) => {
      c.boolean('maintenanceRequired').notNull().defaultTo(false);
      c.index(['maintenanceRequired'], {
        name: 'ix_assets_maintenance_required',
      });
    });

    if (connection.dialect !== 'postgres') return;
    const knex = await connection.client<Knex>();
    const found = await knex.raw<{ rows: { schema: string }[] }>(
      "SELECT extnamespace::regnamespace::text AS schema FROM pg_extension WHERE extname = 'pg_trgm'",
    );
    const ops = `${found.rows[0]?.schema ?? 'public'}.gin_trgm_ops`;
    for (const [table, column] of TRIGRAM) {
      const expression = column === 'search_text' ? '??' : 'lower(??)';
      await knex.raw(`CREATE INDEX ?? ON ?? USING gin (${expression} ${ops})`, [
        trigramName(table, column),
        table,
        column,
      ]);
    }
  },
  async down({ builder, connection }) {
    const knex = await connection.client<Knex>();
    if (connection.dialect === 'postgres')
      for (const [table, column] of [...TRIGRAM].reverse())
        await knex.raw('DROP INDEX IF EXISTS ??', [trigramName(table, column)]);
    await builder.alterCollection('assets', (c) => {
      c.dropFields('maintenanceRequired');
    });
    for (const name of [
      'assetMaintenanceLogs',
      'assetMaintenances',
      'assetMaintenanceTasks',
      'maintenanceTeams',
      'maintenanceTeamMembers',
    ])
      await builder.dropCollection(name);
  },
});

export default migration;
