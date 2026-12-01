import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import { refreshAsset } from './asset-schedule.js';
import { AccountingError } from './errors.js';
import { hasDueMaintenance } from './maintenance-asset.js';
import { calculateNextDueDate } from './maintenance-math.js';
import {
  afterMaintenanceSaved,
  storedRows,
  validateTasks,
  type MaintenanceDeps,
} from './maintenance-rules.js';
import {
  ASSET_MAINTENANCE_COLLECTION,
  ASSET_MAINTENANCE_LOG_COLLECTION,
  ASSET_MAINTENANCE_TASKS_COLLECTION,
  MAINTENANCE_TEAM_MEMBERS_COLLECTION,
} from './maintenance-types.js';
import { companyToday } from './company-today.js';
import { dateText, flag, text } from './records.js';

type Row = Record<string, unknown>;

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

const todayOf = (deps: Pick<MaintenanceDeps, 'today'>): string =>
  (deps.today ?? (() => companyToday()))();

/** The task row of a maintenance, by its lasting key. */
async function taskOf(
  tx: DatabaseConnection,
  maintenanceId: string,
  taskKey: string,
): Promise<Row | undefined> {
  return tx.query
    .selectFrom(ASSET_MAINTENANCE_TASKS_COLLECTION)
    .selectAll()
    .where('documentId', '=', maintenanceId)
    .where('taskKey', '=', taskKey)
    .executeTakeFirst<Row>();
}

/**
 * asset_maintenance_log.py `validate` (:55) and `validate_task` (:75), with the fetches of asset_maintenance_log.json: the card, the
 * item, and what the log copies from its task (`fetch_from task.…`). Only a draft is worked out; an approved log changes its actions
 * performed alone (`allow_on_submit`).
 */
export function assetMaintenanceLogRules(deps: MaintenanceDeps): DocumentRules {
  return {
    lines: async (context, change) => {
      if (change.before && change.before.status !== 'draft') return;
      const { tx } = context;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const taskKey = text(header.task);
      // validate_task
      if (!taskKey)
        refuse('ACCOUNTING_MAINTENANCE_LOG_TASK_REQUIRED', 'Please select a Task', 'task');
      const maintenanceId = text(header.assetMaintenance) ?? '';
      const maintenance = maintenanceId
        ? await tx.query
            .selectFrom(ASSET_MAINTENANCE_COLLECTION)
            .selectAll()
            .where('id', '=', maintenanceId)
            .executeTakeFirst<Row>()
        : undefined;
      const task = maintenance ? await taskOf(tx, maintenanceId, taskKey!) : undefined;
      if (!maintenance || !task)
        refuse(
          'ACCOUNTING_MAINTENANCE_LOG_TASK_MISMATCH',
          `Task ${text(header.taskName) ?? taskKey} does not belong to Asset Maintenance ${text(maintenance?.code) ?? maintenanceId}`,
          'task',
        );
      const values = change.values;
      values.asset = text(maintenance!.asset);
      values.itemCode = text(maintenance!.itemCode);
      values.itemName = text(maintenance!.itemName);
      values.taskName = text(task!.maintenanceTask);
      values.maintenanceType = text(task!.maintenanceType);
      values.periodicity = text(task!.periodicity);
      values.assignee = text(task!.assignTo);
      values.dueDate = dateText(task!.nextDueDate);
      values.description = text(task!.description);
      if (!change.before || text(change.before.task) !== taskKey)
        values.hasCertificate = flag(task!.certificateRequired);
      // The status follows the due date while it is planned or overdue.
      let status = text(header.maintenanceStatus) ?? 'planned';
      const due = dateText(values.dueDate);
      if (status === 'planned' || status === 'overdue') {
        status = due && due < todayOf(deps) ? 'overdue' : 'planned';
        values.maintenanceStatus = status;
      }
      const completion = dateText(header.completionDate);
      if (status === 'completed' && !completion)
        refuse(
          'ACCOUNTING_MAINTENANCE_LOG_COMPLETION_REQUIRED',
          'Please select Completion Date for Completed Asset Maintenance Log',
          'completionDate',
        );
      if (completion && completion > todayOf(deps))
        refuse(
          'ACCOUNTING_MAINTENANCE_LOG_COMPLETION_FUTURE',
          'Completion Date cannot be in the future',
          'completionDate',
        );
      if (status !== 'completed' && completion)
        refuse(
          'ACCOUNTING_MAINTENANCE_LOG_COMPLETION_STATUS',
          'Please select Maintenance Status as Completed or remove Completion Date',
          'completionDate',
        );
    },
  };
}

