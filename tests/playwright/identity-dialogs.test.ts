/// <reference lib="dom" />
import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';

// The identity dialogs of the Users page (docs/design/dialogs.md, direction A; components.md "Form dialogs"), against
// the running application. It opens every dialog at 1440, 1024, 768 and 390 and measures the alignment rules the owner
// set on 2026-11-24 ("thụt thò"): inputs in one row share their top and bottom, the chip row, the body and the footer
// share one left edge with the head, no option name is taller than one line, no list text is cut, the dialog stays in
// the window, and the footer is two rows on a phone and one row from 640px. Then the footer: it says when nothing has
// changed and which field did (with Hoàn tác), counts the errors, Ctrl+Enter presses the primary button, and Esc with
// changes asks before throwing them away. Nothing is saved: every dialog is closed or discarded.
//
// The application speaks Vietnamese here; the strings below are the app's own. Run with
//   APP_URL=http://127.0.0.1:13100/main E2E_EMAIL=… E2E_PASSWORD=… [SHOTS_DIR=dir] [SCHEME=dark] \
//   pnpm exec playwright test tests/playwright/identity-dialogs.test.ts
// SHOTS_DIR, when set, receives a screenshot of every dialog and state at every width.
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const shots = process.env.SHOTS_DIR;
const scheme = process.env.SCHEME === 'dark' ? 'dark' : 'light';
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

async function signIn(page: Page) {
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username: email, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
}

/** The person with the longest name in the dev data: the worst case for a head that must not cut it. */
async function longestName(page: Page) {
  const response = await page.request.get(
    `${applicationUrl}/api/erp/users?pageSize=100`,
  );
  const users = (await response.json()).data as { id: string; name: string }[];
  return users.reduce((a, b) => (b.name.length > a.name.length ? b : a));
}

const dialogOf = (page: Page) => page.locator('[data-form="identity"]');

async function settle(page: Page) {
  await expect(dialogOf(page)).toBeVisible();
  // The opening animation (180ms, 220ms on a phone) and the data the dialog waits for.
  await page.waitForTimeout(700);
}

async function shoot(page: Page, name: string, width: number) {
  if (shots)
    await page.screenshot({
      path: path.join(shots, `${name}-${width}-${scheme}.png`),
    });
}

