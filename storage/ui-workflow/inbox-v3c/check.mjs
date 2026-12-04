// Kiểm trình duyệt thật: ngăn kéo Hộp thư dưới 1024 px có đủ nội dung như khung đọc laptop.
//   WIDTH=390 HEIGHT=844 TOUCH=1 node check.mjs   (768x1024 TOUCH=1; 1440x900)
// Tin thật của tài khoản thử + tin GIẢ chèn vào danh sách (không ghi gì), như inbox-v3b/check.mjs; tin duyệt là bản giả của API.
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]));
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const WIDTH = Number(process.env.WIDTH ?? 1440), HEIGHT = Number(process.env.HEIGHT ?? 900), TOUCH = process.env.TOUCH === '1';
const OUT = new URL('./', import.meta.url).pathname;
const tag = `${WIDTH}x${HEIGHT}`;
const log = (...a) => console.log(`[${tag}]`, ...a);
const wide = WIDTH >= 1024;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ locale: 'vi-VN', viewport: { width: WIDTH, height: HEIGHT }, hasTouch: TOUCH, isMobile: TOUCH && WIDTH < 800 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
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
  const mk = (id, title, path, ago, extra = {}) => ({ id: `fake-${id}`, deliveryId: `d${id}`, notificationId: `n${id}`, title, body: `${title}. Nội dung thông báo.`, createdAt: new Date(now - ago).toISOString(), ...(path ? { target: { type: 'route', path } } : {}), ...extra });
  const run = (n, result) => `/inbox?kind=approval&approvalItem=${encodeURIComponent(`run:customer:${customerId}:run-${n}`)}&result=${result}`;
  const longTitle = 'Đề nghị mua hàng PDN-2026-00042 của Phòng Kinh doanh khu vực miền Nam đã được chuyển sang bước kiểm tra chứng từ gốc kèm theo bảng kê chi tiết';
  const fakes = [
    mk('ret', 'Bị trả lại: Khách hàng KH00002', run('ret', 'returned'), 600_000),
    mk('ok', 'Đã duyệt: Khách hàng KH00002', run('ok', 'approved'), 1_200_000),
    mk('long', longTitle, null, 3_000_000),
    ...[1, 2, 3].map((n) => mk(`x${n}`, 'Xuất Excel xong: Sổ cái', `/excel/tasks/tx${n}`, (4 + n) * 600_000, { body: `Tệp tx${n} đã sẵn sàng`, })),
  ];
  await page.route(/\/api\/notificationInApp\/messages(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    await route.fulfill({ response, json: { ...body, data: [...fakes, ...(body.data ?? [])] } });
  });
  await page.route(/\/api\/excel\/tasks\/tx\d/, (route) => {
    const id = route.request().url().split('/').pop().split('?')[0];
    return route.fulfill({ json: { data: { id, fileName: `so-cai-${id}.xlsx`, hasFile: true, total: 3834 } } });
  });
  await page.route(/\/api\/excel\/tasks\/tx\d\/file/, (route) => route.fulfill({ body: 'x', contentType: 'application/octet-stream', headers: { 'content-disposition': 'attachment; filename="so-cai.xlsx"' } }));
  const round = (n, status, comment) => ({ runId: `run-${n}`, round: 1, flowTitle: null, flowVersion: 1, status, submitter: { id: me ?? 'me', name: 'Tôi' }, submittedAt: new Date(now - 7200000).toISOString(), endedAt: new Date(now).toISOString(), currentLevel: null,
    levels: [{ index: 0, key: 'l0', title: 'Trưởng phòng Mua hàng', status: status === 'returned' ? 'rejected' : 'passed', skipReason: null, pass: 1, groups: [], tasks: [{ taskId: `t-${n}`, pass: 1, assignee: { id: 'u9', name: 'Trần Văn Hùng' }, kind: 'original', parentId: null, addedBy: null, delegatedFrom: null, status: status === 'returned' ? 'rejected' : 'approved', auto: null, comment, dueAt: null, decidedAt: new Date(now).toISOString(), createdAt: new Date(now - 7200000).toISOString() }] }] });
  await page.route(new RegExp(`/api/approvals/documents/customer/${customerId}/progress`), (route) =>
    route.fulfill({ json: { data: [round('ret', 'returned', 'Thiếu báo giá của nhà cung cấp thứ hai. Bổ sung rồi gửi lại giúp anh.'), round('ok', 'approved', 'Đã đối chiếu hợp đồng và hoá đơn gốc.')] } }));

  const task = { taskId: 'task-1', kind: 'original', status: 'pending', type: 'purchaseOrder', typeTitle: 'Đề nghị mua hàng', recordId: 'rec-1', number: 'PDN-2026-00099', round: 1, runStatus: 'running', level: { index: 0, title: 'Trưởng phòng' }, submitter: { id: 'u-lan', name: 'Nguyễn Thị Lan' }, delegatedFrom: null, addedBy: null, comment: null, dueAt: new Date(now + 86400000).toISOString(), overdue: false, createdAt: new Date(now - 3600000).toISOString(), decidedAt: null, amount: 12000000 };
  await page.route(/\/api\/approvals\//, (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\//, '');
    const json = (data) => route.fulfill({ json: data });
    if (path === 'approvals/tasks') return json({ data: { items: url.searchParams.get('view') === 'pending' ? [task] : [], nextCursor: null } });
    if (path === 'approvals/tasks/count') return json({ data: { pending: 1 } });
    if (path === 'approvals/tasks/task-1') return json({ data: { ...task, runId: 'run-x', submittedAt: task.createdAt, actions: { approve: true, reject: true, answer: false, consult: false, addAfter: false, addWith: false, transfer: false }, returnTargets: [], level: { ...task.level, returnTo: 'submitter', allowAdd: false, allowTransfer: false }, document: { id: 'rec-1', number: task.number, title: 'Mua hàng PDN-2026-00099', amount: '12000000', note: 'Cần trước cuối tuần' }, fields: [{ name: 'title', type: 'string', title: 'title' }, { name: 'amount', type: 'decimal', title: 'amount' }, { name: 'note', type: 'text', title: 'Ghi chú' }] } });
    if (/^approvals\/documents\/customer\//.test(path)) return route.fallback();
    return json({ data: [] });
  });
  await page.goto(`${base}/inbox?tab=all`);
  await page.locator('[data-inbox-row]').first().waitFor({ timeout: 60000 });
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(1200);
  const panel = () => (wide ? page.getByTestId('inbox-pane') : page.locator('[role=dialog]').last());
  const settle = async () => { await page.waitForLoadState('networkidle').catch(() => undefined); await page.waitForTimeout(800); };
  const shot = async (name) => { const f = `${OUT}${tag}-${name}.png`; await page.screenshot({ path: f }); log('ảnh', f); };
  const overflow = async (name) => log(`${name}: tràn ngang =`, await panel().evaluate((el) => { const s = el.querySelector('.overflow-y-auto') ?? el; return s.scrollWidth > s.clientWidth + 1; }));
  const open = async (text) => { await page.locator('[data-inbox-row]', { hasText: text }).first().click(); await page.waitForTimeout(1200); };
  const close = async () => { if (wide && await page.locator('[role=menu]').count()) { log('(menu tài khoản đang mở; đóng)'); await page.keyboard.press('Escape'); await page.waitForTimeout(400); } if (!wide) { await page.locator('[role=dialog]').last().waitFor({ timeout: 5000 }).catch(() => undefined); await page.keyboard.press('Escape'); await page.waitForTimeout(600); await page.locator('[role=dialog]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => undefined); if (await page.locator('[role=menu]').count()) { log('(menu của tài khoản đang mở sau khi đóng; đóng nó)'); await page.keyboard.press('Escape'); await page.waitForTimeout(400); } } };

  await open('Bị trả lại: Khách hàng KH00002');
  await page.locator('[data-slot=result-document]').waitFor({ timeout: 20000 });
  await page.locator('[data-slot=result-reason]').waitFor({ timeout: 20000 }).catch(() => log('KHÔNG thấy thẻ lý do'));
  await settle();
  log('tin trả lại:', (await panel().innerText()).replace(/\s+/g, ' ').slice(0, 420));
  await overflow('trả lại');
  await shot('01-returned');
  // nút chính rồi đóng bản ghi: về đúng chỗ
  const before = page.url();
  await panel().locator('[data-action=open-target]').first().click();
  await page.waitForURL((u) => !u.pathname.endsWith('/inbox'), { timeout: 20000, waitUntil: 'commit' });
  log('bấm nút chính -> ', new URL(page.url()).pathname);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.getByRole('button', { name: 'Đóng' }).last().click();
  await page.waitForTimeout(1500);
  log('sau khi đóng bản ghi:', new URL(page.url()).pathname + new URL(page.url()).search, '| giống trước:', page.url() === before);
  log('dialogs:', await page.locator('[role=dialog]').count(), 'menus:', await page.locator('[role=menu]').count());
  await close();
  log('after esc dialogs:', await page.locator('[role=dialog]').count(), 'menus:', await page.locator('[role=menu]').count(), page.url());

  await open('Đã duyệt: Khách hàng KH00002');
  await page.locator('[data-slot=result-document]').waitFor({ timeout: 20000 });
  await settle();
  log('tin đã duyệt:', (await panel().innerText()).replace(/\s+/g, ' ').slice(0, 300));
  await shot('02-approved');
  await close();

  await open('Xuất Excel xong: Sổ cái');
  await page.locator('[data-slot=file-row]').first().waitFor({ timeout: 20000 }).catch(() => log('KHÔNG thấy danh sách tệp'));
  await settle();
  log('dòng gộp: số tệp =', await panel().locator('[data-slot=file-row]').count(), '| nút chính:', (await panel().locator('[data-action=download]').first().innerText().catch(() => '?')).trim());
  await overflow('gộp');
  await shot('03-merged');
  const dl = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
  await panel().locator('[data-action=download-file]').first().click();
  const got = await dl;
  log('bấm "Tải" ở tệp đầu -> tải về:', got ? got.suggestedFilename() : 'KHÔNG có tệp tải về');
  await close();

  await open('Đề nghị mua hàng PDN-2026-00042');
  await settle();
  const title = panel().locator('[data-slot=inbox-drawer-title]').first();
  if (await title.count()) {
    const m = await title.evaluate((el) => ({ h: el.getBoundingClientRect().height, w: el.getBoundingClientRect().width, lh: parseFloat(getComputedStyle(el).lineHeight), cut: el.scrollHeight > el.clientHeight + 1 }));
    log('tiêu đề dài:', JSON.stringify({ ...m, lines: Math.round(m.h / m.lh) }));
  } else log('(khung đọc: tiêu đề ở PaneHead)');
  await overflow('tiêu đề dài');
  await shot('04-long-title');
  await close();

  const m = real.find((x) => x.id === mention.id);
  const mrow = page.locator('[data-inbox-row]', { hasText: m.title.slice(0, 20) }).first();
  if (wide) await mrow.click(); else { const pk = mrow.locator('[data-slot=peek-phone]'); if (await pk.first().isVisible().catch(() => false)) await pk.first().click(); else { await mrow.locator('a, button').first().focus(); await page.keyboard.press('Shift+Enter'); } }
  await page.waitForTimeout(1500); await settle();
  log('tin nhắc đến:', (await panel().innerText()).replace(/\s+/g, ' ').slice(0, 300));
  await shot('05-mention');
  await close();
  await page.locator('[data-inbox-row]', { hasText: 'PDN-2026-00099' }).first().click();
  await page.waitForTimeout(1500); await settle();
  log('tin duyệt:', (await panel().innerText()).replace(/\s+/g, ' ').slice(0, 400));
  await overflow('duyệt');
  await shot('06-approval');
  const open2 = panel().locator('[data-action=open-target]').first();
  log('tin duyệt có nút chính:', (await open2.innerText().catch(() => 'KHÔNG')).trim());
  await close();
  log('lỗi trang:', errors.length ? errors.join(' | ') : 'không có');
} finally {
  await browser.close();
}
