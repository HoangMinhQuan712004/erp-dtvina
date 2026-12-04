/// <reference lib="dom" />
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from '@playwright/test';

// The whole-tree chart of Tổ chức (organization-ui.md, mục 5 "Sơ đồ toàn cây", mục 7) on the fixture page
// tests/fixtures/org-chart.html, which answers the unit list and the overview in the browser with the generated
// 436-unit tree (nothing reaches the server's data, nothing is written). 1440: pick, fold with the box held still,
// search, highlight and ↑ ↓, open everything; 768 with touch: drag and a two-finger pinch; 390: the list read level by
// level and the switch to the drawing. The last test measures opening everything, folding a branch and a search at
// CPU ×1 and ×4.
// Measure against a production build of the fixture (tests/fixtures/org-chart.vite.mts, .agents/rules/org-chart.md): React's development
// build is several times slower. Run with APP_URL=http://127.0.0.1:5191/main E2E_EMAIL=… E2E_PASSWORD=… [SCREENSHOTS=dir]
//   pnpm exec playwright test tests/playwright/org-chart.test.ts
const applicationUrl = process.env.APP_URL?.replace(/\/$/, '');
// FIXTURE_URL: where the fixture page is served when the application under APP_URL is a build (staging), which does
// not carry tests/fixtures: a Vite dev server started for them (.agents/rules/build-and-deploy.md).
const fixtureUrl = (process.env.FIXTURE_URL ?? process.env.APP_URL)?.replace(/\/$/, '');
const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;
const screenshots = process.env.SCREENSHOTS;
test.skip(
  !applicationUrl || !email || !password,
  'Set APP_URL, E2E_EMAIL and E2E_PASSWORD.',
);

const BRANCH_BLOCK = 'root.u7'; // Khối Chi nhánh: 40 provinces
const PROVINCE = 'root.u7.u8'; // Chi nhánh tỉnh số 1

async function open(
  browser: Browser,
  width: number,
  height: number,
  query = '',
): Promise<{ context: BrowserContext; page: Page }> {
  const touch = width < 1024;
  const context = await browser.newContext({
    viewport: { width, height },
    hasTouch: touch,
    isMobile: width < 768,
  });
  const page = await context.newPage();
  const response = await page.request.post(
    `${applicationUrl}/api/auth/sign-in/username`,
    {
      data: { username: email, password },
      headers: { origin: new URL(applicationUrl!).origin },
    },
  );
  expect(response.status()).toBe(200);
  await page.goto(
    `${fixtureUrl}/tests/fixtures/org-chart.html?data=big${query}`,
  );
  await page
    .locator('section[aria-label]')
    .first()
    .waitFor({ timeout: 60_000 });
  return { context, page };
}

const box = (page: Page, id: string) =>
  page.locator(`.react-flow__node [data-unit="${id}"]`);

async function shot(page: Page, name: string) {
  if (screenshots)
    await page.screenshot({ path: `${screenshots}/${name}.png` });
}

const fitsTheViewport = (page: Page) =>
  page
    .locator('html')
    .evaluate(
      (element) =>
        (element as unknown as { scrollWidth: number; clientWidth: number })
          .scrollWidth <=
        (element as unknown as { clientWidth: number }).clientWidth,
    );