/** The members of the team of a maintenance, for `validate_assignee` when the maintenance is saved again by a log. */
const membersOfTeam = async (
  tx: DatabaseConnection,
  teamId: string,
): Promise<string[]> =>
  (await storedRows(tx, MAINTENANCE_TEAM_MEMBERS_COLLECTION, teamId)).flatMap(
    (row) => text(row.teamMember) ?? [],
  );

/**
 * What saving the maintenance does when a log has moved a task (`asset_maintenance_doc.save()`): `validate` on the stored rows, which
 * may mark a task overdue, then `on_update` (the ToDo of the people, the log of the next due date).
 */
async function saveMaintenance(
  deps: MaintenanceDeps,
  tx: DatabaseConnection,
  actorId: string,
  maintenanceId: string,
): Promise<void> {
  const header = await tx.query
    .selectFrom(ASSET_MAINTENANCE_COLLECTION)
    .select(['maintenanceTeam'])
    .where('id', '=', maintenanceId)
    .executeTakeFirst<Row>();
  const stored = await storedRows(tx, ASSET_MAINTENANCE_TASKS_COLLECTION, maintenanceId);
  const rows = stored.map((row) => ({ ...row }));
  for (const row of rows) {
    row.startDate = dateText(row.startDate);
    row.endDate = dateText(row.endDate);
    row.nextDueDate = dateText(row.nextDueDate);
    row.lastCompletionDate = dateText(row.lastCompletionDate);
  }
  validateTasks(rows, {
    members: await membersOfTeam(tx, text(header?.maintenanceTeam) ?? ''),
    today: todayOf(deps),
  });
  for (const [index, row] of rows.entries()) {
    const before = stored[index];
    if (
      (text(before.maintenanceStatus) ?? '') !== (text(row.maintenanceStatus) ?? '') ||
      dateText(before.nextDueDate) !== dateText(row.nextDueDate)
    )
      await tx.query
        .updateTable(ASSET_MAINTENANCE_TASKS_COLLECTION)
        .set({
          maintenanceStatus: row.maintenanceStatus,
          nextDueDate: row.nextDueDate,
        })
        .where('id', '=', String(before.id))
        .execute();
  }
  const caller = deps.callerFor(actorId);
  if (!caller)
    throw new Error('No person to carry the maintenance log on in the name of.');
  await afterMaintenanceSaved(deps, tx, caller, maintenanceId);
}

/**
 * What approving and cancelling a log do (`on_submit` :99, `on_cancel` :106): approving needs Completed or Cancelled, moves the task
 * (`update_maintenance_task`, :145) and looks at the card again (`update_asset_status`, :172); cancelling a Completed log puts the task back
 * (`revert_maintenance_task`, :112).
 */
