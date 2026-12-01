import { catalog, nameField } from '../catalogs/types.js';
import type {
  DocumentFieldDefinition,
  DocumentType,
  DocumentTypeDefinition,
} from '../documents/registry.js';
import { defineDocumentType } from '../documents/registry.js';
import { PERIODICITIES } from './maintenance-math.js';
import { ACCOUNTING_SUBSYSTEM } from './types.js';

/**
 * Asset maintenance (ERPNext assets/doctype/{asset_maintenance_team, maintenance_team_member, asset_maintenance,
 * asset_maintenance_task, asset_maintenance_log}). Names and declarations only: the rules are `maintenance-rules.ts`, the work
 * the log does is `maintenance-log.ts`. The tables are `database/main/migrations/202612010500_asset_maintenance.ts`; a change here
 * needs a new migration.
 *
 * Not columns, as everywhere in the books: `company` (one company), `naming_series`, `amended_from`. The read-only names that
 * ERPNext fetches (`full_name`, `assign_to_name`, `maintenance_manager_name`) are not kept: a person is read by the user's name.
 * `certificate_attachement` is the record's attachments block.
 */

export const MAINTENANCE_TEAM = 'maintenanceTeam';
export const MAINTENANCE_TEAM_COLLECTION = 'maintenanceTeams';
export const MAINTENANCE_TEAM_MEMBERS = 'members';
export const MAINTENANCE_TEAM_MEMBERS_COLLECTION = 'maintenanceTeamMembers';
export const ASSET_MAINTENANCE = 'assetMaintenance';
export const ASSET_MAINTENANCE_COLLECTION = 'assetMaintenances';
export const ASSET_MAINTENANCE_TASKS = 'tasks';
export const ASSET_MAINTENANCE_TASKS_COLLECTION = 'assetMaintenanceTasks';
export const ASSET_MAINTENANCE_LOG = 'assetMaintenanceLog';
export const ASSET_MAINTENANCE_LOG_COLLECTION = 'assetMaintenanceLogs';

