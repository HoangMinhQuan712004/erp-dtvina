// Screenshots of the tabs Trạng thái and Nhật ký of a type's flow page at 4 widths
// (docs/design/luong-duyet-dag.md, 5.10; mocks 30 to 37 and 40 to 46 of storage/ui-workflow/vong-3/luong-duyet-ux/mock-v4).
// The dev data has no type with parameters, no second diagram version and no failing request, so those answers come from
// the fixtures below (their titles are existing catalog field keys, standing in for a type's own) (the shapes are the real ones of server/routes/process.ts and server/approval/log.ts); the page,
// the diagram, the people and the locale are the real dev server's.
// Usage: set -a; . /root/.config/erp2-e2e.env; set +a; node scripts/ui-audit/log-shots.mjs <outDir> [widths]
// With TIMING=1 it also prints the time from an interaction to the second painted frame after it.
/* global requestAnimationFrame, document, performance */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { createApi } from './api.mjs';

const BASE = process.env.APP_BASE ?? 'http://127.0.0.1:13100/main';
const TYPE = process.env.TYPE ?? 'purchaseInvoice';
const out = process.argv[2];
const widths = (process.argv[3] ?? '1440,1024,768,390').split(',').map(Number);
const heights = { 1440: 900, 1024: 768, 768: 1024, 390: 844 };
mkdirSync(out, { recursive: true });
const api = createApi(BASE);
await api.signIn();

const real = (await api.json(`/process/types/${TYPE}`)).data;
const flowNow = (await api.json(`/approvals/types/${TYPE}/flow`)).data;
const FLOW = flowNow.flowId;
const NOW = flowNow.version;
const graph = flowNow.graph;

// What the dev data lacks: a type with parameters and follow-ups, and one more version of the diagram (one step more).
const withParameters = {
  ...real,
  parameters: [
    {
      name: 'overrunB',
      type: 'percent',
      title: 'catalogs.fields.invoicePortion',
      description: null,
      default: 5,
      min: 0,
      max: 100,
      value: 5,
      binding: { state: 'review' },
    },
    {
      name: 'autoApprove',
      type: 'boolean',
      title: 'catalogs.fields.overdueBillingThreshold',
      description: null,
      default: false,
      value: false,
      binding: { state: 'draft' },
    },
  ],
  parameterVersion: {
    id: 'pv2',
    version: 2,
    savedById: null,
    savedAt: '2026-12-13T03:00:00.000Z',
  },
  followUps: [
    {
      name: 'notifyMaker',
      title: 'catalogs.fields.autoCreated',
      on: ['approved'],
      attempts: 3,
      retry: { attempts: 3 },
      version: 1,
    },
    {
      name: 'postLedger',
      title: 'catalogs.fields.account',
      on: ['approved'],
      attempts: 5,
      retry: { attempts: 5 },
      version: 1,
    },
  ],
};
const next = structuredClone(graph);
const steps = next.nodes.filter((node) => node.kind === 'step');
const last = steps.at(-1);
const added = {
  ...structuredClone(last),
  id: 'added-step',
  title: 'Kế toán trưởng',
  next: last.next,
};
last.next = added.id;
next.nodes.splice(next.nodes.indexOf(last) + 1, 0, added);
const previous = structuredClone(graph);
previous.nodes.find((node) => node.id === last.id).dueAfterHours = 24;

const iso = (days, hour = 3) =>
  new Date(Date.UTC(2026, 11, 14 - days, hour)).toISOString();
