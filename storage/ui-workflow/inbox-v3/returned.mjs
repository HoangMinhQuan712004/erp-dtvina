// The returned-document pane on a stand-in: the dev database has no real returned round, so the notice, the round's
// progress and nothing else are answered by this script; the customer record it points at is the real KH00002.
//   WIDTH=1440 HEIGHT=900 node returned.mjs
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const env = Object.fromEntries(
  fs.readFileSync('/root/.config/erp2-e2e.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
);
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const WIDTH = Number(process.env.WIDTH ?? 1440);
const HEIGHT = Number(process.env.HEIGHT ?? 900);
const OUT = new URL('./', import.meta.url).pathname;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: HEIGHT } });
  const page = await ctx.newPage();
  await page.goto(`${base}/login`);
  await page.locator('input[name=identifier]').fill(env.E2E_EMAIL);
  await page.locator('input[name=password]').fill(env.E2E_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  const real = await page.evaluate(async () => (await (await fetch('/main/api/notificationInApp/messages?pageSize=50', { credentials: 'include' })).json()).data);
  const mention = real.find((m) => /\/records\/customer\/[^/]+\?comment=/.test(m.target?.path ?? ''));
  const customerId = /\/records\/customer\/([^/?]+)/.exec(mention.target.path)[1];
  const me = await page.evaluate(async () => (await (await fetch('/main/api/auth/get-session', { credentials: 'include' })).json())?.user?.id);
  const returned = {
    id: 'fake-returned', deliveryId: 'fd', notificationId: 'fn', title: 'Bị trả lại: Khách hàng KH00002',
    body: 'Khách hàng KH00002 đã bị trả lại cho bạn. Mở chứng từ để xem lý do.',
    createdAt: new Date().toISOString(),
    target: { type: 'route', path: `/inbox?kind=approval&approvalItem=${encodeURIComponent(`run:customer:${customerId}:run-fake`)}&result=returned` },
  };
  await page.route(/\/api\/notificationInApp\/messages(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, data: [returned, ...(body.data ?? [])] } });
  });
  await page.route(new RegExp(`/api/approvals/documents/customer/${customerId}/progress`), (route) =>
    route.fulfill({ json: { data: [{ runId: 'run-fake', round: 1, flowTitle: null, flowVersion: 1, status: 'returned', submitter: { id: me ?? 'me', name: 'Tôi' }, submittedAt: new Date(Date.now() - 7200000).toISOString(), endedAt: new Date().toISOString(), currentLevel: null,
      levels: [{ index: 0, key: 'l0', title: 'Trưởng phòng Mua hàng', status: 'rejected', skipReason: null, pass: 1, groups: [], tasks: [{ taskId: 't1', pass: 1, assignee: { id: 'u9', name: 'Trần Văn Hùng' }, kind: 'original', parentId: null, addedBy: null, delegatedFrom: null, status: 'rejected', auto: null, comment: 'Thiếu báo giá của nhà cung cấp thứ hai. Bổ sung rồi gửi lại giúp anh.', dueAt: null, decidedAt: new Date().toISOString(), createdAt: new Date(Date.now() - 7200000).toISOString() }] }] }] } }));
  await page.goto(`${base}/inbox?tab=all`);
  await page.locator('[data-inbox-row]').first().waitFor({ timeout: 60000 });
  const row = page.locator('[data-inbox-row]', { hasText: 'Bị trả lại: Khách hàng KH00002' }).first();
  console.log('Row icon tone:', await row.locator('[data-slot=row-tile] > span > span').first().evaluate((n) => n.className.includes('rose') ? 'rose' : n.className));
  await row.click();
  await page.locator('[data-slot=result-reason]').waitFor({ timeout: 20000 });
  await page.waitForTimeout(1200);
  console.log('Pane:', (await page.getByTestId('inbox-pane').innerText()).replace(/\s+/g, ' '));
  console.log('Primary button:', await page.locator('[data-slot=inbox-pane-head] [data-action=open-target]').innerText(), await page.locator('[data-slot=inbox-pane-head] [data-action=open-target]').getAttribute('href'));
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.screenshot({ path: `${OUT}${WIDTH}x${HEIGHT}-12-returned-standin.png` });
} finally {
  await browser.close();
}