/** asset_maintenance_task.json `maintenance_type`. */
export const MAINTENANCE_TYPES = ['preventiveMaintenance', 'calibration'] as const;
/** asset_maintenance_task.json `maintenance_status`. */
export const TASK_STATUSES = ['planned', 'overdue', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
/** asset_maintenance_log.json `maintenance_status`. */
export const LOG_STATUSES = [
  'planned',
  'completed',
  'cancelled',
  'overdue',
] as const;
export type LogStatus = (typeof LOG_STATUSES)[number];

const make = (
  scope: string,
  name: string,
  definition: Omit<DocumentFieldDefinition, 'title'>,
): DocumentFieldDefinition => ({
  ...definition,
  title: `${scope}.fields.${name}`,
});
const choice = (
  scope: string,
  name: string,
  values: readonly string[],
  extra: Partial<DocumentFieldDefinition> = {},
): DocumentFieldDefinition =>
  make(scope, name, {
    type: 'choice',
    options: values.map((value) => ({
      value,
      title: `${scope}.options.${name}.${value}`,
    })),
    ...extra,
  });

// ------------------------------------------------------------------------------------------------------------------ the team

const T = 'accounting.maintenanceTeam';

/** asset_maintenance_team.json with maintenance_team_member.json: named by `maintenance_team_name`. */
const maintenanceTeam = catalog(
  MAINTENANCE_TEAM,
  MAINTENANCE_TEAM_COLLECTION,
  ACCOUNTING_SUBSYSTEM,
  null,
  {
    maintenanceManager: make(T, 'maintenanceManager', {
      type: 'string',
      maxLength: 64,
      ref: 'user',
      filterable: true,
    }),
  },
  [
    {
      key: MAINTENANCE_TEAM_MEMBERS,
      collection: MAINTENANCE_TEAM_MEMBERS_COLLECTION,
      title: `${T}.lines.members`,
      fields: {
        teamMember: make(T, 'teamMember', {
          type: 'string',
          maxLength: 64,
          ref: 'user',
          required: true,
          filterable: true,
        }),
        maintenanceRole: make(T, 'maintenanceRole', {
          type: 'string',
          maxLength: 140,
          required: true,
          filterable: true,
        }),
      },
    },
  ],
);

// ----------------------------------------------------------------------------------------------------------- the maintenance

const M = 'accounting.assetMaintenance';

/**
 * asset_maintenance.json with asset_maintenance_task.json: named by the asset it keeps (`autoname: field:asset_name`), so its code is the
 * card's number and one card has one maintenance. The name is set by the server from the card; `referenceDoctype` is the fixed kind of
 * the link, which lets the form pick a card as a dynamic link does (the same device as an auto repeat's source).
 */
const assetMaintenance: DocumentTypeDefinition = (() => {
  const base = catalog(
    ASSET_MAINTENANCE,
    ASSET_MAINTENANCE_COLLECTION,
    ACCOUNTING_SUBSYSTEM,
    null,
    {
      referenceDoctype: choice(M, 'referenceDoctype', ['asset'], {
        required: true,
        default: 'asset',
      }),
      asset: make(M, 'asset', {
        type: 'string',
        maxLength: 64,
        required: true,
        filterable: true,
        dynamicLink: { typeField: 'referenceDoctype', targets: ['asset'] },
      }),
      assetCategory: make(M, 'assetCategory', {
        type: 'catalog',
        catalog: 'assetCategory',
        filterable: true,
      }),
      itemCode: make(M, 'itemCode', { type: 'string', maxLength: 64 }),
      itemName: make(M, 'itemName', {
        type: 'string',
        maxLength: 255,
        searchable: true,
      }),
      maintenanceTeam: make(M, 'maintenanceTeam', {
        type: 'catalog',
        catalog: MAINTENANCE_TEAM,
        required: true,
        filterable: true,
      }),
      maintenanceManager: make(M, 'maintenanceManager', {
        type: 'string',
        maxLength: 64,
        ref: 'user',
        filterable: true,
      }),
    },
    [
      {
        key: ASSET_MAINTENANCE_TASKS,
        collection: ASSET_MAINTENANCE_TASKS_COLLECTION,
        title: `${M}.lines.tasks`,
        fields: {
          // The row's lasting key: a saved row gets a new id on every save, while a log names its task.
          taskKey: make(M, 'taskKey', { type: 'string', maxLength: 64 }),
          maintenanceTask: make(M, 'maintenanceTask', {
            type: 'string',
            maxLength: 255,
            required: true,
          }),
          maintenanceType: choice(M, 'maintenanceType', MAINTENANCE_TYPES),
          maintenanceStatus: choice(M, 'maintenanceStatus', TASK_STATUSES, {
            required: true,
            default: 'planned',
            filterable: true,
          }),
          startDate: make(M, 'startDate', { type: 'date', required: true }),
          periodicity: choice(M, 'periodicity', PERIODICITIES, {
            required: true,
          }),
          endDate: make(M, 'endDate', { type: 'date' }),
          certificateRequired: make(M, 'certificateRequired', {
            type: 'boolean',
            default: false,
          }),
          assignTo: make(M, 'assignTo', {
            type: 'string',
            maxLength: 64,
            ref: 'user',
            filterable: true,
          }),
          nextDueDate: make(M, 'nextDueDate', {
            type: 'date',
            filterable: true,
          }),
          lastCompletionDate: make(M, 'lastCompletionDate', { type: 'date' }),
          description: make(M, 'description', { type: 'text' }),
        },
      },
    ],
  );
  return {
    ...base,
    fields: { ...base.fields, name: { ...nameField, required: false } },
    // The record is named by its card: `field:asset_name`, which is the card's number.
    naming: {
      key: async (values, _settings, reader) => {
        const asset =
          typeof values.asset === 'string' ? values.asset.trim() : '';
        return asset ? reader.numberOf('assets', asset) : null;
      },
      onTaken: 'refuse',
    },
  };
})();

/** The catalogs of the maintenance, in dependency order (the maintenance names its team; both come after the asset catalogs). */
export const MAINTENANCE_CATALOGS: readonly DocumentType[] = [
  maintenanceTeam,
  assetMaintenance,
].map((definition) => defineDocumentType(definition));

// ---------------------------------------------------------------------------------------------------------------------- the log

const L = 'accounting.assetMaintenanceLog';

/** asset_maintenance_log.json: submittable (`on_submit`, `on_cancel` move the task's dates). */
export function createAssetMaintenanceLogType(
  onStep?: NonNullable<DocumentTypeDefinition['onStep']>,
  afterApproval?: DocumentTypeDefinition['afterApproval'],
): DocumentType {
  return defineDocumentType({
    key: ASSET_MAINTENANCE_LOG,
    collection: ASSET_MAINTENANCE_LOG_COLLECTION,
    kind: 'document',
    title: `${L}.title`,
    subsystem: ACCOUNTING_SUBSYSTEM,
    // naming_series ACC-AML-.YYYY.-
    numbering: { pattern: 'NKBT-{YYYY}-{#####}', reset: 'year' },
    fields: {
      assetMaintenance: make(L, 'assetMaintenance', {
        type: 'catalog',
        catalog: ASSET_MAINTENANCE,
        filterable: true,
      }),
      asset: make(L, 'asset', {
        type: 'string',
        maxLength: 64,
        filterable: true,
      }),
      itemCode: make(L, 'itemCode', { type: 'string', maxLength: 64 }),
      itemName: make(L, 'itemName', { type: 'string', maxLength: 255 }),
      task: make(L, 'task', { type: 'string', maxLength: 64, filterable: true }),
      taskName: make(L, 'taskName', { type: 'string', maxLength: 255 }),
      maintenanceType: choice(L, 'maintenanceType', MAINTENANCE_TYPES),
      periodicity: choice(L, 'periodicity', PERIODICITIES),
      assignee: make(L, 'assignee', {
        type: 'string',
        maxLength: 64,
        ref: 'user',
        filterable: true,
      }),
      dueDate: make(L, 'dueDate', { type: 'date', filterable: true }),
      completionDate: make(L, 'completionDate', {
        type: 'date',
        filterable: true,
      }),
      maintenanceStatus: choice(L, 'maintenanceStatus', LOG_STATUSES, {
        required: true,
        default: 'planned',
        filterable: true,
      }),
      hasCertificate: make(L, 'hasCertificate', {
        type: 'boolean',
        default: false,
      }),
      description: make(L, 'description', { type: 'text' }),
      actionsPerformed: make(L, 'actionsPerformed', { type: 'text' }),
    },
    ...(onStep ? { onStep } : {}),
    ...(afterApproval ? { afterApproval } : {}),
  });
}

/** What asset_maintenance_log.json lets be changed once the log is approved (`allow_on_submit`: the actions performed). */
export const ASSET_MAINTENANCE_LOG_AFTER_APPROVAL_FIELDS: readonly string[] = [
  'actionsPerformed',
];