const savedBy = { id: 'u1', name: 'Nguyễn Văn An' };
const version = (n, g, usedTo, by = 'Nguyễn Văn An') => ({
  data: {
    flowId: FLOW,
    version: n,
    title: 'Luồng mặc định',
    graph: g,
    definition: { levels: [] },
    savedById: 'u1',
    savedByName: by,
    savedAt: iso(NOW + 1 - n),
    usedFrom: iso(NOW + 1 - n),
    usedTo,
    refs: flowNow.refs,
  },
});
const lines = [
  {
    id: 'f:v44',
    kind: 'flowVersion',
    at: iso(0, 8),
    actor: savedBy,
    flowId: FLOW,
    flowTitle: 'Luồng mặc định',
    archived: false,
    version: NOW + 1,
    schema: 2,
    current: true,
    auto: false,
    steps: steps.length + 1,
    first: false,
    changes: [
      {
        op: 'add',
        what: 'step',
        node: 'added-step',
        title: 'Kế toán trưởng',
        after: last.title,
      },
      {
        op: 'change',
        what: 'step',
        node: last.id,
        title: last.title,
        field: 'due',
      },
    ],
    more: 0,
  },
  {
    id: 'a:e1',
    kind: 'flowActive',
    at: iso(0, 6),
    actor: { id: 'u2', name: 'Trần Thị Bình' },
    eventId: 'e1',
    active: true,
  },
  {
    id: 'p:2',
    kind: 'parameters',
    at: iso(1, 9),
    actor: savedBy,
    eventId: 'e2',
    parameterVersion: 2,
    parameters: [{ name: 'overrunB', from: 5, to: 8 }],
  },
  {
    id: 'f:v43',
    kind: 'flowVersion',
    at: iso(1, 2),
    actor: null,
    flowId: FLOW,
    flowTitle: 'Luồng mặc định',
    archived: false,
    version: NOW,
    schema: 2,
    current: false,
    auto: true,
    steps: steps.length,
    first: false,
    previousSchema: 1,
    changes: [],
    more: 0,
  },
];
const real42 = (await api.json(`/process/types/${TYPE}/log?limit=30`)).data;
const old = real42.filter((line) => line.schema === 1).slice(0, 6);

