import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { TodoError, type TodoService } from '../todo/service.js';
import { companyToday } from './company-today.js';
import { AccountingError } from './errors.js';
import { calculateNextDueDate } from './maintenance-math.js';
import {
  ASSET_MAINTENANCE,
  ASSET_MAINTENANCE_COLLECTION,
  ASSET_MAINTENANCE_LOG,
  ASSET_MAINTENANCE_LOG_COLLECTION,
  ASSET_MAINTENANCE_TASKS,
  ASSET_MAINTENANCE_TASKS_COLLECTION,
  MAINTENANCE_TEAM_MEMBERS,
  MAINTENANCE_TEAM_MEMBERS_COLLECTION,
} from './maintenance-types.js';
import { refreshAsset } from './asset-schedule.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

/** The rows a record keeps in a line table, in order. */
export async function storedRows(
  tx: DatabaseConnection,
  collection: string,
  documentId: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom(collection)
    .selectAll()
    .where('documentId', '=', documentId)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

const membersOf = async (
  tx: DatabaseConnection,
  teamId: string,
): Promise<string[]> =>
  (await storedRows(tx, MAINTENANCE_TEAM_MEMBERS_COLLECTION, teamId)).flatMap(
    (row) => text(row.teamMember) ?? [],
  );

// ===================================================================================================== the team

/**
 * asset_maintenance_team.py `validate`: no member twice, the manager is a member, and a member who holds a task that is not cancelled
 * is not removed. ERPNext checks the three on every save; the manager only when the manager is new or changed, or has just left.
 */
export function maintenanceTeamRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const { tx } = context;
      const sent = change.lines?.[MAINTENANCE_TEAM_MEMBERS];
      const rows =
        sent ??
        (change.id
          ? await storedRows(tx, MAINTENANCE_TEAM_MEMBERS_COLLECTION, change.id)
          : []);
      // validate_unique_members
      const seen = new Set<string>();
      for (const [index, row] of rows.entries()) {
        const member = text(row.teamMember) ?? '';
        if (seen.has(member))
          refuse(
            'ACCOUNTING_MAINTENANCE_TEAM_DUPLICATE_MEMBER',
            `Row #${index + 1}: ${member} is already a member of this team.`,
            `lines.${MAINTENANCE_TEAM_MEMBERS}.${index}.teamMember`,
          );
        seen.add(member);
      }
      const manager =
        text('maintenanceManager' in change.values
          ? change.values.maintenanceManager
          : change.before?.maintenanceManager) ?? null;
      const previous = change.before
        ? new Set(
            (
              await storedRows(
                tx,
                MAINTENANCE_TEAM_MEMBERS_COLLECTION,
                change.id!,
              )
            ).flatMap((row) => text(row.teamMember) ?? []),
          )
        : new Set<string>();
      // validate_manager_is_member (a new manager, a changed one, or one who has just left the members)
      const managerBefore = text(change.before?.maintenanceManager);
      const left =
        managerBefore !== null && previous.has(managerBefore) && !seen.has(managerBefore);
      if (
        (!change.before || manager !== managerBefore || left) &&
        manager &&
        !seen.has(manager)
      )
        refuse(
          'ACCOUNTING_MAINTENANCE_TEAM_MANAGER_NOT_MEMBER',
          `Maintenance Manager ${manager} must be a member of the team.`,
          'maintenanceManager',
        );
      // validate_removed_members_have_no_tasks
      const removed = [...previous].filter((member) => !seen.has(member));
      if (removed.length && change.id) {
        const holding = await tx.query
          .selectFrom(ASSET_MAINTENANCE_TASKS_COLLECTION)
          .innerJoin(
            ASSET_MAINTENANCE_COLLECTION,
            `${ASSET_MAINTENANCE_COLLECTION}.id`,
            `${ASSET_MAINTENANCE_TASKS_COLLECTION}.documentId`,
          )
          .select([`${ASSET_MAINTENANCE_TASKS_COLLECTION}.assignTo as assignTo`])
          .where(`${ASSET_MAINTENANCE_COLLECTION}.maintenanceTeam`, '=', change.id)
          .where(`${ASSET_MAINTENANCE_TASKS_COLLECTION}.assignTo`, 'in', removed)
          .where(`${ASSET_MAINTENANCE_TASKS_COLLECTION}.maintenanceStatus`, '!=', 'cancelled')
          .execute<{ assignTo: string }>();
        const names = [...new Set(holding.map((row) => row.assignTo))];
        if (names.length)
          refuse(
            'ACCOUNTING_MAINTENANCE_TEAM_MEMBER_HAS_TASKS',
            `Reassign the maintenance tasks of ${names.join(', ')} before removing them from the team.`,
            `lines.${MAINTENANCE_TEAM_MEMBERS}`,
            { members: names },
          );
      }
    },
  };
}