test('1440: pick, fold in place, search, highlight and open everything', async ({
  browser,
}) => {
  // arch=1: the tree filter shows archived units, so all 436 are drawn.
  const { context, page } = await open(browser, 1440, 900, '&u=root.u7&arch=1');
  await expect(box(page, BRANCH_BLOCK)).toBeVisible();
  // Two levels open: the 40 provinces show, their teams do not.
  await expect(box(page, PROVINCE)).toBeVisible();
  await expect(page.locator(`[data-unit="${PROVINCE}.u9"]`)).toHaveCount(0);
  // The picked unit's card.
  const card = page.getByRole('complementary', { name: /^Thẻ đơn vị/u });
  await expect(card).toContainText('Khối Chi nhánh');
  await shot(page, 'chart-1440');

  // Opening a branch keeps its box where it was on the screen.
  const before = await box(page, PROVINCE).boundingBox();
  await box(page, PROVINCE).locator('button[aria-expanded]').click();
  await expect(page.locator(`[data-unit="${PROVINCE}.u9"]`)).toBeVisible();
  const after = await box(page, PROVINCE).boundingBox();
  expect(Math.abs(after!.x - before!.x)).toBeLessThan(1.5);
  expect(Math.abs(after!.y - before!.y)).toBeLessThan(1.5);

  // Picking a box selects it on the URL and shows its card.
  await box(page, PROVINCE).click();
  await expect(page).toHaveURL(/u=root\.u7\.u8/u);
  await expect(card).toContainText('Chi nhánh tỉnh số 1');
  await expect(card.getByRole('button', { name: 'Mở đơn vị' })).toBeVisible();
  await card.getByRole('button', { name: 'Thành viên' }).click();
  await expect(page.getByTestId('opened')).toHaveText(`${PROVINCE} members`);

  // A search goes to its first match and outlines it, leaving the selection; Enter selects it.
  const search = page
    .getByRole('searchbox')
    .or(page.getByPlaceholder(/Tìm đơn vị/u));
  await search.first().fill('tinh so 25');
  const status = page.getByRole('status').filter({ hasText: /khớp/u });
  await expect(status).toHaveText(/^1\/\d+ đơn vị khớp/u);
  const current = page.locator('[data-current]');
  await expect(current).toHaveCount(1);
  await expect(current).toBeInViewport();
  await expect(page).toHaveURL(/u=root\.u7\.u8(&|$)/u);
  await search.first().press('Enter');
  await expect(page).not.toHaveURL(/u=root\.u7\.u8(&|$)/u);
  await expect(card).toContainText('Chi nhánh tỉnh số 25');
  await search.first().fill('');

  // The highlight dims the others, ↓ moves to the next and keeps it in view.
  await page.getByRole('button', { name: /^Chưa có trưởng \d+$/u }).click();
  await expect(page).toHaveURL(/hl=noHead/u);
  const highlight = page
    .getByRole('status')
    .filter({ hasText: /chưa có trưởng/u });
  await expect(highlight).toHaveText(/^1\/\d+ đơn vị chưa có trưởng/u);
  await page.getByRole('button', { name: 'Kết quả sau' }).click();
  await expect(highlight).toHaveText(/^2\/\d+/u);
  await expect(page.locator('[data-current]')).toBeInViewport();
  await shot(page, 'chart-1440-highlight');
  // ↓ moved the view, not the selection.
  await expect(page.locator('[data-selected]')).not.toBeInViewport();
  const reached = await page
    .locator('[data-current]')
    .getAttribute('data-unit');
  await page.getByRole('button', { name: /^Chưa có trưởng \d+$/u }).click();

  // Open everything; only the boxes in view are in the page, so the count stays near a screenful.
  await page.getByRole('button', { name: 'Mở, thu gọn' }).click();
  await page.getByRole('menuitem', { name: 'Mở hết' }).click();
  // The view stays on the unit it last went to.
  await expect(page.locator(`[data-unit="${reached}"]`)).toBeInViewport();
  expect(await page.locator('.react-flow__node').count()).toBeLessThan(150);
  await page.getByRole('button', { name: 'Vừa khung' }).click();
  await page.waitForTimeout(400);
  // Far out, a box shows its name only.
  await expect(page.locator('[data-far]')).toHaveCount(1);
  await shot(page, 'chart-1440-all');
  expect(await fitsTheViewport(page)).toBe(true);

  // ▥ shows the tree beside the chart, and its search box takes over.
  await page.getByRole('button', { name: 'Hiện cây đơn vị bên trái' }).click();
  await expect(page.getByTestId('tree')).toBeVisible();
  await expect(page.getByPlaceholder('Tìm đơn vị trên sơ đồ')).toHaveCount(0);
  await context.close();
});

