import {
  expect,
  test,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test';

/**
 * The record flows of the system settings (wave 6b), driven through the screens on staging: a unit (create, edit, delete), a
 * user (create, give a role, take it away, disable), a role (create, change one permission, read its history) and the
 * keyboard of an edit screen (Esc drops, Ctrl S saves). Every record is named `[e2e] wave6b …` and removed at the end through
 * the API like the UI would, so nothing is left behind. One sign-in serves the whole file (the sign-in route is rate limited):
 * `APP_URL`, `E2E_EMAIL`, `E2E_PASSWORD`.
 */
const applicationUrl = process.env.APP_URL ?? 'https://erpc.superbai.io/main';
const origin = new URL(applicationUrl).origin;
const STAMP = Date.now().toString(36);
const UNIT_CODE = `E2E.W6B.${STAMP}`.toUpperCase();
const UNIT_NAME = `[e2e] wave6b đơn vị ${STAMP}`;
const UNIT_EDITED = `${UNIT_NAME} sửa`;
const USER_NAME = `[e2e] wave6b người ${STAMP}`;
const USER_EMAIL = `e2e-wave6b-${STAMP}@example.test`;
const ROLE_NAME = `[e2e] wave6b vai trò ${STAMP}`;
const ROLE_KEY = `e2e-wave6b-${STAMP}`;

test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;
let api: APIRequestContext;
let userId: string | undefined;

async function post(path: string, data: unknown): Promise<unknown> {
  const reply = await api.post(`${applicationUrl}/api/${path}`, {
    data,
    headers: { origin },
  });
  return reply.ok() ? reply.json() : undefined;
}

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  page = await context.newPage();
  api = context.request;
  const reply = await api.post(`${applicationUrl}/api/auth/sign-in/username`, {
    data: {
      username: process.env.E2E_EMAIL,
      password: process.env.E2E_PASSWORD,
    },
    headers: { origin },
  });
  expect(reply.ok()).toBe(true);
});

test.afterAll(async () => {
  // Cleanup through the API, whatever the flows reached: the unit, the user, the role.
  await post('org/units/delete', { unitIds: [UNIT_CODE] }).catch(
    () => undefined,
  );
  if (userId) {
    await post('erp/users/delete', { userIds: [userId] }).catch(
      () => undefined,
    );
  } else {
    const found = (await api
      .get(
        `${applicationUrl}/api/erp/users?page=1&pageSize=5&search=${encodeURIComponent(USER_EMAIL)}`,
        { headers: { origin } },
      )
      .then((r) => (r.ok() ? r.json() : undefined))
      .catch(() => undefined)) as
      { data?: { items?: { id: string; email: string }[] } } | undefined;
    const match = found?.data?.items?.find((u) => u.email === USER_EMAIL);
    if (match) await post('erp/users/delete', { userIds: [match.id] });
  }
  await api
    .delete(
      `${applicationUrl}/api/erp/permissions/roles/${ROLE_KEY}?removeAssignments=true`,
      {
        headers: { origin },
      },
    )
    .catch(() => undefined);
  await context.close();
});

const dialog = () => page.locator('[role=dialog]').last();

test('a unit: create, edit, delete', async () => {
  await page.goto(`${applicationUrl}/settings/organization/units/new`);
  await dialog().getByLabel('Tên', { exact: true }).fill(UNIT_NAME);
  await dialog().getByLabel('Mã', { exact: true }).fill(UNIT_CODE);
  await page.keyboard.press('Control+Enter');
  await expect(dialog()).toHaveCount(0, { timeout: 30_000 });
  await page.goto(
    `${applicationUrl}/settings/organization?u=${encodeURIComponent(UNIT_CODE)}`,
  );
  // The head names the kind and the status chip (record-layout rules 1 and 36).
  await expect(page.locator('[data-slot=detail-kind]')).toHaveText('Đơn vị', {
    timeout: 30_000,
  });
  await expect(
    page.locator('[data-slot=detail-header]').getByText(UNIT_NAME),
  ).toBeVisible();
  await expect(
    page.locator('[data-slot=detail-header]').getByText('Hoạt động'),
  ).toBeVisible();

  await page.goto(
    `${applicationUrl}/settings/organization/units/edit/${encodeURIComponent(UNIT_CODE)}`,
  );
  await dialog().getByLabel('Tên', { exact: true }).fill(UNIT_EDITED);
  await page.keyboard.press('Control+Enter');
  await expect(dialog()).toHaveCount(0, { timeout: 30_000 });
  await page.goto(
    `${applicationUrl}/settings/organization?u=${encodeURIComponent(UNIT_CODE)}`,
  );
  await expect(
    page.locator('[data-slot=detail-header]').getByText(UNIT_EDITED),
  ).toBeVisible({ timeout: 30_000 });

  await page
    .getByRole('button', { name: `Thao tác với ${UNIT_EDITED}` })
    .click();
  await page.getByRole('menuitem', { name: 'Xoá' }).click();
  await page
    .locator('[role=dialog],[role=alertdialog]')
    .last()
    .getByRole('button', { name: /^Xoá/u })
    .click();
  await expect(
    page.locator('[data-slot=detail-header]').getByText(UNIT_EDITED),
  ).toHaveCount(0, { timeout: 30_000 });
});

