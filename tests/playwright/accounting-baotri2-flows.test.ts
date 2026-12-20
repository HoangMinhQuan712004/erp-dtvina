/// <reference lib="dom" />
import {
  expect as baseExpect,
  test,
  type Page,
} from '@playwright/test';

// Asset maintenance (docs/design/accounting-completion-plan.md, log 2026-12-01 baotri2; ERPNext assets/doctype/asset_maintenance*),
// against the running application. Every run uses one approved [e2e] card, one [e2e] team and one maintenance, and takes them away
// again (the card's "Cần bảo trì" is put back).
//   1  The card's "Cần bảo trì" switch changes on an approved card; its Thao tác menu then has "Bảo trì tài sản", which opens the form.
//   2  A team and a maintenance with two tasks are made; each task is given to a team member and shows in "Việc của tôi".
//   3  The maintenance's draft logs are listed; one is completed and approved in the screen, and the task's dates move.
//   4  The log's actions performed change after approval; a log cancelled puts the task's dates back.
// Run with APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=…] [KEEP=1] [E2E_WIDTH=1440] [E2E_SCHEME=light]
//   pnpm exec playwright test tests/playwright/accounting-baotri2-flows.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const username = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const keep = process.env.KEEP === '1';
test.skip(
  !applicationUrl || !username || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);
test.describe.configure({ mode: 'serial' });
const WIDTH = Number(process.env.E2E_WIDTH ?? 1440);
const SCHEME = process.env.E2E_SCHEME === 'dark' ? 'dark' : 'light';
const TOUCH = WIDTH < 800;
test.use({
  actionTimeout: 15_000,
  viewport: { width: WIDTH, height: WIDTH < 800 ? 900 : 1000 },
  colorScheme: SCHEME,
  hasTouch: TOUCH,
  isMobile: WIDTH < 500,
});
const expect = baseExpect.configure({ timeout: 15_000 });