test('1024: the chart with the card', async ({ browser }) => {
  const { context, page } = await open(browser, 1024, 768, '&u=root.u7.u8');
  await expect(
    page.getByRole('complementary', { name: /^Thẻ đơn vị/u }),
  ).toBeVisible();
  await shot(page, 'chart-1024');
  expect(await fitsTheViewport(page)).toBe(true);
  await context.close();
});

test('768 touch: drag, pinch to zoom, 44px controls', async ({ browser }) => {
  const { context, page } = await open(browser, 768, 1024, '&u=root.u7');
  await expect(box(page, BRANCH_BLOCK)).toBeVisible();
  // No ▥ below 1024px.
  await expect(
    page.getByRole('button', { name: 'Hiện cây đơn vị bên trái' }),
  ).toHaveCount(0);
  const zoomLabel = page.getByRole('button', { name: /bấm để về 100%/u });
  await expect(zoomLabel).toHaveText('80%');

  const client = await context.newCDPSession(page);
  const pane = (await page.locator('.react-flow__pane').boundingBox())!;
  const cx = pane.x + pane.width / 2;
  const cy = pane.y + pane.height / 2;
  const touch = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    points: { x: number; y: number }[],
  ) =>
    client.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map((point, id) => ({ ...point, id })),
    });
  // One finger drags the chart.
  const start = (await box(page, BRANCH_BLOCK).boundingBox())!;
  await touch('touchStart', [{ x: cx, y: cy }]);
  for (let step = 1; step <= 8; step += 1)
    await touch('touchMove', [{ x: cx - step * 15, y: cy - step * 10 }]);
  await touch('touchEnd', []);
  const moved = (await box(page, BRANCH_BLOCK).boundingBox())!;
  expect(start.x - moved.x).toBeGreaterThan(60);
  // Two fingers spread apart: the zoom grows.
  await touch('touchStart', [
    { x: cx - 40, y: cy },
    { x: cx + 40, y: cy },
  ]);
  for (let step = 1; step <= 10; step += 1)
    await touch('touchMove', [
      { x: cx - 40 - step * 12, y: cy },
      { x: cx + 40 + step * 12, y: cy },
    ]);
  await touch('touchEnd', []);
  const zoom = Number((await zoomLabel.textContent())!.replace('%', ''));
  expect(zoom).toBeGreaterThan(100);

  // Under a finger the zoom buttons and the fold chip are 44px targets.
  const zoomIn = await page
    .getByRole('button', { name: 'Phóng to' })
    .boundingBox();
  expect(zoomIn!.height).toBeGreaterThanOrEqual(44);
  await shot(page, 'chart-768');
  expect(await fitsTheViewport(page)).toBe(true);
  await context.close();
});

test('390: the list read level by level, then the drawing', async ({
  browser,
}) => {
  const { context, page } = await open(browser, 390, 844);
  // The list: the unit stood on, then the units below it as cards.
  await expect(
    page.getByRole('heading', { name: /Đơn vị bên dưới/u }),
  ).toBeVisible();
  await expect(page.locator('.react-flow')).toHaveCount(0);
  await page.getByRole('button', { name: /^Khối Chi nhánh/u }).click();
  await expect(
    page.getByRole('heading', { name: 'Đơn vị bên dưới (40)' }),
  ).toBeVisible();
  const card = await page
    .getByRole('button', { name: /^Chi nhánh tỉnh số 1\b/u })
    .first()
    .boundingBox();
  expect(card!.height).toBeGreaterThanOrEqual(64);
  // A highlight outlines matching cards.
  await page.getByRole('button', { name: /^Chưa có trưởng \d+$/u }).click();
  await expect(page.locator('[data-marked]').first()).toBeVisible();
  await shot(page, 'chart-390-list');
  expect(await fitsTheViewport(page)).toBe(true);
  await page.getByRole('button', { name: /^Chưa có trưởng \d+$/u }).click();
  // The drawing, with 44px zoom buttons and no minimap.
  await page
    .getByRole('radio', { name: 'Hình' })
    .or(page.getByRole('button', { name: 'Hình' }))
    .first()
    .click();
  await expect(page.locator('.react-flow')).toHaveCount(1);
  await expect(page.locator('.react-flow__minimap')).toHaveCount(0);
  await shot(page, 'chart-390-picture');
  expect(await fitsTheViewport(page)).toBe(true);
  await context.close();
});

