// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';

import { calculateNextDueDate } from '../../server/accounting/maintenance-math.js';
import { runMaintenanceStatusJob } from '../../server/accounting/maintenance-log.js';
import {
  call,
  connectionOf,
  create,
  linesOf,
  PASSWORD,
  reasonOf,
  row,
  send,
  step,
  test,
  world,
  TODAY,
  YEAR,
  type Row,
  type World,
} from './accounting-b13-world.js';
import { withItemCode } from './item-code';

/**
 * Asset maintenance (ERPNext assets/doctype asset_maintenance_team, asset_maintenance, asset_maintenance_task,
 * asset_maintenance_log; asset.py `get_maintenance_status`, `update_maintenance_status`): the team, the maintenance with its tasks,
 * the draft log of each task, the log that moves the task when it is approved, the card's status and the daily job. One database,
 * the tests run in order.
 */
const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

test('calculate_next_due_date: one period after the start or the last completion, empty past the end date', () => {
  const next = (periodicity: string, start?: string, end?: string, last?: string) =>
    calculateNextDueDate({
      periodicity,
      startDate: start ?? null,
      endDate: end ?? null,
      lastCompletionDate: last ?? null,
      today: '2026-12-01',
    });
  expect(next('daily', '2026-01-31')).toBe('2026-02-01');
  expect(next('weekly', '2026-01-01')).toBe('2026-01-08');
  expect(next('monthly', '2026-01-31')).toBe('2026-02-28');
  expect(next('quarterly', '2026-01-15')).toBe('2026-04-15');
  expect(next('halfYearly', '2026-01-15')).toBe('2026-07-15');
  expect(next('yearly', '2024-02-29')).toBe('2025-02-28');
  expect(next('twoYearly', '2026-03-01')).toBe('2028-03-01');
  expect(next('threeYearly', '2026-03-01')).toBe('2029-03-01');
  // The last completion wins when it is later than the start.
  expect(next('monthly', '2026-01-01', undefined, '2026-03-10')).toBe('2026-04-10');
  expect(next('monthly', '2026-05-01', undefined, '2026-03-10')).toBe('2026-06-01');
  // Neither date: today.
  expect(next('weekly')).toBe('2026-12-08');
  // The end date: reached, or the next date would pass it.
  expect(next('monthly', '2026-01-01', '2026-01-01')).toBe(null);
  expect(next('monthly', '2026-01-01', '2026-01-31')).toBe(null);
  expect(next('monthly', '2026-01-01', '2026-02-01')).toBe('2026-02-01');
});

interface Fixture {
  category: string;
  item: string;
  hall: string;
  cost: string;
  managerId: string;
  helperId: string;
  strangerId: string;
}
let made: Promise<Fixture> | undefined;