const origin = () => new URL(applicationUrl!).origin;
const headers = () => ({
  origin: origin(),
  'content-type': 'application/json',
  'Idempotency-Key': `${Date.now()}.${crypto.randomUUID()}`,
});
type Row = Record<string, any>;

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin: origin() } },
  );
  expect(response.status()).toBe(200);
}
async function get(page: Page, path: string): Promise<Row> {
  const response = await page.request.get(`${applicationUrl}/api/${path}`);
  expect(response.status(), path).toBe(200);
  return ((await response.json()) as { data: Row }).data;
}
async function send(
  page: Page,
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  data?: unknown,
) {
  const response = await page.request[method](`${applicationUrl}/api/${path}`, {
    data,
    headers: headers(),
  });
  return {
    status: response.status(),
    body: (await response.json().catch(() => ({}))) as Row,
  };
}
async function post(page: Page, path: string, data: unknown): Promise<Row> {
  const done = await send(page, 'post', path, data);
  expect(done.status, `${path} ${JSON.stringify(done.body).slice(0, 500)}`).toBeLessThan(300);
  return done.body.data as Row;
}
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}-${WIDTH}-${SCHEME}.png` });
};
const tap = async (locator: ReturnType<Page['locator']>) => {
  if (TOUCH) await locator.tap();
  else await locator.click();
};

const filterOf = (...filters: Row[]) => encodeURIComponent(JSON.stringify(filters));
// A cancelled log cannot be deleted, and a maintenance that a log names cannot either: the run reuses the team and the maintenance an
// earlier run left (the tasks are replaced) instead of adding more.
const TEAM_NAME = '[e2e] Đội bảo trì';
const dayText = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
const TODAY = new Date().toISOString().slice(0, 10);

let cardId = '';
let cardNumber = '';
let flagBefore = false;
let teamId = '';
let maintenanceId = '';
let me = '';
let other = '';
const logIds: string[] = [];

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signIn(page);
  if (!keep) {
    const logs = maintenanceId
      ? (await get(page, `documents/assetMaintenanceLog/records?limit=100&filter=${filterOf({ field: 'assetMaintenance', op: 'eq', value: maintenanceId })}`)).items as Row[]
      : [];
    for (const log of logs) {
      if (log.status === 'approved')
        await send(page, 'post', `documents/assetMaintenanceLog/records/${log.id}/transitions/cancel`, { reason: '[e2e] cleanup' });
      else await send(page, 'delete', `documents/assetMaintenanceLog/records/${log.id}`);
    }
    // Deleted when no log names it; otherwise kept for the next run, with no task (the drafts are gone, the cancelled logs stay).
    if (maintenanceId) {
      const gone = await send(page, 'delete', `documents/assetMaintenance/records/${maintenanceId}`);
      if (gone.status >= 300) {
        await send(page, 'patch', `documents/assetMaintenance/records/${maintenanceId}`, { lines: { tasks: [] } });
      }
      if (gone.status < 300 && teamId) await send(page, 'delete', `documents/maintenanceTeam/records/${teamId}`);
    }
    if (cardId)
      await send(page, 'patch', `documents/asset/records/${cardId}`, { values: { maintenanceRequired: flagBefore } });
  }
  await page.close();
});

test('the card needs maintenance, a team and a maintenance with two tasks are made', async ({ page }) => {
  test.setTimeout(300_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await signIn(page);

  // the people: the signed-in account and another enabled one
  const session = await page.request.get(`${applicationUrl}/api/auth/get-session`);
  me = ((await session.json()) as { user: { id: string } }).user.id;
  expect(me, 'the test account is a user').toBeTruthy();
  const users = (await get(page, 'users?limit=100')) as unknown as Row[];
  other = users.find((user) => user.id !== me && !user.disabledAt && user.kind === 'person')?.id ?? me;

  // an approved [e2e] card
  const list = await get(
    page,
    `documents/asset/records?q=${encodeURIComponent('[e2e]')}&limit=50&filter=${filterOf(
      { field: 'status', op: 'eq', value: 'approved' },
      { field: 'assetStatus', op: 'in', value: ['submitted', 'partiallyDepreciated'] },
    )}`,
  );
  const card = (list.items as Row[])[0];
  expect(card, 'an approved [e2e] card').toBeTruthy();
  cardId = card!.id;
  cardNumber = card!.number;
  flagBefore = card!.maintenanceRequired === true;
  if (flagBefore) await send(page, 'patch', `documents/asset/records/${cardId}`, { values: { maintenanceRequired: false } });

  // 1: the switch on the approved card
  await page.goto(`${applicationUrl}/fixed-assets/assets/${cardId}`, { waitUntil: 'networkidle' });
  const menu = page.locator('[data-action="asset-actions"]');
  await expect(menu).toBeVisible();
  await tap(menu);
  await expect(page.locator('[data-action="asset-maintain"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const toggle = page.getByRole('switch', { name: /Cần bảo trì/u });
  await expect(toggle).toBeVisible();
  await shot(page, 'baotri-the-truoc');
  await tap(toggle);
  await expect.poll(async () => (await get(page, `documents/asset/records/${cardId}`)).maintenanceRequired).toBe(true);
  await shot(page, 'baotri-the-sau');

  // the menu then offers "Bảo trì tài sản", which opens the form for this card
  await page.reload({ waitUntil: 'networkidle' });
  await tap(page.locator('[data-action="asset-actions"]'));
  await tap(page.locator('[data-action="asset-maintain"]'));
  await page.waitForURL(/asset-maintenances\/new\?.*asset=/u);
  await expect(page.getByText('Bảo trì tài sản mới').first()).toBeVisible();
  await expect(page.getByRole('combobox', { name: /Tài sản/u }).first()).toContainText(cardNumber);
  await shot(page, 'baotri-form-moi');

  // 2: the team and the maintenance (the lines editor is the same screen the form uses; the rows are saved by the API here and read in the UI)
  const members = {
    members: [
      { values: { teamMember: me, maintenanceRole: 'accountant' } },
      ...(other !== me ? [{ values: { teamMember: other, maintenanceRole: 'accountant' } }] : []),
    ],
  };
  const oldTeam = ((await get(page, `documents/maintenanceTeam/records?limit=5&filter=${filterOf({ field: 'name', op: 'eq', value: TEAM_NAME })}`)).items as Row[])[0];
  if (oldTeam) {
    teamId = oldTeam.id;
    await send(page, 'patch', `documents/maintenanceTeam/records/${teamId}`, { values: { maintenanceManager: me }, lines: members });
  } else {
    teamId = (await post(page, 'documents/maintenanceTeam/records', { values: { name: TEAM_NAME, maintenanceManager: me }, lines: members })).id;
  }
  const long = `${new Date(Date.now() - 100 * 86_400_000).toISOString().slice(0, 10)}`;
  const tasks = [
    { values: { maintenanceTask: '[e2e] Tra dầu', maintenanceType: 'preventiveMaintenance', periodicity: 'monthly', startDate: long, assignTo: me } },
    { values: { maintenanceTask: '[e2e] Hiệu chuẩn', maintenanceType: 'calibration', periodicity: 'yearly', startDate: TODAY, assignTo: other } },
  ];
  const oldMaintenance = ((await get(page, `documents/assetMaintenance/records?limit=5&filter=${filterOf({ field: 'asset', op: 'eq', value: cardId })}`)).items as Row[])[0];
  const write = (rows: Row[]) =>
    oldMaintenance
      ? send(page, 'patch', `documents/assetMaintenance/records/${oldMaintenance.id}`, { values: { maintenanceTeam: teamId }, lines: { tasks: rows } })
      : send(page, 'post', 'documents/assetMaintenance/records', {
          values: { referenceDoctype: 'asset', asset: cardId, maintenanceTeam: teamId },
          lines: { tasks: rows },
        });
  let made = await write(tasks);
  if (made.status >= 300) {
    // The second person may not see the maintenance (no new permission is granted for it): the task goes to the first one, and the refusal is the screen's.
    expect(JSON.stringify(made.body)).toContain('ACCOUNTING_MAINTENANCE_TASK_ASSIGNEE_CANNOT_VIEW');
    tasks[1]!.values.assignTo = me;
    made = await write(tasks);
  }
  expect(made.status, JSON.stringify(made.body).slice(0, 400)).toBeLessThan(300);
  maintenanceId = made.body.data.id as string;
  const saved = await get(page, `documents/assetMaintenance/records/${maintenanceId}`);
  const rows = saved.lines.tasks as Row[];
  expect(rows.length).toBe(2);
  expect(rows.every((row) => row.taskKey)).toBe(true);
  // the first task started 100 days ago and is monthly: its next due date was worked out, so it is already overdue
  const oil = rows.find((row) => row.maintenanceTask === '[e2e] Tra dầu')!;
  expect(oil.nextDueDate).toBeTruthy();
  expect(oil.maintenanceStatus).toBe('overdue');

  // the logs are made as drafts
  const logs = (await get(page, `documents/assetMaintenanceLog/records?limit=50&filter=${filterOf({ field: 'assetMaintenance', op: 'eq', value: maintenanceId })}`)).items as Row[];
  expect(logs.length).toBe(2);
  logIds.push(...logs.map((log) => log.id as string));

  // the record page of the maintenance, with its tasks
  await page.goto(`${applicationUrl}/fixed-assets/asset-maintenances/${maintenanceId}`, { waitUntil: 'networkidle' });
  await expect(page.getByText('[e2e] Tra dầu').first()).toBeVisible();
  await expect(page.getByText('[e2e] Hiệu chuẩn').first()).toBeVisible();
  await shot(page, 'baotri-ban-ghi');
  // the tasks are edited in the same lines editor: the person of a task is a picker, and read it is a name, never the id
  await expect(page.getByText('Giao cho').first()).toBeVisible();
  await tap(page.getByRole('button', { name: 'Sửa', exact: false }).first());
  await expect(page.getByText('Công việc bảo trì').first()).toBeVisible();
  await shot(page, 'baotri-ban-ghi-sua');
  await page.keyboard.press('Escape');

  // the team's page
  await page.goto(`${applicationUrl}/fixed-assets/maintenance-teams/${teamId}`, { waitUntil: 'networkidle' });
  await expect(page.getByText(TEAM_NAME).first()).toBeVisible();
  await shot(page, 'baotri-doi');

  // "Việc của tôi": the task given to the signed-in account
  await page.goto(`${applicationUrl}/todos`, { waitUntil: 'networkidle' });
  await expect(page.getByText(/Bảo trì tài sản|Tra dầu|Hiệu chuẩn/u).first()).toBeVisible();
  await shot(page, 'baotri-viec-cua-toi');
  expect(pageErrors).toEqual([]);
});

test('a log is completed and approved in the screen; the task moves; the actions change after approval; cancelling puts it back', async ({ page }) => {
  test.setTimeout(300_000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  await signIn(page);
  const before = await get(page, `documents/assetMaintenance/records/${maintenanceId}`);
  const oilBefore = (before.lines.tasks as Row[]).find((row) => row.maintenanceTask === '[e2e] Tra dầu')!;
  const logs = (await get(page, `documents/assetMaintenanceLog/records?limit=50&filter=${filterOf({ field: 'assetMaintenance', op: 'eq', value: maintenanceId })}`)).items as Row[];
  const log = logs.find((item) => item.taskName === '[e2e] Tra dầu')!;

  // the list
  await page.goto(`${applicationUrl}/fixed-assets/maintenance-logs`, { waitUntil: 'networkidle' });
  await expect(page.getByText('[e2e] Tra dầu').first()).toBeVisible();
  await shot(page, 'baotri-nhat-ky-danh-sach');

  // approving a log that is not Completed or Cancelled is refused
  const refused = await send(page, 'post', `documents/assetMaintenanceLog/records/${log.id}/transitions/submit`);
  expect(refused.status).toBeGreaterThanOrEqual(400);

  // the log's page: the status Completed and today's date, saved, then approved
  await page.goto(`${applicationUrl}/fixed-assets/maintenance-logs/${log.id}`, { waitUntil: 'networkidle' });
  await shot(page, 'baotri-nhat-ky-nhap');
  const status = page.getByRole('combobox', { name: /Trạng thái bảo trì/u });
  await tap(status);
  await tap(page.getByRole('option', { name: 'Đã hoàn thành' }));
  await page.getByLabel(/Ngày hoàn thành/u).first().click();
  const box = page.getByPlaceholder('dd/mm/yyyy');
  await box.fill(dayText(TODAY));
  await box.press('Enter');
  await page.locator('[data-slot="doc-bar-primary"]').first().click();
  await expect.poll(async () => (await get(page, `documents/assetMaintenanceLog/records/${log.id}`)).maintenanceStatus).toBe('completed');
  await tap(page.getByRole('button', { name: 'Xác nhận' }).first());
  await expect.poll(async () => (await get(page, `documents/assetMaintenanceLog/records/${log.id}`)).status, { timeout: 30_000 }).toBe('approved');
  await shot(page, 'baotri-nhat-ky-duyet');

  // the task's dates moved (asset_maintenance_log.py update_maintenance_task)
  const after = await get(page, `documents/assetMaintenance/records/${maintenanceId}`);
  const oilAfter = (after.lines.tasks as Row[]).find((row) => row.maintenanceTask === '[e2e] Tra dầu')!;
  expect(oilAfter.lastCompletionDate).toBe(TODAY);
  expect(oilAfter.nextDueDate).not.toBe(oilBefore.nextDueDate);
  expect(oilAfter.nextDueDate! > TODAY).toBe(true);
  expect(oilAfter.maintenanceStatus).toBe('planned');
  expect(oilAfter.taskKey).toBe(oilBefore.taskKey);

  // the actions performed change on the approved log
  await page.reload({ waitUntil: 'networkidle' });
  const actions = page.getByLabel(/Việc đã làm/u).first();
  await actions.fill('[e2e] đã tra dầu');
  await tap(page.getByRole('button', { name: 'Cập nhật' }).first());
  await expect.poll(async () => (await get(page, `documents/assetMaintenanceLog/records/${log.id}`)).actionsPerformed).toBe('[e2e] đã tra dầu');
  await shot(page, 'baotri-nhat-ky-viec-da-lam');

  // cancelling the log puts the task's dates back (on_cancel `revert_maintenance_task`)
  const cancelled = await send(page, 'post', `documents/assetMaintenanceLog/records/${log.id}/transitions/cancel`, { reason: '[e2e]' });
  expect(cancelled.status, JSON.stringify(cancelled.body).slice(0, 300)).toBeLessThan(300);
  const back = await get(page, `documents/assetMaintenance/records/${maintenanceId}`);
  const oilBack = (back.lines.tasks as Row[]).find((row) => row.maintenanceTask === '[e2e] Tra dầu')!;
  expect(oilBack.lastCompletionDate ?? null).toBe(oilBefore.lastCompletionDate ?? null);
  expect(oilBack.nextDueDate).toBe(oilBefore.nextDueDate);
  expect(pageErrors).toEqual([]);
});