test('a user: create, role in, role out, disable', async () => {
  await page.goto(`${applicationUrl}/settings/users/create`);
  await dialog().getByLabel('Tên', { exact: true }).fill(USER_NAME);
  await dialog().getByLabel('Email', { exact: true }).fill(USER_EMAIL);
  await dialog().getByLabel('Mật khẩu ban đầu').fill(`Wave6b-${STAMP}-Aa1!x`);
  await page.keyboard.press('Control+Enter');
  await expect(dialog()).toHaveCount(0, { timeout: 30_000 });
  // The new account opens its profile; its head has the kind above the name and the facts line with the email.
  await expect(page.locator('[data-slot=detail-kind]')).toHaveText(
    'Người dùng',
    { timeout: 30_000 },
  );
  userId = new URL(page.url()).pathname.split('/').filter(Boolean).at(-1);
  await expect(page.locator('[data-slot=detail-facts]')).toContainText(
    USER_EMAIL,
  );
  // The account tab: groups, no bordered card, and the keyboard of an edit screen.
  await expect(
    page.locator('[data-slot=property-group]').first(),
  ).toBeVisible();
  const name = page.getByLabel('Tên *', { exact: true });
  await name.fill(`${USER_NAME} x`);
  const bar = page.locator('[data-slot=save-bar]');
  await expect(bar).toContainText('Esc');
  await expect(bar).toContainText('Ctrl S');
  await page.keyboard.press('Escape');
  await expect(name).toHaveValue(USER_NAME);
  await name.fill(`${USER_NAME} y`);
  await page.keyboard.press('Control+s');
  await expect(bar).toHaveCount(0, { timeout: 30_000 });
  await expect(name).toHaveValue(`${USER_NAME} y`);

  // A role: give and take away.
  await page.getByRole('tab', { name: /^Quyền/u }).click();
  await page
    .getByRole('button', { name: /Thêm vai trò/u })
    .first()
    .click();
  await dialog().getByRole('checkbox').first().check();
  await dialog()
    .getByRole('button', { name: /^(Thêm|Gán|Lưu)/u })
    .last()
    .click();
  await expect(dialog()).toHaveCount(0, { timeout: 30_000 });
  const rows = page.locator('table tbody tr');
  await expect(rows.first()).toBeVisible({ timeout: 30_000 });
  const before = await rows.count();
  await rows
    .first()
    .getByRole('button', { name: /Bỏ|Gỡ|Xoá/u })
    .first()
    .click();
  await expect
    .poll(async () => rows.count(), { timeout: 30_000 })
    .toBeLessThan(before);

  // Disable the account from the head's menu.
  await page
    .getByRole('button', { name: /^Thao tác với/u })
    .first()
    .click();
  await page
    .getByRole('menuitem', { name: /Tắt|Vô hiệu/u })
    .first()
    .click();
  await dialog().getByRole('button', { name: /^Tắt/u }).last().click();
  await expect(
    page.locator('[data-slot=detail-header]').getByText('Đã tắt'),
  ).toBeVisible({ timeout: 30_000 });
});

test('a role: create, change one permission, read the history', async () => {
  await page.goto(`${applicationUrl}/settings/permissions/roles/new`);
  await dialog().getByLabel('Tên', { exact: true }).fill(ROLE_NAME);
  await dialog().getByLabel('Mã', { exact: true }).fill(ROLE_KEY);
  await page.keyboard.press('Control+Enter');
  await expect(dialog()).toHaveCount(0, { timeout: 30_000 });
  await page.goto(`${applicationUrl}/settings/permissions?role=${ROLE_KEY}`);
  await expect(page.locator('[data-slot=detail-kind]')).toHaveText('Vai trò', {
    timeout: 30_000,
  });
  await expect(page.locator('[data-slot=detail-facts]')).toContainText(
    'Người nhận',
  );
  // Edit: the bar has Bỏ thay đổi Esc and Lưu Ctrl S, one cell changes, Ctrl S saves.
  await page.getByRole('button', { name: 'Sửa quyền' }).click();
  const bar = page.locator('[data-slot=save-bar]');
  await expect(bar).toContainText('Esc');
  await expect(bar).toContainText('Ctrl S');
  const cell = page
    .locator('[role=gridcell] button, [data-slot=perm-cell]')
    .first();
  await cell.click();
  await expect(bar).toContainText(/đã đổi|1/u);
  await page.keyboard.press('Control+s');
  await expect(bar).toContainText('Chưa có thay đổi', { timeout: 30_000 });
  // The history is its own tab.
  await page.getByRole('tab', { name: 'Nhật ký' }).click();
  await expect(page.getByRole('tabpanel')).toContainText(/Quyền|quyền/u, {
    timeout: 30_000,
  });
});