/** Everything the owner's alignment table says, measured in the page; returns the problems found. */
function measure() {
  const problems: string[] = [];
  const dialog = document.querySelector<HTMLElement>('[data-form="identity"]');
  if (!dialog) return ['no identity dialog is open'];
  const box = (element: Element) => element.getBoundingClientRect();
  const visible = (element: Element) => box(element).width > 0;

  // 1. Inputs in one row share their top and bottom.
  for (const fields of dialog.querySelectorAll(
    '[data-slot=form-section-fields]',
  )) {
    const style = getComputedStyle(fields);
    if (
      style.display !== 'grid' ||
      style.gridTemplateColumns.split(' ').length < 2
    )
      continue;
    const rows = new Map<number, Element[]>();
    for (const field of fields.querySelectorAll(
      ':scope > [data-slot=form-field]',
    )) {
      const control = field.children[1];
      if (!control || !visible(control)) continue;
      const key = Math.round(box(field).top);
      rows.set(key, [...(rows.get(key) ?? []), control]);
    }
    for (const row of rows.values()) {
      if (row.length < 2) continue;
      const tops = row.map((control) => box(control).top);
      const bottoms = row.map((control) => box(control).bottom);
      if (Math.max(...tops) - Math.min(...tops) > 1)
        problems.push(`inputs in one row differ in top: ${tops.join(', ')}`);
      if (Math.max(...bottoms) - Math.min(...bottoms) > 1)
        problems.push(
          `inputs in one row differ in bottom: ${bottoms.join(', ')}`,
        );
    }
  }

  // 2. Head, chips, body and footer share one left edge.
  const edges: [string, number][] = [];
  const head = dialog.querySelector('[data-slot=overlay-header] > div');
  if (head) edges.push(['head', box(head).left]);
  const meta = dialog.querySelector('[data-slot=overlay-meta]');
  if (meta) edges.push(['chips', box(meta).left]);
  const body = dialog.querySelector('[data-slot=overlay-body]');
  const first = body?.firstElementChild;
  if (first) edges.push(['body', box(first).left]);
  const status = dialog.querySelector('[data-slot=overlay-status]');
  if (status) edges.push(['footer', box(status).left]);
  const lefts = edges.map(([, left]) => left);
  if (lefts.length > 1 && Math.max(...lefts) - Math.min(...lefts) > 1)
    problems.push(
      `left edges differ: ${edges.map(([n, l]) => `${n} ${l}`).join(', ')}`,
    );

  // 3. No option name is taller than one line.
  for (const name of dialog.querySelectorAll(
    '[role=radiogroup] label > span:last-child > span:first-child',
  )) {
    const size = parseFloat(getComputedStyle(name).fontSize);
    if (box(name).height > size * 1.7)
      problems.push(`option name wraps: ${name.textContent}`);
  }

  // 4. No text of a list line is cut.
  for (const text of dialog.querySelectorAll(
    '[data-slot=move-subjects] li *, [data-slot=danger-consequences] li, [data-slot=overlay-header] h2, [data-slot=overlay-header] p',
  )) {
    const element = text as HTMLElement;
    // The dialog's description is read aloud and not drawn (`sr-only`, a 1px clip): not a cut line.
    if (
      element.clientWidth > 1 &&
      element.scrollWidth > element.clientWidth + 1 &&
      getComputedStyle(element).overflowX !== 'visible'
    )
      problems.push(`cut text: ${element.textContent?.slice(0, 40)}`);
    if (getComputedStyle(element).textOverflow === 'ellipsis')
      problems.push(`ellipsized text: ${element.textContent?.slice(0, 40)}`);
  }

  // 5. The dialog is in the window and the body does not scroll sideways.
  const panel = box(dialog);
  const vw = document.documentElement.clientWidth;
  if (panel.left < -0.5 || panel.right > vw + 0.5)
    problems.push(
      `dialog outside the window: ${panel.left}..${panel.right} of ${vw}`,
    );
  if (panel.bottom > window.innerHeight + 0.5 || panel.top < -0.5)
    problems.push(
      `dialog taller than the window: ${panel.top}..${panel.bottom}`,
    );
  if (body && body.scrollWidth > body.clientWidth + 1)
    problems.push('the body scrolls sideways');

  // 6. The footer: two rows on a phone (status, then the buttons), one row from 640px.
  const actions = dialog.querySelector('[data-slot=overlay-actions]');
  if (status && actions) {
    const s = box(status);
    const a = box(actions);
    if (vw < 640) {
      if (a.top < s.bottom - 1) problems.push('phone footer is not two rows');
      for (const button of actions.querySelectorAll('button'))
        if (box(button).height < 43.5)
          problems.push(`footer button under 44px: ${box(button).height}`);
    } else if (Math.abs(s.top + s.height / 2 - (a.top + a.height / 2)) > 24)
      problems.push('footer is not one row');
  }
  // The footer's primary and Cancel hug their text on a wide screen: not stretched across the row.
  if (actions && vw >= 640) {
    const primary = actions.lastElementChild as HTMLElement | null;
    if (primary && box(primary).width > 260)
      problems.push(`primary button is ${box(primary).width}px wide`);
  }
  return problems;
}

type Scenario = {
  name: string;
  open: (page: Page, ctx: { id: string }) => Promise<void>;
  /** The narrowest window where the dialog can be opened (default: every width). */
  minWidth?: number;
};