// ============================================================================================== the maintenance

export interface MaintenanceDeps {
  readonly documents: () => DocumentService;
  readonly todos: () => TodoService | undefined;
  readonly callerFor: (userId: string) => DocumentCaller | undefined;
  readonly today?: () => string;
}

const todayOf = (deps: Pick<MaintenanceDeps, 'today'>): string =>
  (deps.today ?? (() => companyToday()))();

/** The card a maintenance keeps, as the rules read it. */
interface AssetFacts {
  readonly id: string;
  readonly number: string;
  readonly status: string;
  readonly assetCategory: string | null;
  readonly itemCode: string | null;
  readonly itemName: string | null;
}

async function readAssetFacts(
  tx: DatabaseConnection,
  id: string,
): Promise<AssetFacts | undefined> {
  const row = await tx.query
    .selectFrom('assets')
    .select(['id', 'number', 'status', 'assetCategory', 'itemCode', 'itemName'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return row
    ? {
        id: String(row.id),
        number: text(row.number) ?? String(row.id),
        status: String(row.status),
        assetCategory: text(row.assetCategory),
        itemCode: text(row.itemCode),
        itemName: text(row.itemName),
      }
    : undefined;
}

/**
 * The part of `validate` that works on the task rows (asset_maintenance.py:50-78), shared by a save and by the log that moves a task:
 * the dates, the next due date, the status of each row and its assignee. It changes the rows it is given and reports whether it did.
 */
export function validateTasks(
  rows: Row[],
  context: { readonly members: readonly string[]; readonly today: string },
): boolean {
  let changed = false;
  const set = (row: Row, field: string, value: unknown): void => {
    if ((row[field] ?? null) !== value) {
      row[field] = value;
      changed = true;
    }
  };
  for (const [index, row] of rows.entries()) {
    const at = `lines.${ASSET_MAINTENANCE_TASKS}.${index}`;
    const start = dateText(row.startDate);
    const end = dateText(row.endDate);
    let next = dateText(row.nextDueDate);
    const periodicity = text(row.periodicity);
    const name = text(row.maintenanceTask) ?? '';
    if (end && start && start >= end)
      refuse(
        'ACCOUNTING_MAINTENANCE_TASK_DATES',
        `Start date should be less than end date for task ${name}`,
        `${at}.endDate`,
      );
    if (!next && periodicity) {
      next = calculateNextDueDate({
        periodicity,
        startDate: start,
        endDate: end,
        lastCompletionDate: dateText(row.lastCompletionDate),
        today: context.today,
      });
      set(row, 'nextDueDate', next);
    }
    if (next && start && next < start)
      refuse(
        'ACCOUNTING_MAINTENANCE_TASK_NEXT_BEFORE_START',
        `Row #${index + 1}: Next Due Date cannot be before the Start Date`,
        `${at}.nextDueDate`,
      );
    // set_task_status: a task with no next due date is not late (`getdate(None)` is today).
    const status = text(row.maintenanceStatus) ?? 'planned';
    if (status !== 'cancelled') {
      if (next && next < context.today) set(row, 'maintenanceStatus', 'overdue');
      else if (status === 'overdue') set(row, 'maintenanceStatus', 'planned');
    }
    // validate_assignee
    if (text(row.maintenanceStatus) === 'cancelled') continue;
    const assignee = text(row.assignTo);
    if (!assignee)
      refuse(
        'ACCOUNTING_MAINTENANCE_TASK_ASSIGN_REQUIRED',
        `Row #${index + 1}: Please assign task to a member.`,
        `${at}.assignTo`,
      );
    else if (!context.members.includes(assignee))
      refuse(
        'ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_NOT_MEMBER',
        `Row #${index + 1}: ${assignee} is not a member of the maintenance team.`,
        `${at}.assignTo`,
        { assignee },
      );
  }
  return changed;
}

/**
 * A task row's lasting key. A saved row gets a new id on every save, and a maintenance log names its task, so the row carries a key of its
 * own: a row that arrives with one keeps it, a row without one takes the key of the stored row of the same name that has none claimed,
 * else a new one. (ERPNext's rows keep their `name`; this is what makes the framework's rows do the same.)
 */
export function assignTaskKeys(rows: Row[], stored: readonly Row[]): void {
  const claimed = new Set(rows.flatMap((row) => text(row.taskKey) ?? []));
  const free = stored.filter((row) => !claimed.has(text(row.taskKey) ?? ''));
  for (const row of rows) {
    if (text(row.taskKey)) continue;
    const at = free.findIndex(
      (old) => text(old.maintenanceTask) === text(row.maintenanceTask),
    );
    if (at >= 0) {
      row.taskKey = text(free[at].taskKey);
      free.splice(at, 1);
    } else row.taskKey = randomUUID();
  }
}

/** The columns of a task row the framework knows as fields (a stored row also has its id, its document and its place). */
const TASK_FIELDS = [
  'taskKey',
  'maintenanceTask',
  'maintenanceType',
  'maintenanceStatus',
  'startDate',
  'periodicity',
  'endDate',
  'certificateRequired',
  'assignTo',
  'nextDueDate',
  'lastCompletionDate',
  'description',
] as const;

/** A stored task row as a client would send it. */
const plainTask = (row: Row): Row => {
  const result: Row = {};
  for (const name of TASK_FIELDS) {
    const value = row[name];
    result[name] =
      name === 'startDate' || name === 'endDate' || name === 'nextDueDate' || name === 'lastCompletionDate'
        ? dateText(value)
        : name === 'certificateRequired'
          ? flag(value)
          : (value ?? null);
  }
  return result;
};

/** The log of a task that is not finished: `update_maintenance_log`'s lookup (asset_maintenance.py:176). */
async function openLogOf(
  tx: DatabaseConnection,
  maintenanceId: string,
  taskKey: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom(ASSET_MAINTENANCE_LOG_COLLECTION)
    .selectAll()
    .where('assetMaintenance', '=', maintenanceId)
    .where('task', '=', taskKey)
    .where('maintenanceStatus', 'in', ['planned', 'overdue'])
    .orderBy('createdAt', 'desc')
    .executeTakeFirst<Row>();
}

/**
 * What a save of an asset maintenance does afterwards (`on_update`, asset_maintenance.py:80): gives each live task to its person, takes
 * back the tasks nobody holds any more, and brings the logs in step with the tasks. Run again by a log that moves a task, as ERPNext
 * saves the maintenance there.
 */
export async function afterMaintenanceSaved(
  deps: MaintenanceDeps,
  tx: DatabaseConnection,
  caller: DocumentCaller,
  maintenanceId: string,
): Promise<void> {
  const header = await tx.query
    .selectFrom(ASSET_MAINTENANCE_COLLECTION)
    .selectAll()
    .where('id', '=', maintenanceId)
    .executeTakeFirst<Row>();
  if (!header) return;
  const rows = await storedRows(tx, ASSET_MAINTENANCE_TASKS_COLLECTION, maintenanceId);
  const active = rows.filter((row) => text(row.maintenanceStatus) !== 'cancelled');
  const documents = deps.documents();
  await documents.join(tx, async () => {
    const todos = deps.todos();
    if (todos) {
      // assign_tasks: a person who has an open ToDo on the record is left alone (`assignInternal` does that).
      for (const row of active) {
        const assignee = text(row.assignTo);
        if (!assignee) continue;
        try {
          await todos.assignInternal(
            {
              type: ASSET_MAINTENANCE,
              recordId: maintenanceId,
              assignTo: [assignee],
              description: text(row.maintenanceTask) ?? '',
              ...(dateText(row.nextDueDate)
                ? { date: dateText(row.nextDueDate)! }
                : {}),
              assignedBy: caller.userId,
            },
            tx,
          );
        } catch (error) {
          if (error instanceof TodoError && error.reason === 'ASSIGNEE_CANNOT_VIEW')
            refuse(
              'ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_CANNOT_VIEW',
              `${assignee} may not view the maintenance, so the task cannot be given to them. Give them a role that views it.`,
              `lines.${ASSET_MAINTENANCE_TASKS}.${rows.indexOf(row)}.assignTo`,
              { assignee },
            );
          throw error;
        }
      }
      // close_unassigned_todos
      const holders = active.flatMap((row) => text(row.assignTo) ?? []);
      const open = await tx.query
        .selectFrom('todos')
        .select(['allocatedTo'])
        .where('referenceType', '=', ASSET_MAINTENANCE)
        .where('referenceName', '=', maintenanceId)
        .where('status', '=', 'open')
        .execute<{ allocatedTo: string }>();
      for (const user of new Set(open.map((row) => row.allocatedTo)))
        if (!holders.includes(user))
          await todos.removeInternal(
            ASSET_MAINTENANCE,
            maintenanceId,
            user,
            caller.userId,
            tx,
          );
    }
    // sync_maintenance_tasks
    const live = new Set<string>();
    for (const row of rows) {
      if (text(row.maintenanceStatus) === 'cancelled') continue;
      const key = text(row.taskKey) ?? '';
      live.add(key);
      await updateMaintenanceLog(deps, tx, caller, header, row);
    }
    const stale = await tx.query
      .selectFrom(ASSET_MAINTENANCE_LOG_COLLECTION)
      .select(['id', 'task'])
      .where('assetMaintenance', '=', maintenanceId)
      .where('status', '=', 'draft')
      .where('maintenanceStatus', 'in', ['planned', 'overdue'])
      .execute<{ id: string; task: string | null }>();
    for (const log of stale)
      if (!live.has(log.task ?? ''))
        await tx.query
          .updateTable(ASSET_MAINTENANCE_LOG_COLLECTION)
          .set({ maintenanceStatus: 'cancelled' })
          .where('id', '=', log.id)
          .execute();
  });
}

/** `update_maintenance_log` (asset_maintenance.py:168): the log of a task is made, or brought to what the task says now. */
async function updateMaintenanceLog(
  deps: MaintenanceDeps,
  tx: DatabaseConnection,
  caller: DocumentCaller,
  header: Row,
  task: Row,
): Promise<void> {
  const due = dateText(task.nextDueDate);
  const taskKey = text(task.taskKey) ?? '';
  const found = await openLogOf(tx, String(header.id), taskKey);
  const values: Record<string, unknown> = {
    hasCertificate: flag(task.certificateRequired),
    description: text(task.description),
    assignee: text(task.assignTo),
    periodicity: text(task.periodicity),
    maintenanceType: text(task.maintenanceType),
    dueDate: due,
  };
  const documents = deps.documents();
  if (!found) {
    if (!due) return;
    await documents.create(caller, ASSET_MAINTENANCE_LOG, {
      values: {
        ...values,
        assetMaintenance: String(header.id),
        asset: text(header.asset),
        itemCode: text(header.itemCode),
        itemName: text(header.itemName),
        task: taskKey,
        taskName: text(task.maintenanceTask),
      },
    });
    return;
  }
  // A log a person has already approved is not a draft, and a draft is saved as ERPNext saves it (its status follows the due date).
  if (String(found.status) !== 'draft') return;
  await documents.update(caller, ASSET_MAINTENANCE_LOG, String(found.id), values);
}

/** asset_maintenance.py `validate` (:50), `on_update` (:80), `on_trash` (:85) and `after_delete` (:92). */
export function assetMaintenanceRules(deps: MaintenanceDeps): DocumentRules {
  return {
    lines: async (context, change) => {
      const { tx } = context;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const assetId = text(header.asset) ?? '';
      if (change.before && text(change.before.asset) !== assetId)
        refuse(
          'ACCOUNTING_MAINTENANCE_ASSET_FIXED',
          'The asset of a maintenance cannot be changed: the record is named by it.',
          'asset',
        );
      // validate_asset: the card is approved. Fetches: the card's category, item and name, the team's manager.
      const asset = await readAssetFacts(tx, assetId);
      if (!asset || asset.status !== 'approved')
        refuse(
          'ACCOUNTING_MAINTENANCE_ASSET_NOT_APPROVED',
          `Asset ${asset?.number ?? assetId} must be submitted`,
          'asset',
        );
      change.values.name = asset!.number;
      change.values.assetCategory = asset!.assetCategory;
      change.values.itemCode = asset!.itemCode;
      change.values.itemName = asset!.itemName;
      const teamId = text(header.maintenanceTeam) ?? '';
      const team = await tx.query
        .selectFrom('maintenanceTeams')
        .select(['maintenanceManager'])
        .where('id', '=', teamId)
        .executeTakeFirst<Row>();
      change.values.maintenanceManager = text(team?.maintenanceManager);
      const stored = change.id
        ? await storedRows(tx, ASSET_MAINTENANCE_TASKS_COLLECTION, change.id)
        : [];
      const rows = change.lines?.[ASSET_MAINTENANCE_TASKS] ?? stored.map(plainTask);
      assignTaskKeys(rows, stored);
      const changed = validateTasks(rows, {
        members: await membersOf(tx, teamId),
        today: todayOf(deps),
      });
      if (!change.lines?.[ASSET_MAINTENANCE_TASKS] && changed)
        change.replaceLines(ASSET_MAINTENANCE_TASKS, rows);
    },
    afterCreate: async (context, created) => {
      await afterMaintenanceSaved(deps, context.tx, context.caller, created.id);
    },
    afterUpdate: async (context, change) => {
      await afterMaintenanceSaved(deps, context.tx, context.caller, change.id);
    },
    // on_trash: the draft logs go; after_delete: the card is looked at again (it may no longer be In Maintenance).
    beforeRemove: async (context, target) => {
      const { tx } = context;
      const drafts = await tx.query
        .selectFrom(ASSET_MAINTENANCE_LOG_COLLECTION)
        .select(['id'])
        .where('assetMaintenance', '=', target.id)
        .where('status', '=', 'draft')
        .execute<{ id: string }>();
      const documents = deps.documents();
      await documents.join(tx, async () => {
        for (const log of drafts)
          await documents.remove(context.caller, ASSET_MAINTENANCE_LOG, log.id);
      });
      const asset = text(target.before.asset);
      if (asset) await refreshAsset(tx, asset);
    },
  };
}
