// Kiểm trình duyệt thật của lượt "làm nốt Hộp thư v3" (chip mới, tin bị trả lại/đã duyệt, bảng lệnh, tiêu đề dài, nhãn giờ).
//   WIDTH=1440 HEIGHT=900 node check.mjs        (TOUCH=1 cho 768 và 390)
// Tin thật: của tài khoản thử. Tin kế toán/giao tay/trả lại/đã duyệt/tiêu đề dài là tin GIẢ chèn vào danh sách (không ghi gì),
// vì dev không có vòng duyệt có người thứ hai duyệt; đường server thật đã có test (tests/server/approval.test.ts, "the end of a round").
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const WIDTH = Number(process.env.WIDTH ?? 1440), HEIGHT = Number(process.env.HEIGHT ?? 900), TOUCH = process.env.TOUCH === '1';
const OUT = new URL('./', import.meta.url).pathname;
const tag = `${WIDTH}x${HEIGHT}`;
const log = (...a) => console.log(`[${tag}]`, ...a);
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: HEIGHT }, hasTouch: TOUCH, isMobile: TOUCH && WIDTH < 800 });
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
  const now = Date.now();
  const mk = (id, title, path, ago) => ({ id: `fake-${id}`, deliveryId: `d${id}`, notificationId: `n${id}`, title, body: `${title}. Nội dung thông báo.`, createdAt: new Date(now - ago).toISOString(), ...(path ? { target: { type: 'route', path } } : {}) });
  const run = (n, result) => `/inbox?kind=approval&approvalItem=${encodeURIComponent(`run:customer:${customerId}:run-${n}`)}&result=${result}`;
  const longTitle = 'Đề nghị mua hàng PDN-2026-00042 của Phòng Kinh doanh khu vực miền Nam đã được chuyển sang bước kiểm tra chứng từ gốc kèm theo bảng kê chi tiết';
  const fakes = [
    mk('ret', 'Bị trả lại: Khách hàng KH00002', run('ret', 'returned'), 600_000),
    mk('ok', 'Đã duyệt: Khách hàng KH00002', run('ok', 'approved'), 1_200_000),
    mk('acc', 'Đã tạo hoá đơn lặp lại HD-LAP-001', '/accounting/auto-repeats/fake', 1_800_000),
    mk('todo', 'Bạn được giao Khách hàng KH00002', `/records/customer/${customerId}`, 2_400_000),
    mk('long', longTitle, null, 3_000_000),
    mk('yes', 'Thông báo hôm qua', '/settings/notifications/channels', 26 * 3_600_000),
  ];
  await page.route(/\/api\/notificationInApp\/messages(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, data: [...fakes, ...(body.data ?? [])] } });
  });
  const round = (n, status, comment) => ({ runId: `run-${n}`, round: 1, flowTitle: null, flowVersion: 1, status, submitter: { id: me ?? 'me', name: 'Tôi' }, submittedAt: new Date(now - 7200000).toISOString(), endedAt: new Date(now).toISOString(), currentLevel: null,
    levels: [{ index: 0, key: 'l0', title: 'Trưởng phòng Mua hàng', status: status === 'returned' ? 'rejected' : 'passed', skipReason: null, pass: 1, groups: [], tasks: [{ taskId: `t-${n}`, pass: 1, assignee: { id: 'u9', name: 'Trần Văn Hùng' }, kind: 'original', parentId: null, addedBy: null, delegatedFrom: null, status: status === 'returned' ? 'rejected' : 'approved', auto: null, comment, dueAt: null, decidedAt: new Date(now).toISOString(), createdAt: new Date(now - 7200000).toISOString() }] }] });
  await page.route(new RegExp(`/api/approvals/documents/customer/${customerId}/progress`), (route) =>
    route.fulfill({ json: { data: [round('ret', 'returned', 'Thiếu báo giá của nhà cung cấp thứ hai. Bổ sung rồi gửi lại giúp anh.'), round('ok', 'approved', 'Đã đối chiếu hợp đồng và hoá đơn gốc.')] } }));

  await page.goto(`${base}/inbox?tab=all`);
  await page.locator('[data-inbox-row]').first().waitFor({ timeout: 60000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1500);
  const chips = await page.getByTestId('inbox-chips').first().evaluate((el) => [...el.querySelectorAll('button')].map((b) => `${b.textContent.trim()}${b.getBoundingClientRect().top > el.getBoundingClientRect().top + 20 ? ' (dòng 2)' : ''}`));
  log('chips:', chips.join(' | '));
  await page.screenshot({ path: `${OUT}${tag}-01-chips.png` });

  const rowTexts = await page.locator('[data-inbox-row]').evaluateAll((els) => els.slice(0, 12).map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 110)));
  log('12 dòng đầu:', JSON.stringify(rowTexts, null, 1));
  const headers = await page.evaluate(() => [...document.querySelectorAll('h2,h3')].map((h) => h.textContent.trim()).filter((t) => /Hôm|HÔM|tháng|\d{2}\/\d{2}/.test(t)));
  log('tiêu đề nhóm ngày:', headers.join(' | '));

  const chip = async (name) => { const b = page.getByTestId('inbox-chips').first().getByRole('button', { name: new RegExp(`^${name}`, 'u') }).first(); await b.click(); await page.waitForTimeout(500); return b; };
  for (const name of ['Duyệt', 'Việc được giao', 'Kế toán', 'Hệ thống']) {
    await chip(name);
    log(`chip ${name} -> dòng:`, JSON.stringify(await page.locator('[data-inbox-row]').evaluateAll((els) => els.map((e) => e.innerText.replace(/\s+/g, ' ').slice(0, 50)))));
    await chip(name);
  }
  await chip('Duyệt');
  const open = async (text) => { const row = page.locator('[data-inbox-row]', { hasText: text }).first(); await row.click(); await page.waitForTimeout(1500); };
  await open('Bị trả lại: Khách hàng KH00002');
  const wide = WIDTH >= 1024;
  const panel = wide ? page.getByTestId('inbox-pane') : page.locator('[role=dialog]').last();
  await page.locator('[data-slot=result-reason]').waitFor({ timeout: 20000 }).catch(() => log('KHÔNG thấy thẻ Lý do trả lại'));
  log('tin bị trả lại:', (await panel.innerText()).replace(/\s+/g, ' ').slice(0, 500));
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.screenshot({ path: `${OUT}${tag}-02-returned.png` });
  if (!wide) await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  await open('Đã duyệt: Khách hàng KH00002');
  await page.locator('[data-slot=result-reason]').waitFor({ timeout: 20000 }).catch(() => log('KHÔNG thấy thẻ Ý kiến khi duyệt'));
  log('tin đã duyệt:', (await (wide ? page.getByTestId('inbox-pane') : page.locator('[role=dialog]').last()).innerText()).replace(/\s+/g, ' ').slice(0, 500));
  await page.screenshot({ path: `${OUT}${tag}-03-approved.png` });
  if (!wide) await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // Tiêu đề dài: mở tin ở ngăn kéo (dưới 1024) hoặc khung đọc.
  await page.getByTestId('inbox-chips').first().getByRole('button', { name: /^Hệ thống/u }).click();
  await page.waitForTimeout(500);
  await open('Đề nghị mua hàng PDN-2026-00042');
  const title = page.locator('[data-slot=inbox-drawer-title]').first();
  if (await title.count()) {
    const m = await title.evaluate((el) => ({ h: el.getBoundingClientRect().height, lh: parseFloat(getComputedStyle(el).lineHeight), cut: el.scrollHeight > el.clientHeight + 1 }));
    log('tiêu đề ngăn kéo:', JSON.stringify({ ...m, lines: Math.round(m.h / m.lh) }));
  } else log('(khung đọc hai cột: tiêu đề nằm ở PaneHead)');
  await page.screenshot({ path: `${OUT}${tag}-04-long-title.png` });
  if (!wide) await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // Bảng lệnh: mở bản ghi rồi đóng, phải về Hộp thư.
  await page.goto(`${base}/inbox?tab=all`);
  await page.locator('[data-inbox-row]').first().waitFor({ timeout: 60000 });
  const urlBefore = page.url();
  await page.keyboard.press('Control+K');
  await page.waitForSelector('[cmdk-input]');
  await page.keyboard.type('Nguyen Van Binh', { delay: 40 });
  await page.waitForTimeout(1500);
  const item = page.locator('[cmdk-item]', { hasText: 'Bình' }).first();
  log('bảng lệnh có mục KH00002:', await item.count());
  await page.screenshot({ path: `${OUT}${tag}-05-palette.png` });
  log('mục:', (await item.innerText()).replace(/\s+/g, ' '), '| nhóm:', await page.evaluate(() => [...document.querySelectorAll('[cmdk-group-heading]')].map((h) => h.textContent)));
  await item.click();
  await page.waitForTimeout(2500);
  log('địa chỉ sau khi chọn:', page.url());
  await page.waitForURL((u) => !u.pathname.endsWith('/inbox'), { timeout: 20000 });
  log('đã mở bản ghi:', page.url());
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}${tag}-06-record.png` });
  await page.getByRole('button', { name: 'Đóng' }).last().click();
  await page.waitForTimeout(1500);
  log('sau khi đóng bản ghi, địa chỉ:', page.url(), '| giống trước khi mở:', page.url() === urlBefore);
  await page.screenshot({ path: `${OUT}${tag}-07-after-close.png` });
} finally {
  await browser.close();
}