async function rowMenu(page: Page, item: string) {
  await page
    .getByRole('button', { name: /^Thao tác cho / })
    .first()
    .click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function select(page: Page, count: number) {
  // Cards carry no checkbox until "Chọn nhiều" is pressed.
  const many = page.getByRole('button', { name: 'Chọn nhiều', exact: true });
  if (await many.isVisible().catch(() => false)) await many.click();
  const boxes = page.getByRole('checkbox');
  for (let index = 1; index <= count; index += 1)
    await boxes.nth(index).click();
}

async function bulk(page: Page, action: string) {
  const bar = page.getByRole('toolbar', { name: /thao tác/i }).last();
  const direct = bar.getByRole('button', { name: action });
  if (await direct.count()) {
    await direct.first().click();
    return;
  }
  await bar.getByRole('button', { name: 'Thao tác khác' }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

const members = async (page: Page) => {
  await page.goto(`${applicationUrl}/settings/organization?u=KD.BL&t=members`);
  await expect(page.getByRole('checkbox').nth(3)).toBeVisible({
    timeout: 30000,
  });
};

const roleMenu = async (page: Page, item: RegExp) => {
  await page.goto(`${applicationUrl}/settings/permissions`);
  await page
    .getByRole('button', { name: 'Thao tác cho Kế toán trưởng' })
    .click();
  await page.getByRole('menuitem', { name: item }).click();
};

const editMatrix = async (page: Page) => {
  await page.goto(`${applicationUrl}/settings/permissions`);
  // No edit mode: the page is ready once the role's matrix is on screen (a section menu in Tổng quan, at any width).
  await expect(
    page
      .getByRole('button', { name: /^Thao tác cho (?!Kế toán trưởng)/ })
      .first(),
  ).toBeVisible({ timeout: 30000 });
};

const list = (page: Page) => page.goto(`${applicationUrl}/settings/users`);
const rows = async (page: Page) => {
  await list(page);
  // A table (from 1280px) shows its checkboxes at once; the cards below it show them only after "Chọn nhiều"
  // (`selectOnDemand`), so the rows are recognised by their own menu button.
  await expect(
    page.getByRole('button', { name: /^Thao tác cho / }).nth(3),
  ).toBeVisible({ timeout: 30000 });
};

const scenarios: Scenario[] = [
  {
    name: 'column-settings',
    open: async (page) => {
      await rows(page);
      const columns = page.getByRole('button', { name: 'Cấu hình cột' });
      // Under a table's width the list is cards, and cards have no columns to set.
      test.skip(
        !(await columns.isVisible({ timeout: 5000 }).catch(() => false)),
        'the list is cards at this width',
      );
      await columns.click();
    },
  },
  {
    name: 'add-person-create',
    open: async (page) => {
      await list(page);
      await page
        .getByRole('button', { name: 'Thêm người', exact: true })
        .click();
      // The same dialog, switched to the create form by its second card.
      await page.getByRole('radio', { name: /Tạo tài khoản ngay/ }).click();
    },
  },
  {
    name: 'edit',
    open: async (page, { id }) => {
      await page.goto(`${applicationUrl}/settings/users/${id}/edit`);
    },
  },
  {
    name: 'create',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/users/create`);
    },
  },
  {
    name: 'reset-password',
    open: async (page) => {
      await rows(page);
      await rowMenu(page, 'Đặt lại mật khẩu');
    },
  },
  {
    name: 'disable',
    open: async (page) => {
      await rows(page);
      await rowMenu(page, 'Tắt tài khoản');
    },
  },
  {
    name: 'invite',
    open: async (page) => {
      await list(page);
      // One "Thêm người" opens the one dialog; "Gửi lời mời qua email" is the first and already chosen.
      await page
        .getByRole('button', { name: 'Thêm người', exact: true })
        .click();
    },
  },
  {
    name: 'bulk-unit',
    open: async (page) => {
      await rows(page);
      await select(page, 3);
      await bulk(page, 'Gán vào đơn vị');
    },
  },
  {
    name: 'bulk-role',
    open: async (page) => {
      await rows(page);
      await select(page, 3);
      await bulk(page, 'Gán vai trò');
    },
  },
  {
    name: 'delete',
    open: async (page) => {
      await rows(page);
      await select(page, 2);
      await bulk(page, 'Xoá');
    },
  },
  // Tổ chức (step 3 of docs/design/dialogs.md). The unit is the dev data's Tổ bán lẻ, with five members.
  {
    name: 'org-unit-new',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/organization/units/new`);
    },
  },
  {
    name: 'org-unit-edit',
    open: async (page) => {
      await page.goto(
        `${applicationUrl}/settings/organization/units/edit/KD.BL`,
      );
    },
  },
  {
    name: 'org-transfer',
    open: async (page) => {
      await members(page);
      await select(page, 3);
      await bulk(page, 'Chuyển đơn vị');
    },
  },
  {
    name: 'org-titles',
    open: async (page) => {
      await members(page);
      await select(page, 3);
      await bulk(page, 'Đổi chức danh');
    },
  },
  {
    name: 'org-add-people',
    open: async (page) => {
      await members(page);
      await page
        .getByRole('button', { name: 'Thêm người', exact: true })
        .click();
    },
  },
  {
    name: 'org-intake',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/organization?u=KD.BL&t=work`);
      await page.getByRole('button', { name: 'Đổi cách nhận' }).click();
    },
  },
  {
    name: 'org-archive',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/organization?u=KD.BL`);
      await page
        .getByRole('button', { name: 'Thao tác với Tổ bán lẻ' })
        .first()
        .click();
      await page.getByRole('menuitem', { name: /^Lưu trữ/ }).click();
    },
  },
  {
    name: 'org-move-parent',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/organization?u=KD.BL`);
      await page
        .getByRole('button', { name: 'Thao tác với Tổ bán lẻ' })
        .first()
        .click();
      await page.getByRole('menuitem', { name: /^Chuyển tới/ }).click();
    },
  },
  {
    name: 'org-delete',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/organization?u=KD.BL`);
      await page
        .getByRole('button', { name: 'Thao tác với Tổ bán lẻ' })
        .first()
        .click();
      await page.getByRole('menuitem', { name: /^Xoá/ }).click();
    },
  },
  // Vai trò. The role is the dev data's first one, Kế toán trưởng, with two direct recipients.
  {
    name: 'role-new',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/permissions/roles/new`);
    },
  },
  {
    name: 'role-copy',
    open: async (page) => {
      await roleMenu(page, /Nhân bản/);
    },
  },
  {
    name: 'role-info',
    open: async (page) => {
      await roleMenu(page, /Sửa thông tin/);
    },
  },
  {
    name: 'role-delete',
    open: async (page) => {
      await roleMenu(page, /^Xoá/);
    },
  },
  {
    name: 'role-recipients',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/permissions?sub=assignees`);
      await page.getByRole('button', { name: 'Thêm người nhận' }).click();
    },
  },
  {
    name: 'role-units',
    open: async (page) => {
      await page.goto(`${applicationUrl}/settings/permissions?sub=assignees`);
      await page
        .getByRole('button', { name: /^Đổi đơn vị của / })
        .first()
        .click();
    },
  },
  {
    name: 'matrix-copy',
    // "Sửa nhanh" is `max-md:hidden` in the toolbar (role-permissions.tsx): a phone
    // shows Tổng quan only and edits through the DetailDrawer (permission-matrix.md, Look), so there is no button to press at 390.
    minWidth: 768,
    open: async (page) => {
      await editMatrix(page);
      await expect(
        page.getByRole('button', { name: 'Sửa nhanh' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Sửa nhanh' }).click();
      await page.getByRole('menuitem', { name: 'Sao chép từ' }).click();
    },
  },
  {
    name: 'matrix-bulk',
    // "Sửa nhanh" is `max-md:hidden` in the toolbar (role-permissions.tsx): a phone
    // shows Tổng quan only and edits through the DetailDrawer (permission-matrix.md, Look), so there is no button to press at 390.
    minWidth: 768,
    open: async (page) => {
      await editMatrix(page);
      await expect(
        page.getByRole('button', { name: 'Sửa nhanh' }),
      ).toBeVisible();
      await page.getByRole('button', { name: 'Sửa nhanh' }).click();
      await page
        .getByRole('menuitem', { name: 'Bật hoặc tắt cả một cột' })
        .click();
    },
  },
  {
    name: 'matrix-section',
    open: async (page) => {
      await editMatrix(page);
      await page
        .getByRole('button', { name: /^Thao tác cho (?!Kế toán trưởng)/ })
        .first()
        .click();
      await page.getByRole('menuitem', { name: /thao tác và phạm vi/ }).click();
    },
  },
];

for (const width of [1440, 1024, 768, 390]) {
  test.describe(`at ${width}px, ${scheme}`, () => {
    test.use({
      viewport: { width, height: width < 768 ? 844 : 900 },
      hasTouch: width <= 1024,
      isMobile: width < 640,
      colorScheme: scheme,
    });
    for (const scenario of scenarios) {
      if (scenario.minWidth && width < scenario.minWidth) continue;
      test(`${scenario.name}: aligned, inside the window, footer in its place`, async ({
        page,
      }) => {
        await signIn(page);
        const person = await longestName(page);
        await scenario.open(page, person);
        await settle(page);
        // The data a dialog waits for (the person, the checks) arrives after it opens.
        await page.waitForTimeout(800);
        expect(await page.evaluate(measure)).toEqual([]);
        await shoot(page, scenario.name, width);
      });
    }

    test('edit: dirty and error states', async ({ page }) => {
      await signIn(page);
      const person = await longestName(page);
      await page.goto(`${applicationUrl}/settings/users/${person.id}/edit`);
      await settle(page);
      const name = page.getByLabel('Tên', { exact: true });
      await name.fill(`${person.name} Jr`);
      await expect(page.locator('[data-state=changed]')).toContainText(
        'Đã sửa Tên',
      );
      expect(await page.evaluate(measure)).toEqual([]);
      await shoot(page, 'edit-dirty', width);
      await page.getByLabel('Email', { exact: true }).fill('khong-hop-le');
      await page.getByRole('button', { name: /^Lưu/ }).click();
      await expect(page.locator('[data-state=error]')).toContainText(
        '1 lỗi cần sửa',
      );
      expect(await page.evaluate(measure)).toEqual([]);
      await shoot(page, 'edit-error', width);
    });
  });
}

test.describe('the footer', () => {
  test.use({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });

  test('follows what is typed, undoes it, and Ctrl+Enter presses the primary button', async ({
    page,
  }) => {
    await signIn(page);
    const person = await longestName(page);
    await page.goto(`${applicationUrl}/settings/users/${person.id}/edit`);
    await settle(page);
    const status = page.locator('[data-slot=overlay-status]');
    const save = page.getByRole('button', { name: /^Lưu/ });
    await expect(status).toContainText('Chưa có thay đổi');
    await expect(save).toBeDisabled();

    const name = page.getByLabel('Tên', { exact: true });
    const before = await name.inputValue();
    await name.fill(`${before}x`);
    await expect(status).toContainText('Đã sửa Tên');
    await expect(save).toBeEnabled();
    // The edited field's border is tinted; an untouched one is not.
    await expect(name).toHaveAttribute('data-changed', 'true');
    await expect(page.getByLabel('Email', { exact: true })).not.toHaveAttribute(
      'data-changed',
      'true',
    );

    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(status).toContainText('Chưa có thay đổi');
    await expect(name).toHaveValue(before);
    await expect(save).toBeDisabled();

    // Ctrl+Enter from inside a field presses the primary button: on an empty create form it submits and reports errors.
    await page.goto(`${applicationUrl}/settings/users/create`);
    await settle(page);
    await page.getByLabel('Tên', { exact: true }).focus();
    await page.keyboard.press('Control+Enter');
    await expect(page.locator('[data-state=error]')).toContainText(
      'lỗi cần sửa',
    );
    // The first field with an error has the cursor.
    await expect(page.getByLabel('Tên', { exact: true })).toBeFocused();
  });

  test('Lưu works the moment something is typed, and is not faded', async ({
    page,
  }) => {
    await signIn(page);
    const person = await longestName(page);
    await page.goto(`${applicationUrl}/settings/users/${person.id}/edit`);
    await settle(page);
    // Nothing is saved: any write to the users API is caught and refused.
    const writes: string[] = [];
    await page.route('**/api/erp/users/**', async (route) => {
      if (route.request().method() === 'GET') return route.continue();
      writes.push(route.request().method());
      return route.abort();
    });
    await page.getByLabel('Tên', { exact: true }).fill(`${person.name} Jr`);
    // No wait between typing and pressing: the button must already be enabled and fully drawn.
    const look = await page.evaluate(() => {
      const button = [
        ...document.querySelectorAll('[data-slot=overlay-actions] button'),
      ].pop() as HTMLButtonElement;
      const style = getComputedStyle(button);
      return {
        disabled: button.disabled,
        opacity: style.opacity,
        background: style.backgroundColor,
      };
    });
    expect(look.disabled).toBe(false);
    expect(look.opacity).toBe('1');
    expect(look.background).not.toMatch(/ \/ |, 0\.\d+\)/u);
    await page.getByRole('button', { name: /^Lưu/ }).click();
    await expect.poll(() => writes.length).toBeGreaterThan(0);
  });

  test('a danger dialog offers the safe option first and chosen, with a solid red button', async ({
    page,
  }) => {
    await signIn(page);
    await rows(page);
    await select(page, 2);
    await bulk(page, 'Xoá');
    await settle(page);
    const dialog = dialogOf(page);
    // The deletion check answers after the dialog opens; the choice appears with it.
    await expect(dialog.getByRole('radiogroup')).toBeVisible({
      timeout: 15000,
    });
    await expect(dialog.getByRole('radio').first()).toBeChecked();
    await expect(dialog.getByRole('radiogroup')).toContainText(/Tắt/);
    const labels = await dialog
      .locator('[role=radiogroup] label')
      .allInnerTexts();
    expect(labels[0]).toMatch(/^Tắt/u);
    const primary = dialog.locator('[data-slot=overlay-actions] button').last();
    await expect(primary).toContainText(/^Tắt/u);
    // The destructive choice turns the button red and solid (no transparency in its colour).
    await dialog.locator('[role=radiogroup] label').nth(1).click();
    await expect(primary).toContainText(/^Xoá/u);
    const background = await primary.evaluate(
      (button) => getComputedStyle(button).backgroundColor,
    );
    expect(background).not.toMatch(/ \/ |, 0\.\d+\)/u);
    expect(background).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('asks before Esc throws changes away', async ({ page }) => {
    await signIn(page);
    const person = await longestName(page);
    await page.goto(`${applicationUrl}/settings/users/${person.id}/edit`);
    await settle(page);
    // Nothing changed: Esc closes at once.
    await page.getByLabel('Tên', { exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(dialogOf(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname.endsWith('/settings/users')).toBe(true);

    await page.goto(`${applicationUrl}/settings/users/${person.id}/edit`);
    await settle(page);
    const name = page.getByLabel('Tên', { exact: true });
    await name.fill(`${person.name} Jr`);
    await page.keyboard.press('Escape');
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('Bỏ các thay đổi?');
    await question.getByRole('button', { name: 'Tiếp tục sửa' }).click();
    await expect(question).toHaveCount(0);
    await expect(dialogOf(page)).toBeVisible();
    await expect(name).toHaveValue(`${person.name} Jr`);
    await page.keyboard.press('Escape');
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Bỏ thay đổi' })
      .click();
    await expect(dialogOf(page)).toHaveCount(0);
  });

  test('org dialogs: the footer follows what is typed, and Esc with changes asks first', async ({
    page,
  }) => {
    await signIn(page);
    // Sửa đơn vị: a route dialog.
    await page.goto(`${applicationUrl}/settings/organization/units/edit/KD.BL`);
    await settle(page);
    await page.waitForTimeout(500);
    const status = page.locator('[data-slot=overlay-status]');
    const save = page.getByRole('button', { name: /^Lưu/ });
    await expect(status).toContainText('Chưa có thay đổi');
    await expect(save).toBeDisabled();
    const title = page.getByLabel('Tên', { exact: true });
    await title.fill('Tổ bán lẻ x');
    await expect(status).toContainText('Đã sửa Tên');
    await expect(save).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toContainText(
      'Bỏ các thay đổi?',
    );
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Tiếp tục sửa' })
      .click();
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(status).toContainText('Chưa có thay đổi');
    await page.keyboard.press('Escape');
    await expect(dialogOf(page)).toHaveCount(0);

    // Đổi cách nhận việc: a dialog of the page; choosing another way is a change.
    await page.goto(`${applicationUrl}/settings/organization?u=KD.BL&t=work`);
    await page.getByRole('button', { name: 'Đổi cách nhận' }).click();
    await settle(page);
    await expect(status).toContainText('Áp cho việc đến sau');
    await page.getByText('Hàng chờ chung', { exact: true }).first().click();
    await expect(status).toContainText('Đã sửa');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alertdialog')).toContainText(
      'Bỏ các thay đổi?',
    );
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Bỏ thay đổi' })
      .click();
    await expect(dialogOf(page)).toHaveCount(0);
  });

  test('the backdrop darkens and does not blur; the dialog opens by fading, not under reduced motion', async ({
    page,
  }) => {
    await signIn(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`${applicationUrl}/settings/users/create`);
    await settle(page);
    const backdrop = await page.evaluate(() => {
      const overlay = document.querySelector('[data-slot=dialog-overlay]')!;
      const panel = document.querySelector('[data-form=identity]')!;
      return {
        filter: getComputedStyle(overlay).backdropFilter,
        background: getComputedStyle(overlay).backgroundColor,
        animation: getComputedStyle(panel).animationName,
        shadow: getComputedStyle(panel).boxShadow,
      };
    });
    expect(backdrop.filter).toBe('none');
    expect(backdrop.background).toBe(
      scheme === 'dark' ? 'rgba(0, 0, 0, 0.56)' : 'rgba(0, 0, 0, 0.24)',
    );
    expect(backdrop.animation).toBe('none');
    expect(backdrop.shadow).not.toBe('none');
  });
});