export function assetMaintenanceLogOnStep(deps: MaintenanceDeps) {
  return async (
    tx: DatabaseConnection,
    step: { readonly id: string; readonly to: string; readonly actorId?: string },
  ): Promise<void> => {
    if (step.to !== 'approved' && step.to !== 'cancelled') return;
    const log = await tx.query
      .selectFrom(ASSET_MAINTENANCE_LOG_COLLECTION)
      .selectAll()
      .where('id', '=', step.id)
      .executeTakeFirst<Row>();
    if (!log) return;
    const status = text(log.maintenanceStatus);
    const maintenanceId = text(log.assetMaintenance) ?? '';
    const task = await taskOf(tx, maintenanceId, text(log.task) ?? '');
    const actor = step.actorId ?? '';
    if (step.to === 'approved') {
      if (status !== 'completed' && status !== 'cancelled')
        refuse(
          'ACCOUNTING_MAINTENANCE_LOG_SUBMIT_STATUS',
          'Maintenance Status has to be Cancelled or Completed to Submit',
          'maintenanceStatus',
        );
      if (task) {
        if (status === 'completed') {
          const completion = dateText(log.completionDate);
          if (dateText(task.lastCompletionDate) !== completion) {
            const next = calculateNextDueDate({
              periodicity: text(log.periodicity) ?? '',
              endDate: dateText(task.endDate),
              lastCompletionDate: completion,
              today: todayOf(deps),
            });
            await tx.query
              .updateTable(ASSET_MAINTENANCE_TASKS_COLLECTION)
              .set({
                lastCompletionDate: completion,
                nextDueDate: next,
                maintenanceStatus: 'planned',
              })
              .where('id', '=', String(task.id))
              .execute();
          }
        } else
          await tx.query
            .updateTable(ASSET_MAINTENANCE_TASKS_COLLECTION)
            .set({ maintenanceStatus: 'cancelled' })
            .where('id', '=', String(task.id))
            .execute();
      }
      await saveMaintenance(deps, tx, actor, maintenanceId);
      // update_asset_status: In Maintenance only while a log is still due.
      const assetId = text(log.asset);
      if (assetId) {
        const card = await tx.query
          .selectFrom('assets')
          .select(['assetStatus'])
          .where('id', '=', assetId)
          .executeTakeFirst<Row>();
        if (
          text(card?.assetStatus) === 'inMaintenance' &&
          !(await hasDueMaintenance(tx, assetId, todayOf(deps)))
        )
          await refreshAsset(tx, assetId);
      }
      return;
    }
    // on_cancel
    if (status !== 'completed' || !task) return;
    const completion = dateText(log.completionDate);
    // drives_task_schedule: the task's last completion is this log's, and no later approved log of the task completed the same day.
    if (dateText(task.lastCompletionDate) !== completion) return;
    const later = await tx.query
      .selectFrom(ASSET_MAINTENANCE_LOG_COLLECTION)
      .select(['id'])
      .where('task', '=', text(log.task) ?? '')
      .where('status', '=', 'approved')
      .where('maintenanceStatus', '=', 'completed')
      .where('completionDate', '=', completion)
      .where('createdAt', '>', log.createdAt as Date)
      .where('id', '!=', step.id)
      .executeTakeFirst<Row>();
    if (later) return;
    const previous = await tx.query
      .selectFrom(ASSET_MAINTENANCE_LOG_COLLECTION)
      .select(['completionDate'])
      .where('task', '=', text(log.task) ?? '')
      .where('status', '=', 'approved')
      .where('maintenanceStatus', '=', 'completed')
      .where('id', '!=', step.id)
      .orderBy('completionDate', 'desc')
      .executeTakeFirst<Row>();
    await tx.query
      .updateTable(ASSET_MAINTENANCE_TASKS_COLLECTION)
      .set({
        lastCompletionDate: dateText(previous?.completionDate),
        nextDueDate: dateText(log.dueDate),
      })
      .where('id', '=', String(task.id))
      .execute();
    await saveMaintenance(deps, tx, actor, maintenanceId);
  };
}

/**
 * The two daily jobs of ERPNext, in the order `hooks.py` lists them (:554, :568): the cards that keep a maintenance are looked at again
 * (`update_maintenance_status`), then the planned logs and tasks whose date has passed turn overdue (`update_asset_maintenance_log_status`).
 * Both are conditional UPDATEs, so two processes running the job at once leave the same rows.
 */
export async function runMaintenanceStatusJob(deps: {
  readonly database: () => DatabaseConnection;
  readonly today?: () => string;
}): Promise<{ readonly assets: number; readonly logs: number; readonly tasks: number }> {
  const connection = deps.database();
  const today = (deps.today ?? (() => companyToday()))();
  const cards = await connection.query
    .selectFrom('assets')
    .select(['id'])
    .where('status', '=', 'approved')
    .where('maintenanceRequired', '=', true)
    .where('disposalDate', 'is', null)
    .execute<{ id: string }>();
  for (const card of cards)
    await connection.transaction((tx) => refreshAsset(tx, card.id));
  const logs = await connection.query
    .updateTable(ASSET_MAINTENANCE_LOG_COLLECTION)
    .set({ maintenanceStatus: 'overdue' })
    .where('maintenanceStatus', '=', 'planned')
    .where('dueDate', '<', today)
    .execute();
  const tasks = await connection.query
    .updateTable(ASSET_MAINTENANCE_TASKS_COLLECTION)
    .set({ maintenanceStatus: 'overdue' })
    .where('maintenanceStatus', '=', 'planned')
    .where('nextDueDate', '<', today)
    .execute();
  return {
    assets: cards.length,
    logs: Number((logs as { numAffectedRows?: unknown } | undefined)?.numAffectedRows ?? 0),
    tasks: Number((tasks as { numAffectedRows?: unknown } | undefined)?.numAffectedRows ?? 0),
  };
}