function fixture(w: World, app: Parameters<typeof connectionOf>[0]): Promise<Fixture> {
  made ??= (async () => {
    const mark = randomUUID().slice(0, 6);
    const accumulated = await create(w.admin, 'account', {
      name: `Hao mòn ${mark}`,
      accountNumber: `122${mark.slice(0, 2)}`,
      parentAccount: w.acc['12'],
      accountType: 'accumulatedDepreciation',
    });
    const category = await create(
      w.admin,
      'assetCategory',
      { name: `Máy ${mark}` },
      {
        lines: {
          financeBooks: [
            {
              values: {
                depreciationMethod: 'straightLine',
                totalNumberOfDepreciations: 60,
                frequencyOfDepreciation: 1,
                salvageValuePercentage: 10,
              },
            },
          ],
          accounts: [
            {
              values: {
                fixedAssetAccount: w.acc['121'],
                accumulatedDepreciationAccount: accumulated,
                depreciationExpenseAccount: w.acc['42'],
              },
            },
          ],
        },
      },
    );
    const uom = await create(w.admin, 'uom', { name: `Chiếc ${mark}` });
    const group = await create(w.admin, 'itemGroup', { name: `TSCĐ ${mark}` });
    const item = await create(w.admin, 'item', {
      name: `Máy ${mark}`,
      uom,
      itemGroup: group,
      itemType: 'service',
      isFixedAsset: true,
      assetCategory: category,
    });
    const db = connectionOf(app);
    const root = await db.query
      .selectFrom('locations')
      .select(['id'])
      .where('parentLocation', 'is', null)
      .executeTakeFirstOrThrow<Row>();
    const hall = await create(w.admin, 'location', {
      name: `Xưởng ${mark}`,
      parentLocation: root.id,
    });
    const user = async (name: string): Promise<string> => {
      const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
      const reply = await w.admin.fetch(
        '/users',
        send({
          name,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      );
      expect(reply.status).toBe(201);
      return ((await reply.json()) as { data: { id: string } }).data.id;
    };
    const costRoot = await db.query
      .selectFrom('costCenters')
      .select(['id'])
      .where('isGroup', '=', true)
      .executeTakeFirstOrThrow<Row>();
    const cost = await create(w.admin, 'costCenter', {
      name: `[e2e] Trung tâm ${mark}`,
      parentCostCenter: costRoot.id,
      isGroup: false,
    });
    // Who may view the maintenance may be given a task on it: a worker has the view of every maintenance, a stranger has no role.
    const helperId = await user('tho');
    const managerId = await user('quanly');
    const authz = app.container.resolve(authorizationToken);
    await authz.permissionSets.create({
      key: `maintenance-reader-${mark}`,
      grants: [
        {
          resource: { type: 'composite', id: 'doc.assetMaintenance' },
          actions: [{ action: 'view', policy: { type: 'composite', scopes: { records: 'erp.all' } } }],
        },
      ] as never,
    });
    for (const id of [helperId, managerId])
      await authz.permissionSets.assign({
        permissionSet: `maintenance-reader-${mark}`,
        subject: { type: 'user', id },
      });
    return {
      category,
      item,
      hall,
      cost,
      managerId,
      helperId,
      strangerId: await user('la'),
    };
  })();
  return made;
}

/** An approved card. */
async function card(
  w: World,
  f: Fixture,
  values: Record<string, unknown> = {},
): Promise<string> {
  const id = await create(w.admin, 'asset', {
    assetName: 'Máy cắt CNC',
    itemCode: f.item,
    location: f.hall,
    costCenter: f.cost,
    purchaseDate: `${YEAR - 1}-03-01`,
    availableForUseDate: `${YEAR - 1}-03-10`,
    netPurchaseAmount: 100_000_000,
    calculateDepreciation: false,
    ...values,
  });
  expect((await step(w, 'asset', id, 'submit')).status).toBe(200);
  return id;
}

const task = (values: Record<string, unknown> = {}) => ({
  values: {
    maintenanceTask: 'Tra dầu',
    maintenanceType: 'preventiveMaintenance',
    startDate: addDays(TODAY, -40),
    periodicity: 'monthly',
    ...values,
  },
});

const refusal = async (
  w: World,
  type: string,
  body: Record<string, unknown>,
): Promise<string> => {
  const reply = await call(w.admin, `/documents/${type}/records`, send(withItemCode(type, body)));
  return reply.status === 201 ? 'saved' : String(reasonOf(reply));
};

test('the team: no member twice, the manager is a member, a member who holds a task cannot leave', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const f = await fixture(w, app);
  const mark = randomUUID().slice(0, 6);
  const member = (id: string) => ({ values: { teamMember: id, maintenanceRole: 'Quality Manager' } });
  expect(
    await refusal(w, 'maintenanceTeam', {
      values: { name: `Đội ${mark}` },
      lines: { members: [member(f.managerId), member(f.managerId)] },
    }),
  ).toBe('ACCOUNTING_MAINTENANCE_TEAM_DUPLICATE_MEMBER');
  expect(
    await refusal(w, 'maintenanceTeam', {
      values: { name: `Đội ${mark}`, maintenanceManager: f.helperId },
      lines: { members: [member(f.managerId)] },
    }),
  ).toBe('ACCOUNTING_MAINTENANCE_TEAM_MANAGER_NOT_MEMBER');
  const team = await create(
    w.admin,
    'maintenanceTeam',
    { name: `Đội ${mark}`, maintenanceManager: f.managerId },
    { lines: { members: [member(f.managerId), member(f.helperId)] } },
  );
  expect(await linesOf(app, 'maintenanceTeamMembers', team)).toHaveLength(2);
  // A member who holds a live task cannot be removed (the maintenance is made in the next test; here the check is for a free member).
  const alone = await call(
    w.admin,
    `/documents/maintenanceTeam/records/${team}`,
    send({ values: {}, lines: { members: [member(f.managerId)] } }, 'PATCH'),
  );
  expect(alone.status).toBe(200);
  // The manager who leaves the members is refused.
  const gone = await call(
    w.admin,
    `/documents/maintenanceTeam/records/${team}`,
    send({ values: {}, lines: { members: [member(f.helperId)] } }, 'PATCH'),
  );
  expect(reasonOf(gone)).toBe('ACCOUNTING_MAINTENANCE_TEAM_MANAGER_NOT_MEMBER');
});

/** A team of the worker and the manager. */
async function team(w: World, f: Fixture, extra: Record<string, unknown> = {}): Promise<string> {
  const member = (id: string, role: string) => ({ values: { teamMember: id, maintenanceRole: role } });
  return create(
    w.admin,
    'maintenanceTeam',
    { name: `Đội ${randomUUID().slice(0, 6)}`, maintenanceManager: f.managerId, ...extra },
    { lines: { members: [member(f.managerId, 'Quality Manager'), member(f.helperId, 'Manufacturing User')] } },
  );
}

const save = (w: World, type: string, body: Record<string, unknown>) =>
  call(w.admin, `/documents/${type}/records`, send(body));
const patch = (w: World, type: string, id: string, body: Record<string, unknown>) =>
  call(w.admin, `/documents/${type}/records/${id}`, send(body, 'PATCH'));
const logsOf = (app: Parameters<typeof connectionOf>[0], maintenance: string) =>
  connectionOf(app)
    .query.selectFrom('assetMaintenanceLogs')
    .selectAll()
    .where('assetMaintenance', '=', maintenance)
    .orderBy('createdAt')
    .execute<Row>();
const todosOf = (app: Parameters<typeof connectionOf>[0], maintenance: string) =>
  connectionOf(app)
    .query.selectFrom('todos')
    .selectAll()
    .where('referenceName', '=', maintenance)
    .execute<Row>();

test('a maintenance is named by its card, which must be approved; each task is given to a team member and has a draft log', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const f = await fixture(w, app);
  const teamId = await team(w, f);
  // A draft card cannot be kept.
  const draft = await create(w.admin, 'asset', {
    assetName: 'Chưa duyệt',
    itemCode: f.item,
    location: f.hall,
    costCenter: f.cost,
    purchaseDate: `${YEAR - 1}-03-01`,
    availableForUseDate: `${YEAR - 1}-03-10`,
    netPurchaseAmount: 1_000_000,
    calculateDepreciation: false,
  });
  const body = (asset: string, tasks: Record<string, unknown>[]) => ({
    values: { asset, maintenanceTeam: teamId },
    lines: { tasks },
  });
  expect(
    (await save(w, 'assetMaintenance', body(draft, [task({ assignTo: f.helperId })]))).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_ASSET_NOT_APPROVED');
  const id = await card(w, f);
  // validate_assignee: a task needs a member of the team.
  expect(
    (await save(w, 'assetMaintenance', body(id, [task()]))).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_TASK_ASSIGN_REQUIRED');
  expect(
    (await save(w, 'assetMaintenance', body(id, [task({ assignTo: f.strangerId })]))).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_NOT_MEMBER');
  // The dates: the start is before the end, the next due date is not before the start.
  expect(
    (
      await save(
        w,
        'assetMaintenance',
        body(id, [task({ assignTo: f.helperId, startDate: '2026-05-01', endDate: '2026-05-01' })]),
      )
    ).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_TASK_DATES');
  expect(
    (
      await save(
        w,
        'assetMaintenance',
        body(id, [task({ assignTo: f.helperId, startDate: '2026-05-01', nextDueDate: '2026-04-01' })]),
      )
    ).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_TASK_NEXT_BEFORE_START');

  // Two tasks: one overdue already (next due date = start + a month, which is before today), one in the future.
  const saved = await save(
    w,
    'assetMaintenance',
    body(id, [
      task({ assignTo: f.helperId }),
      task({
        maintenanceTask: 'Hiệu chuẩn',
        maintenanceType: 'calibration',
        assignTo: f.managerId,
        startDate: addDays(TODAY, 5),
        periodicity: 'weekly',
        certificateRequired: true,
      }),
    ]),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({ status: 201, error: undefined });
  const mid = saved.body.data!.id as string;
  const header = await row(app, 'assetMaintenances', mid);
  const cardRow = await row(app, 'assets', id);
  expect(header.code).toBe(cardRow.number);
  expect(header.name).toBe(cardRow.number);
  expect(header.assetCategory).toBe(f.category);
  expect(header.itemCode).toBe(cardRow.itemCode);
  expect(header.maintenanceManager).toBe(f.managerId);
  const tasks = await linesOf(app, 'assetMaintenanceTasks', mid);
  expect(tasks).toHaveLength(2);
  const [first, second] = tasks as [Row, Row];
  expect(String(first.nextDueDate).slice(0, 10)).toBe(
    calculateNextDueDate({ periodicity: 'monthly', startDate: addDays(TODAY, -40), today: TODAY }),
  );
  expect(first.maintenanceStatus).toBe('overdue');
  expect(String(second.nextDueDate).slice(0, 10)).toBe(addDays(TODAY, 12));
  expect(second.maintenanceStatus).toBe('planned');
  expect(first.taskKey).toBeTruthy();
  expect(second.taskKey).not.toBe(first.taskKey);
  // assign_tasks: each person has a ToDo on the maintenance, named by the task, dated by its next due date.
  const todos = await todosOf(app, mid);
  expect(todos.map((todo) => todo.allocatedTo).sort()).toEqual([f.helperId, f.managerId].sort());
  expect(todos.find((todo) => todo.allocatedTo === f.helperId)).toMatchObject({
    status: 'open',
    description: 'Tra dầu',
  });
  // update_maintenance_log: a draft log for each task, with what the task says.
  const logs = await logsOf(app, mid);
  expect(logs).toHaveLength(2);
  const overdue = logs.find((log) => log.task === first.taskKey)!;
  expect(overdue).toMatchObject({
    status: 'draft',
    maintenanceStatus: 'overdue',
    asset: id,
    assignee: f.helperId,
    maintenanceType: 'preventiveMaintenance',
    periodicity: 'monthly',
    taskName: 'Tra dầu',
  });
  expect(String(overdue.dueDate).slice(0, 10)).toBe(String(first.nextDueDate).slice(0, 10));
  expect(logs.find((log) => log.task === second.taskKey)).toMatchObject({
    maintenanceStatus: 'planned',
    hasCertificate: true,
  });
  // A second maintenance for the card is refused: the record is named by its card.
  expect(
    (await save(w, 'assetMaintenance', body(id, [task({ assignTo: f.helperId })]))).body.error?.reason,
  ).toBe('NAME_TAKEN');

  // Saving the maintenance again keeps the key of a row (the rows are written anew, the key is what a log names).
  const again = await patch(w, 'assetMaintenance', mid, {
    values: {},
    lines: {
      tasks: [
        { values: { ...task({ assignTo: f.helperId }).values, nextDueDate: String(first.nextDueDate).slice(0, 10) } },
        { values: { ...task({ maintenanceTask: 'Hiệu chuẩn', maintenanceType: 'calibration', assignTo: f.managerId, startDate: addDays(TODAY, 5), periodicity: 'weekly', certificateRequired: true }).values } },
      ],
    },
  });
  expect(again.status).toBe(200);
  const kept = await linesOf(app, 'assetMaintenanceTasks', mid);
  expect(kept.map((r) => r.taskKey)).toEqual([first.taskKey, second.taskKey]);
  expect(await logsOf(app, mid)).toHaveLength(2);
  // close_unassigned_todos: the second task goes to the worker, the manager's ToDo is cancelled.
  const moved = await patch(w, 'assetMaintenance', mid, {
    values: {},
    lines: {
      tasks: [
        { values: { ...task({ assignTo: f.helperId }).values } },
        { values: { ...task({ maintenanceTask: 'Hiệu chuẩn', maintenanceType: 'calibration', assignTo: f.helperId, startDate: addDays(TODAY, 5), periodicity: 'weekly', certificateRequired: true }).values } },
      ],
    },
  });
  expect(moved.status).toBe(200);
  const after = await todosOf(app, mid);
  expect(after.find((todo) => todo.allocatedTo === f.managerId)?.status).toBe('cancelled');
  expect(after.filter((todo) => todo.status === 'open').map((todo) => todo.allocatedTo)).toEqual([f.helperId]);
  // A member who holds a live task cannot leave the team.
  const leave = await patch(w, 'maintenanceTeam', teamId, {
    values: {},
    lines: { members: [{ values: { teamMember: f.managerId, maintenanceRole: 'Quality Manager' } }] },
  });
  expect(reasonOf(leave)).toBe('ACCOUNTING_MAINTENANCE_TEAM_MEMBER_HAS_TASKS');
});

test('the log of a task: its figures follow the task, a completion moves the task and makes the next log, cancelling puts it back', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const f = await fixture(w, app);
  const teamId = await team(w, f);
  const id = await card(w, f);
  const start = addDays(TODAY, -20);
  const saved = await save(w, 'assetMaintenance', {
    values: { asset: id, maintenanceTeam: teamId },
    lines: { tasks: [task({ assignTo: f.helperId, startDate: start, periodicity: 'weekly' })] },
  });
  expect(saved.status).toBe(201);
  const mid = saved.body.data!.id as string;
  const [taskRow] = (await linesOf(app, 'assetMaintenanceTasks', mid)) as [Row];
  const dueFirst = addDays(start, 7);
  expect(String(taskRow.nextDueDate).slice(0, 10)).toBe(dueFirst);
  const [log] = await logsOf(app, mid);
  expect(log!.maintenanceStatus).toBe('overdue');
  const logId = String(log!.id);
  // The card is In Maintenance only once it asks for maintenance, and a log is due.
  expect((await row(app, 'assets', id)).assetStatus).toBe('submitted');
  const flagged = await patch(w, 'asset', id, { values: { maintenanceRequired: true } });
  expect(flagged.status).toBe(200);
  // Approved logs are the ones that move a task: a planned log cannot be approved.
  expect((await step(w, 'assetMaintenanceLog', logId, 'submit')).body.error?.reason).toBe(
    'ACCOUNTING_MAINTENANCE_LOG_SUBMIT_STATUS',
  );
  // The log's own rules.
  expect(
    (await patch(w, 'assetMaintenanceLog', logId, { values: { maintenanceStatus: 'completed' } })).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_LOG_COMPLETION_REQUIRED');
  expect(
    (await patch(w, 'assetMaintenanceLog', logId, { values: { maintenanceStatus: 'completed', completionDate: addDays(TODAY, 1) } }))
      .body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_LOG_COMPLETION_FUTURE');
  expect(
    (await patch(w, 'assetMaintenanceLog', logId, { values: { maintenanceStatus: 'planned', completionDate: TODAY } })).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_LOG_COMPLETION_STATUS');
  expect(
    (await patch(w, 'assetMaintenanceLog', logId, { values: { task: 'khong-co' } })).body.error?.reason,
  ).toBe('ACCOUNTING_MAINTENANCE_LOG_TASK_MISMATCH');

  // Complete it: the task takes the completion date and the next due date one period on, and a new draft log is made.
  const done = await patch(w, 'assetMaintenanceLog', logId, {
    values: { maintenanceStatus: 'completed', completionDate: TODAY, actionsPerformed: 'Đã tra dầu' },
  });
  expect(done.status).toBe(200);
  const approved = await step(w, 'assetMaintenanceLog', logId, 'submit');
  expect({ status: approved.status, error: approved.body.error }).toEqual({ status: 200, error: undefined });
  const [moved] = (await linesOf(app, 'assetMaintenanceTasks', mid)) as [Row];
  expect(String(moved.lastCompletionDate).slice(0, 10)).toBe(TODAY);
  expect(String(moved.nextDueDate).slice(0, 10)).toBe(addDays(TODAY, 7));
  expect(moved.maintenanceStatus).toBe('planned');
  expect(moved.taskKey).toBe(taskRow.taskKey);
  const logs = await logsOf(app, mid);
  expect(logs).toHaveLength(2);
  const next = logs.find((entry) => entry.id !== logId)!;
  expect(next).toMatchObject({ status: 'draft', maintenanceStatus: 'planned', task: taskRow.taskKey });
  expect(String(next.dueDate).slice(0, 10)).toBe(addDays(TODAY, 7));
  // allow_on_submit: the actions performed may change on an approved log, nothing else.
  expect((await patch(w, 'assetMaintenanceLog', logId, { values: { actionsPerformed: 'Tra dầu và vệ sinh' } })).status).toBe(200);
  expect((await patch(w, 'assetMaintenanceLog', logId, { values: { completionDate: addDays(TODAY, -1) } })).status).not.toBe(200);
  // The card has no due log left: it is not In Maintenance.
  expect((await row(app, 'assets', id)).assetStatus).toBe('submitted');

  // Cancelling the completed log puts the task back: the last completion is gone and the next due date is the log's.
  const cancelled = await step(w, 'assetMaintenanceLog', logId, 'cancel');
  expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({ status: 200, error: undefined });
  const [back] = (await linesOf(app, 'assetMaintenanceTasks', mid)) as [Row];
  expect(back.lastCompletionDate ?? null).toBe(null);
  expect(String(back.nextDueDate).slice(0, 10)).toBe(dueFirst);
  // The draft log that had been made for the later date goes back to the earlier one (one log per task is open).
  const open = (await logsOf(app, mid)).filter((entry) => entry.status === 'draft');
  expect(open).toHaveLength(1);
  expect(String(open[0]!.dueDate).slice(0, 10)).toBe(dueFirst);
  expect(open[0]!.maintenanceStatus).toBe('overdue');
  // The card is In Maintenance again (the log is due), the card cannot be cancelled, and the job leaves it so.
  await runMaintenanceStatusJob({ database: () => connectionOf(app) });
  expect((await row(app, 'assets', id)).assetStatus).toBe('inMaintenance');
  const blocked = await step(w, 'asset', id, 'cancel');
  expect(reasonOf(blocked)).toBe('ACCOUNTING_ASSET_CANCEL_MAINTENANCE');
  // A task cancelled by a Cancelled log: the task is cancelled, its ToDo goes and no log is open; the card is free again.
  const [openLog] = open;
  expect((await patch(w, 'assetMaintenanceLog', String(openLog!.id), { values: { maintenanceStatus: 'cancelled' } })).status).toBe(200);
  expect((await step(w, 'assetMaintenanceLog', String(openLog!.id), 'submit')).status).toBe(200);
  const [stopped] = (await linesOf(app, 'assetMaintenanceTasks', mid)) as [Row];
  expect(stopped.maintenanceStatus).toBe('cancelled');
  expect((await todosOf(app, mid)).every((todo) => todo.status !== 'open')).toBe(true);
  expect((await logsOf(app, mid)).filter((entry) => entry.status === 'draft')).toHaveLength(0);
  expect((await row(app, 'assets', id)).assetStatus).toBe('submitted');
});

test('the daily job turns planned logs and tasks overdue and looks at the cards again; deleting the maintenance takes its draft logs', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const f = await fixture(w, app);
  const teamId = await team(w, f);
  const id = await card(w, f, { assetName: 'Máy dập' });
  const saved = await save(w, 'assetMaintenance', {
    values: { asset: id, maintenanceTeam: teamId },
    lines: { tasks: [task({ assignTo: f.helperId, startDate: addDays(TODAY, 2), periodicity: 'monthly' })] },
  });
  expect(saved.status).toBe(201);
  const mid = saved.body.data!.id as string;
  const db = connectionOf(app);
  // A planned log and task whose date has passed (the time went by since they were saved).
  await db.query
    .updateTable('assetMaintenanceLogs')
    .set({ dueDate: addDays(TODAY, -3) })
    .where('assetMaintenance', '=', mid)
    .execute();
  await db.query
    .updateTable('assetMaintenanceTasks')
    .set({ nextDueDate: addDays(TODAY, -3) })
    .where('documentId', '=', mid)
    .execute();
  // `maintenance_required` is `allow_on_submit` and saving the approved card does not set its status again: the job does (asset.py:1216).
  await patch(w, 'asset', id, { values: { maintenanceRequired: true } });
  expect((await row(app, 'assets', id)).assetStatus).toBe('submitted');
  await runMaintenanceStatusJob({ database: () => db });
  expect((await row(app, 'assets', id)).assetStatus).toBe('inMaintenance');
  expect((await logsOf(app, mid))[0]!.maintenanceStatus).toBe('overdue');
  expect(((await linesOf(app, 'assetMaintenanceTasks', mid)) as Row[])[0]!.maintenanceStatus).toBe('overdue');
  // Two runs leave the same rows (two processes may run it at once).
  await runMaintenanceStatusJob({ database: () => db });
  expect((await logsOf(app, mid))[0]!.maintenanceStatus).toBe('overdue');
  // on_trash and after_delete: the draft logs go with the maintenance, and the card is looked at again.
  const removed = await call(w.admin, `/documents/assetMaintenance/records/${mid}`, send({}, 'DELETE'));
  expect({ status: removed.status, error: removed.body.error }).toEqual({ status: 204, error: undefined });
  expect(await logsOf(app, mid)).toHaveLength(0);
  expect((await row(app, 'assets', id)).assetStatus).toBe('submitted');
});