/** Time from an action to the second frame after the condition holds, in the page's own clock. */
async function measure(
  page: Page,
  act: string,
  until: string,
): Promise<number> {
  return page.evaluate(
    async ({ act, until }) => {
      const run = new Function(act) as () => void;
      const done = new Function(`return (${until});`) as () => boolean;
      const frame = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const started = performance.now();
      run();
      for (let tries = 0; tries < 600 && !done(); tries += 1) await frame();
      await frame();
      await frame();
      return Math.round(performance.now() - started);
    },
    { act, until },
  );
}

test('performance: open everything, fold a branch, search at CPU ×1 and ×4', async ({
  browser,
}) => {
  const results: Record<string, number>[] = [];
  for (const rate of [1, 4]) {
    const { context, page } = await open(
      browser,
      1440,
      900,
      '&u=root.u7&arch=1',
    );
    await expect(box(page, BRANCH_BLOCK)).toBeVisible();
    const client = await context.newCDPSession(page);
    await client.send('Emulation.setCPUThrottlingRate', { rate });
    await page.getByRole('button', { name: 'Mở, thu gọn' }).click();
    await page.getByRole('menuitem', { name: 'Mở hết' }).waitFor();
    const openAll = await measure(
      page,
      `[...document.querySelectorAll('[role=menuitem]')].find((item) => item.textContent.trim() === 'Mở hết').click();`,
      `document.querySelectorAll('.react-flow__node button[aria-expanded="false"]').length === 0`,
    );
    // Each step starts once the previous one has settled: a slide still running would be counted in the next step.
    await page.waitForTimeout(600);
    const fold = await measure(
      page,
      `document.querySelector('[data-unit="${BRANCH_BLOCK}"] button[aria-expanded]').click();`,
      `document.querySelector('[data-unit="${BRANCH_BLOCK}"] button[aria-expanded]').getAttribute('aria-expanded') === 'false'`,
    );
    await page.waitForTimeout(600);
    const unfold = await measure(
      page,
      `document.querySelector('[data-unit="${BRANCH_BLOCK}"] button[aria-expanded]').click();`,
      `document.querySelector('[data-unit="${BRANCH_BLOCK}"] button[aria-expanded]').getAttribute('aria-expanded') === 'true'`,
    );
    // The search box debounces 150ms; the figure includes it. It ends when the count of matches shows; the chart then
    // slides 250ms to the first match, which joins the DOM only once the view reaches it: `reach` is that whole wait.
    await page.waitForTimeout(600);
    const started = Date.now();
    const search = await measure(
      page,
      `const input = document.querySelector('input[type=search], input[placeholder="Tìm đơn vị trên sơ đồ"]');
       const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
       set.call(input, 'to giao nhan 33'); input.dispatchEvent(new Event('input', { bubbles: true }));`,
      `/^1\\/1 /u.test(document.querySelector('[role=status]')?.textContent ?? '')`,
    );
    await page.locator('[data-current]').waitFor();
    const reach = Date.now() - started;
    results.push({ rate, openAll, fold, unfold, search, reach });
    await client.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await context.close();
  }
  console.log(`org chart timings (ms): ${JSON.stringify(results)}`);
  for (const row of results.filter((item) => item.rate === 1)) {
    expect(row.openAll).toBeLessThan(1000);
    expect(row.fold).toBeLessThan(400);
    expect(row.unfold).toBeLessThan(600);
    expect(row.search).toBeLessThan(400);
    expect(row.reach).toBeLessThan(900);
  }
});