const json = (route, body, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

const browser = await chromium.launch();
const timing = [];
for (const width of widths) {
  const ctx = await browser.newContext({
    viewport: { width, height: heights[width] ?? 900 },
    hasTouch: width < 1000,
    isMobile: width < 500,
  });
  await ctx.addCookies(
    api.cookies().map(({ name, value }) => ({
      name,
      value,
      domain: new URL(BASE).hostname,
      path: '/',
      secure: true,
      httpOnly: true,
    })),
  );
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error')
      console.log(`CONSOLE ERROR [${width}]`, m.text().slice(0, 300));
  });
  page.on('response', (r) => {
    if (r.status() === 404)
      console.log(`404 [${width}]`, r.url().replace(BASE, ''));
  });
  page.on('pageerror', (e) => console.log(`PAGE ERROR [${width}]`, e.message));

  const mode = { detail: 'real', log: 'fixture', put: 'ok', can: 'all' };
  await page.route(`**/api/process/types/${TYPE}`, async (route) => {
    if (mode.detail === 'hold') return;
    if (mode.detail === 'error')
      return json(route, { error: { reason: 'INTERNAL' } }, 500);
    const body = await (await route.fetch()).json();
    return json(route, {
      data: mode.detail === 'parameters' ? withParameters : body.data,
    });
  });
  await page.route(`**/api/process/types/${TYPE}/parameters`, async (route) => {
    if (route.request().method() !== 'PUT') return json(route, { data: [] });
    if (mode.put === 'conflict')
      return json(
        route,
        {
          error: {
            reason: 'CONFLICT',
            message: 'A newer version exists.',
            metadata: {
              version: 3,
              savedByName: 'Trần Thị Bình',
              savedAt: iso(0, 9),
              values: { overrunB: 9, autoApprove: false },
            },
          },
        },
        409,
      );
    return json(route, { data: { version: 3 } });
  });
  await page.route('**/api/authorization/permissions', async (route) => {
    // "view": a viewer who may read the process module and the audit trail but not change the parameters.
    if (mode.can !== 'view') return route.continue();
    return json(route, {
      data: {
        unrestricted: false,
        permissions: ['process', 'audit.events'].map((id) => ({
          resource: { type: 'settings', id },
          actions: ['read'],
        })),
      },
    });
  });
  await page.route(`**/api/process/types/${TYPE}/log**`, async (route) => {
    if (mode.log === 'hold') return;
    if (mode.log === 'error')
      return json(route, { error: { reason: 'INTERNAL' } }, 500);
    if (mode.log === 'empty')
      return json(route, { data: [], meta: { nextCursor: null } });
    const kinds = new URL(route.request().url()).searchParams.get('kinds');
    const all = mode.log === 'old' ? old : [...lines, ...old];
    const kindOf = {
      flowVersion: 'flow',
      flowActive: 'active',
      parameters: 'parameters',
    };
    return json(route, {
      data: kinds
        ? all.filter((line) => kinds.split(',').includes(kindOf[line.kind]))
        : all,
      meta: { nextCursor: null },
    });
  });
  await page.route(`**/api/approvals/flows/${FLOW}/versions/*`, (route) => {
    const n = Number(route.request().url().split('/').pop());
    if (n === NOW + 1) return json(route, version(n, next, null));
    if (n === NOW) return json(route, version(n, previous, iso(0, 8)));
    return route.continue();
  });
  const shot = (name) =>
    page.screenshot({ path: `${out}/${name}-${width}.png` });
  // A page counts as open only when its real content is there (the splash with the purple mark is not): wait for the
  // selector that only the finished screen has, then for the skeletons to go.
  const go = async (path, ready, { skeletons = true } = {}) => {
    await page
      .goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' })
      .catch(() => {});
    await page
      .waitForSelector(ready, { timeout: 25_000 })
      .catch(async (error) => {
        await page.screenshot({ path: `${out}/failed-${width}.png` });
        throw error;
      });
    if (skeletons)
      await page
        .waitForFunction(
          () =>
            !document.querySelector(
              '[data-flow-states] [data-slot=skeleton], [data-flow-log] [data-slot=skeleton], [data-version-pane] [data-slot=skeleton]',
            ),
          null,
          { timeout: 10_000 },
        )
        .catch(() => {});
    await page.waitForTimeout(900);
  };
  const base = `/settings/process/definitions/${TYPE}`;
  const STATES = '[data-state-block]';
  const LOG = '[data-log-line]';

  // Trạng thái
  mode.detail = 'parameters';
  await go(`${base}?tab=states`, STATES);
  await shot('30-trang-thai');
  const input = page.getByLabel('Tỷ lệ trên giá trị hoá đơn (%)');
  await input.fill('8');
  await page.waitForSelector('[data-slot=save-bar]');
  await page.waitForTimeout(300);
  await shot('31-trang-thai-dang-sua');
  await page
    .locator('[data-state-block=approved]')
    .scrollIntoViewIfNeeded()
    .catch(() => {});
  await page.waitForTimeout(300);
  await shot('32-trang-thai-viec-lam-tiep');
  mode.put = 'conflict';
  await page.getByRole('button', { name: 'Lưu tham số' }).click();
  await page.waitForSelector('text=vừa lưu tham số', { timeout: 8000 });
  await page.waitForTimeout(500);
  await shot('37-trang-thai-xung-dot');
  mode.put = 'ok';
  mode.detail = 'real';
  await go(`${base}?tab=states`, STATES);
  await shot('33-trang-thai-trong');
  mode.detail = 'parameters';
  mode.can = 'view';
  await go(`${base}?tab=states`, STATES);
  await shot('34-trang-thai-chi-xem');
  mode.can = 'all';
  mode.detail = 'hold';
  await go(`${base}?tab=states`, '[data-flow-page] [data-slot=skeleton]', {
    skeletons: false,
  });
  await shot('35-trang-thai-dang-tai');
  mode.detail = 'error';
  await go(`${base}?tab=states`, '[role=alert]');
  await shot('36-trang-thai-loi');
  mode.detail = 'parameters';

  // Nhật ký
  await go(`${base}?tab=log`, LOG);
  await shot('40-nhat-ky');
  await go(
    `${base}?tab=log&version=${NOW + 1}`,
    '[data-version-pane] [data-node-id]',
  );
  await shot('40b-nhat-ky-mot-ban');
  const oldest = old.at(-1);
  await go(
    `${base}?tab=log&version=${oldest?.version ?? 1}`,
    '[data-version-pane]',
  );
  await shot('41-nhat-ky-ban-cu');
  await go(
    `${base}?tab=log&version=${NOW + 1}&compare=${NOW}`,
    width < 768
      ? '[data-version-pane] [data-node-id]'
      : '[data-version-pane] [data-mark]',
  );
  await shot('42-nhat-ky-so-sanh');
  mode.log = 'fixture';
  await go(`${base}?tab=log&logKind=parameters`, LOG);
  await shot('43-nhat-ky-tham-so');
  mode.log = 'empty';
  await go(`${base}?tab=log`, 'button:has-text("Dựng luồng duyệt")');
  await shot('44-nhat-ky-trong');
  mode.log = 'hold';
  await go(
    `${base}?tab=log`,
    '[data-flow-log] [data-slot=skeleton], [aria-label="Đang tải"]',
    {
      skeletons: false,
    },
  );
  await shot('45-nhat-ky-dang-tai');
  mode.log = 'error';
  await go(
    `${base}?tab=log`,
    '[data-flow-log] [role=alert], [data-flow-log] [data-slot=alert]',
  );
  await shot('46-nhat-ky-loi');
  mode.log = 'fixture';

  if (process.env.TIMING) {
    // Per interaction, the time from the click to the second painted frame after it, measured inside the page so it is
    // the app's own work: tab switch, pick a version, compare, edit a parameter.
    const clickTime = (locator) =>
      locator.evaluate(async (element) => {
        const start = performance.now();
        element.click();
        await new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
        return performance.now() - start;
      });
    const median = (list) =>
      Math.round(
        [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0,
      );
    const samples = {
      tab: [],
      pickVersion: [],
      compare: [],
      editParameter: [],
    };
    await go(`${base}?tab=log`, LOG);
    for (let i = 0; i < 12; i += 1) {
      samples.tab.push(
        await clickTime(page.getByRole('tab', { name: 'Trạng thái' })),
      );
      await page.waitForSelector(STATES);
      samples.tab.push(
        await clickTime(page.getByRole('tab', { name: 'Nhật ký' })),
      );
      await page.waitForSelector(LOG);
    }
    for (let i = 0; i < 12; i += 1) {
      const lines = page.locator('button[data-log-line]');
      samples.pickVersion.push(await clickTime(lines.nth(i % 2)));
      await page
        .waitForSelector('[data-version-pane] [data-node-id]', {
          timeout: 8000,
        })
        .catch(() => {});
      await page.waitForTimeout(300);
    }
    await go(
      `${base}?tab=log&version=${NOW + 1}`,
      '[data-version-pane] [data-node-id]',
    );
    for (let i = 0; i < 12; i += 1) {
      samples.compare.push(
        await clickTime(page.getByRole('button', { name: /^So với Bản/u })),
      );
      await page.waitForSelector('[data-log-summary]', { timeout: 8000 });
      samples.compare.push(
        await clickTime(page.getByRole('button', { name: 'Xem bản này' })),
      );
      await page.waitForTimeout(250);
    }
    await go(`${base}?tab=states`, STATES);
    const field = page.getByLabel('Tỷ lệ trên giá trị hoá đơn (%)');
    for (let i = 0; i < 12; i += 1) {
      const start = Date.now();
      await field.fill(String(10 + i));
      samples.editParameter.push(Date.now() - start);
    }
    timing.push({
      width,
      ...Object.fromEntries(
        Object.entries(samples).map(([name, list]) => [name, median(list)]),
      ),
    });
  }
  if (timing.length) console.log('TIMING', JSON.stringify(timing.at(-1)));
  await ctx.close();
}
await browser.close();
if (timing.length) console.log('TIMING (median ms)', JSON.stringify(timing));
