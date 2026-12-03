// Operates the new Hộp thư in a real browser (docs/design/inbox-redo.md, direction A).
//   WIDTH=1440 HEIGHT=900 TOUCH=0 node storage/ui-workflow/inbox-build/check.mjs
// Messages are the test account's real ones; approvals and work items are a stateful stand-in for /api/approvals and
// /api/work (the dev database has no document type that can start an approval cheaply), so Duyệt/Từ chối/Nhận việc
// are real clicks against a recorded fake, and the log shows when each request left.
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const env = Object.fromEntries(
  fs
    .readFileSync('/root/.config/erp2-e2e.env', 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
);
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const WIDTH = Number(process.env.WIDTH ?? 1440);
const HEIGHT = Number(process.env.HEIGHT ?? 900);
const TOUCH = process.env.TOUCH === '1';
const OUT = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const tag = `${WIDTH}x${HEIGHT}`;
const log = [];
const say = (step, seen) => {
  log.push(`${step} -> ${seen}`);
  console.log(`${step} -> ${seen}`);
};

const hour = 3600_000;
const iso = (ago) => new Date(Date.now() - ago).toISOString();
const person = { id: 'u-lan', name: 'Nguyễn Thị Lan' };
const mkTask = (n, amount, extra = {}) => ({
  taskId: `task-${n}`,
  kind: 'original',
  status: 'pending',
  type: 'purchaseOrder',
  typeTitle: 'Đề nghị mua hàng',
  recordId: `rec-${n}`,
  number: `A-2026-0000${n}`,
  round: 1,
  runStatus: 'running',
  level: { index: 0, title: 'Trưởng phòng' },
  submitter: person,
  delegatedFrom: null,
  addedBy: null,
  comment: null,
  dueAt: iso(-24 * hour),
  overdue: false,
  createdAt: iso(n * hour),
  decidedAt: null,
  amount,
  ...extra,
});
const state = {
  pending: [
    mkTask(1, 12_000_000),
    mkTask(2, 30_000_000),
    mkTask(3, 45_000_000, { dueAt: iso(2 * hour), overdue: true }),
    mkTask(4, 80_000_000),
    mkTask(5, 5_500_000, { typeTitle: 'Đề nghị mua hàng có tên rất rất dài để thử cắt chữ ở dòng tiêu đề của hộp thư' }),
    ...[6, 7, 8, 9, 10].map((n) => mkTask(n, n * 1_000_000)),
  ],
  handled: [],
  posts: [],
  work: [
    {
      id: 'work-1', stepId: 's1', status: 'assigned', queueKind: null,
      source: { type: 'purchaseOrder', typeTitle: 'Đề nghị mua hàng', id: 'rec-9', number: 'A-2026-00009' },
      target: { type: 'receipt', typeTitle: 'Phiếu nhập kho' }, lineIds: null, splitLines: false,
      unit: { id: 'unit-1', title: 'Phòng Kho' }, assignee: { id: 'me', name: 'Tôi' },
      arrivedAt: iso(3 * hour), assignedAt: iso(2 * hour), dueAt: iso(-8 * hour), overdue: false,
      downstream: null, doneAt: null, cancelledAt: null, note: null, updatedAt: iso(2 * hour),
    },
    {
      id: 'work-2', stepId: 's1', status: 'queued', queueKind: 'pool',
      source: { type: 'purchaseOrder', typeTitle: 'Đề nghị mua hàng', id: 'rec-8', number: 'A-2026-00008' },
      target: { type: 'receipt', typeTitle: 'Phiếu nhập kho' }, lineIds: null, splitLines: false,
      unit: { id: 'unit-1', title: 'Phòng Kho' }, assignee: null,
      arrivedAt: iso(5 * hour), assignedAt: null, dueAt: null, overdue: false,
      downstream: null, doneAt: null, cancelledAt: null, note: null, updatedAt: iso(5 * hour),
    },
  ],
  failApprove: false,
};
const fields = [
  { name: 'title', type: 'string', title: 'title' },
  { name: 'amount', type: 'decimal', title: 'amount' },
  { name: 'note', type: 'text', title: 'Ghi chú' },
];
const detailOf = (task) => ({
  ...task,
  runId: `run-${task.recordId}`,
  typeTitle: task.typeTitle,
  submittedAt: task.createdAt,
  actions: { approve: task.status === 'pending', reject: task.status === 'pending', answer: false, consult: false, addAfter: false, addWith: false, transfer: false },
  returnTargets: [],
  level: { ...task.level, returnTo: 'submitter', allowAdd: false, allowTransfer: false },
  document: { id: task.recordId, number: task.number, title: `Mua hàng ${task.number}`, amount: String(task.amount), note: 'Cần trước cuối tuần' },
  fields,
});

async function mock(page) {
  await page.route(/\/api\/(approvals|work)\//, async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\//, '');
    const method = route.request().method();
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (method === 'POST') {
      state.posts.push({ path, at: Date.now(), body: route.request().postData() });
      const m = path.match(/^approvals\/tasks\/([^/]+)\/(approve|reject)$/);
      if (m) {
        if (state.failApprove) return json({ error: { code: 500, status: 'INTERNAL', reason: 'FAILED', message: 'x' } }, 500);
        const i = state.pending.findIndex((t) => t.taskId === m[1]);
        if (i >= 0) {
          const [t] = state.pending.splice(i, 1);
          state.handled.unshift({ ...t, status: m[2] === 'approve' ? 'approved' : 'rejected', decidedAt: new Date().toISOString() });
        }
        return json({ data: {} });
      }
      const w = path.match(/^work\/items\/([^/]+)\/claim$/);
      if (w) {
        const item = state.work.find((x) => x.id === w[1]);
        if (item) Object.assign(item, { status: 'assigned', queueKind: null, assignee: { id: 'me', name: 'Tôi' }, assignedAt: new Date().toISOString() });
        return json({ data: {} });
      }
      return json({ data: {} });
    }
    if (path === 'approvals/tasks') {
      const view = url.searchParams.get('view');
      const items = view === 'pending' ? state.pending : view === 'handled' ? state.handled : [];
      return json({ data: { items, nextCursor: null } });
    }
    if (path === 'approvals/tasks/count') return json({ data: { pending: state.pending.length } });
    let m = path.match(/^approvals\/tasks\/([^/]+)$/);
    if (m) {
      const t = [...state.pending, ...state.handled].find((x) => x.taskId === m[1]);
      return t ? json({ data: detailOf(t) }) : json({ error: { code: 404, status: 'NOT_FOUND', reason: 'TASK_NOT_FOUND', message: 'x' } }, 404);
    }
    if (/^approvals\/documents\//.test(path)) return json({ data: [] });
    if (path.startsWith('approvals/')) return json({ data: [] });
    if (path === 'work/count') return json({ data: { assigned: state.work.filter((x) => x.status === 'assigned').length, queue: state.work.filter((x) => x.status === 'queued').length } });
    if (path === 'work/items') {
      const view = url.searchParams.get('view');
      const items = state.work.filter((x) => (view === 'mine' ? x.status === 'assigned' : view === 'queue' ? x.status === 'queued' : x.status === 'done'));
      return json({ data: { items, nextCursor: null, units: [{ id: 'unit-1', title: 'Phòng Kho', role: 'pool' }] } });
    }
    m = path.match(/^work\/items\/([^/]+)$/);
    if (m) {
      const item = state.work.find((x) => x.id === m[1]);
      return json({ data: { ...item, sourceStatus: 'approved', lines: [], actions: { create: false, giveBack: item.status === 'assigned', dispatch: false, selfAssign: false, split: false, claim: item.status === 'queued', takeBack: false } } });
    }
    return json({ data: [] });
  });
}

const browser = await chromium.launch();
const shot = async (page, name) => {
  const file = `${OUT}${tag}-${name}.png`;
  await page.screenshot({ path: file });
  return file;
};
try {
  const ctx = await browser.newContext({
    locale: 'vi-VN',
    viewport: { width: WIDTH, height: HEIGHT },
    hasTouch: TOUCH,
    isMobile: TOUCH,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${base}/login`);
  await page.locator('input[name=identifier]').fill(env.E2E_EMAIL);
  await page.locator('input[name=password]').fill(env.E2E_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  await mock(page);
  await page.goto(`${base}/inbox`);
  await page.waitForSelector('[data-inbox-row]', { timeout: 60000 });
  say(`${tag}: mở /inbox`, `${await page.locator('[data-inbox-row]').count()} dòng, nhãn "${await page.getByTestId('inbox-todo-label').textContent()}"`);
  say('ảnh trang mở', await shot(page, '01-open'));

  const phone = WIDTH < 700;
  const titles = await page.locator('[data-inbox-row] button').allTextContents();
  say('chữ các dòng đầu', JSON.stringify(titles.slice(0, 6).map((s) => s.slice(0, 70))));

  // tabs
  for (const [name, label] of [['unread', 'Chưa đọc'], ['all', 'Tất cả'], ['done', 'Đã xử lý'], ['todo', 'Cần xử lý']]) {
    await page.getByRole('tab', { name: new RegExp(label, 'u') }).click();
    await page.waitForTimeout(500);
    say(`bấm tab "${label}"`, `${await page.locator('[data-inbox-row]').count()} dòng; địa chỉ ${new URL(page.url()).search}`);
  }
  say('ảnh tab Cần xử lý', await shot(page, '02-todo'));
  // chips
  await page.getByRole('button', { name: /Quá hạn/u }).first().click();
  await page.waitForTimeout(400);
  say('bấm chip "Quá hạn"', `${await page.locator('[data-inbox-row]').count()} dòng`);
  await page.getByRole('button', { name: /Quá hạn/u }).first().click();
  // search
  const search = page.getByRole('searchbox').or(page.getByPlaceholder(/Tìm trong hộp thư/u)).first();
  await search.fill('mua hàng');
  await page.waitForTimeout(900);
  say('gõ "mua hàng" vào ô tìm', `${await page.locator('[data-inbox-row]').count()} dòng`);
  await search.fill('');
  await page.waitForTimeout(300);

  // drawer
  const firstRow = page.locator('[data-inbox-row] button').first();
  await firstRow.click();
  await page.waitForTimeout(800);
  say('bấm dòng đầu', `địa chỉ ${new URL(page.url()).search}; ngăn kéo ${(await page.locator('[data-slot=inbox-drawer-head]').count()) ? 'mở' : 'KHÔNG mở'}`);
  say('ảnh ngăn kéo', await shot(page, '03-drawer'));
  const detailText = await page.locator('[data-slot=inbox-drawer-head]').locator('xpath=..').innerText();
  say('chữ trong ngăn kéo (có nhãn tiếng Việt, tiền có đơn vị?)', JSON.stringify(detailText.replace(/\s+/g, ' ').slice(0, 400)));
  await page.getByRole('button', { name: /Tin kế tiếp/u }).first().click().catch(() => {});
  await page.waitForTimeout(500);
  say('bấm mũi tên xuống', `địa chỉ ${new URL(page.url()).search}`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);

  // approve + undo (desktop row action; phone has to open the item)
  const before = state.posts.length;
  if (!phone) {
    await page.locator('[data-inbox-row] [data-action=approve]').first().click();
    await page.waitForTimeout(600);
    say('bấm "Duyệt" trên dòng', `lời gọi tới server ngay: ${state.posts.length - before}; hàng hiện chữ "Đã duyệt": ${await page.getByText('Đã duyệt').count() > 0}`);
    say('ảnh sau Duyệt (hộp Hoàn tác)', await shot(page, '04-approve-undo'));
    await page.getByRole('button', { name: /Hoàn tác/u }).first().click();
    await page.waitForTimeout(6500);
    say('bấm "Hoàn tác", chờ 6,5 giây', `lời gọi duyệt tới server: ${state.posts.length - before} (phải là 0)`);
    // approve for real: wait out the window
    await page.locator('[data-inbox-row] [data-action=approve]').first().click();
    const t0 = Date.now();
    await page.waitForFunction(() => true);
    await page.waitForTimeout(5800);
    const sent = state.posts.filter((p) => /approve$/.test(p.path));
    say('bấm "Duyệt" rồi chờ 5,8 giây', `lời gọi duyệt: ${sent.length}, rời đi sau ${sent[0] ? Math.round((sent[0].at - t0) / 100) / 10 : '?'} giây`);

    // multi-select 2 and batch approve with confirm
    const boxes = page.locator('[data-inbox-row]:has([data-action=approve]) [role=checkbox]');
    await boxes.nth(0).click();
    await boxes.nth(1).click();
    await page.waitForTimeout(300);
    say('chọn 2 dòng', `thanh chọn: "${(await page.getByTestId('inbox-selection-bar').innerText()).replace(/\s+/g, ' ')}"; tổng tiền: "${await page.getByTestId('inbox-selection-total').textContent().catch(() => 'không có')}"`);
    say('ảnh thanh chọn', await shot(page, '05-selection'));
    await page.locator('[data-action=approve-many]').click();
    await page.waitForTimeout(400);
    say('bấm "Duyệt N đơn"', `hộp xác nhận liệt kê: ${JSON.stringify((await page.getByTestId('inbox-confirm-list').innerText()).replace(/\s+/g, ' ').slice(0, 300))}`);
    say('ảnh hộp xác nhận', await shot(page, '06-confirm'));
    await page.getByRole('button', { name: /^Duyệt 2 đơn/u }).last().click();
    await page.waitForTimeout(6500);
    say('xác nhận duyệt hàng loạt, chờ 6,5 giây', `lời gọi duyệt tổng cộng: ${state.posts.filter((p) => /approve$/.test(p.path)).length}`);
  }

  // phone / any width: open an item, approve from the drawer and go next
  await page.getByRole('tab', { name: /Cần xử lý/u }).click();
  await page.waitForTimeout(500);
  const rowsNow = await page.locator('[data-inbox-row] button').count();
  await page.locator('[data-inbox-row]:has([data-action=approve]) button').first().click();
  await page.waitForTimeout(900);
  const nextBtn = page.locator('[data-action=approve-next]');
  say('mở một đơn ở ngăn kéo', `nút "Duyệt và sang việc kế tiếp": ${await nextBtn.count() ? 'có' : 'không có'}; số dòng khi đó ${rowsNow}`);
  say('ảnh ngăn kéo có thanh duyệt', await shot(page, '07-drawer-approve'));
  if (await nextBtn.count()) {
    const n0 = state.posts.length;
    await nextBtn.click();
    await page.waitForTimeout(900);
    say('bấm "Duyệt và sang việc kế tiếp"', `địa chỉ ${new URL(page.url()).search}; lời gọi ngay ${state.posts.length - n0}`);
    await page.waitForTimeout(5600);
    say('chờ 5,6 giây', `lời gọi duyệt: ${state.posts.length - n0}`);
  }
  // reject with a comment (drawer of an approval that is still waiting)
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);
  await page.locator('[data-inbox-row]:has([data-action=approve]) button').first().click();
  await page.waitForTimeout(900);
  await page.getByRole('button', { name: /^Từ chối$/u }).first().click();
  await page.waitForTimeout(500);
  say('bấm "Từ chối" trong ngăn kéo', `hộp từ chối hiện: ${await page.getByRole('textbox').count() > 0}`);
  say('ảnh từ chối', await shot(page, '08-reject'));
  const reasonBox = page.getByRole('textbox').last();
  await page.getByRole('button', { name: /^Từ chối$/u }).last().click();
  await page.waitForTimeout(500);
  say('bấm gửi từ chối khi chưa gõ ý kiến', `lời gọi từ chối: ${state.posts.filter((x) => /reject$/.test(x.path)).length} (phải là 0, ý kiến bắt buộc)`);
  await reasonBox.fill('Chưa đủ chứng từ kèm theo');
  await page.getByRole('button', { name: /^Từ chối$/u }).last().click();
  await page.waitForTimeout(1300);
  say('gõ ý kiến và gửi từ chối', `lời gọi từ chối: ${state.posts.filter((x) => /reject$/.test(x.path)).length}`);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(500);

  // a send that fails puts the row back with a message
  state.failApprove = true;
  const approvals = page.locator('[data-inbox-row]:has([data-action=approve])');
  const beforeFail = await approvals.count();
  if (!phone && beforeFail) {
    await approvals.first().locator('[data-action=approve]').click();
    await page.waitForTimeout(6600);
    say('máy chủ báo lỗi khi gửi duyệt', `số đơn chờ duyệt ${beforeFail} -> ${await approvals.count()} (phải giữ nguyên); thông báo lỗi: ${(await page.getByText(/không|Không/u).count()) > 0}`);
    say('ảnh lỗi gửi duyệt', await shot(page, '08b-approve-failed'));
  }
  state.failApprove = false;
  if (await page.getByTestId('inbox-selection-bar').count()) {
    const bar = (await page.getByTestId('inbox-selection-bar').innerText()).replace(/\s+/g, ' ');
    say('sau lỗi gửi duyệt', `dòng hỏng được chọn lại, thanh chọn: "${bar}"`);
    await page.getByRole('button', { name: /Bỏ chọn/u }).click();
    await page.waitForTimeout(500);
    await shot(page, 'debug-after-clear');
  }

  // back keeps the place in the list
  await page.getByRole('tab', { name: /Tất cả/u }).click();
  await page.waitForTimeout(600);
  const scroller = page.locator('[data-inbox-row]').first().locator('xpath=ancestor::*[contains(@class,"overflow-y-auto")][1]');
  await scroller.evaluate((el) => { el.scrollTop = 600; });
  const top0 = await scroller.evaluate((el) => el.scrollTop);
  const urlBefore = new URL(page.url()).search;
  await page.locator('[data-inbox-row]').nth(9).locator('button').first().click();
  await page.waitForTimeout(700);
  say('mở dòng thứ 10', `địa chỉ ${urlBefore} -> ${new URL(page.url()).search}`);
  await page.goBack();
  await page.waitForTimeout(900);
  say('cuộn 600px, mở dòng thứ 13 rồi bấm Quay lại', `vị trí cuộn ${top0} -> ${await scroller.evaluate((el) => el.scrollTop)}; địa chỉ ${new URL(page.url()).search}`);
  await page.getByRole('tab', { name: /Cần xử lý/u }).click();
  await page.waitForTimeout(500);

  // work: claim
  if (phone) {
    await page.locator('[data-inbox-row]:has([data-action=claim]) button').first().click();
    await page.waitForTimeout(900);
    say('điện thoại: mở dòng việc ở hàng chờ', `ngăn kéo hiện nút nhận việc: ${await page.getByRole('button', { name: /Nhận/u }).count() > 0}`);
    say('ảnh việc ở hàng chờ', await shot(page, '08a-work-drawer'));
    await page.getByRole('button', { name: /^Nhận/u }).last().click();
    await page.waitForTimeout(900);
    say('bấm "Nhận" trong ngăn kéo', `lời gọi nhận: ${state.posts.filter((p) => /claim$/.test(p.path)).length}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
  }
  const claim = phone ? page.locator('x-none') : page.locator('[data-inbox-row] [data-action=claim]').first();
  if (await claim.count()) {
    await claim.click();
    await page.waitForTimeout(800);
    say('bấm "Nhận việc"', `lời gọi nhận: ${state.posts.filter((p) => /claim$/.test(p.path)).length}`);
  } else if (!phone) say('nút "Nhận việc"', 'không thấy');

  // download file + read/unread via drawer
  const fileRow = page.locator('[data-inbox-row]', { hasText: /Sổ cái|Xuất|xuất/u }).first();
  if (await fileRow.count()) {
    await page.getByRole('tab', { name: /Tất cả/u }).click();
    await page.waitForTimeout(500);
    const dl = page.locator('[data-inbox-row] [data-action=download]').first();
    if (await dl.count() && !phone) {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }).catch(() => null), dl.click()]);
      say('bấm "Tải tệp" trên dòng', download ? `tải về ${download.suggestedFilename()}` : 'không có tệp tải về (tệp có thể đã hết hạn)');
    }
  }
  await page.getByRole('tab', { name: /Tất cả/u }).click();
  await page.waitForTimeout(500);
  // mark one message unread from its drawer (the data is spent after a first run), then read it again
  const msg = page.locator('[data-inbox-row]:not(:has([data-action=approve])):not(:has([data-action=claim]))').filter({ hasNotText: /Lập/u }).first();
  await msg.locator('button').first().click();
  await page.waitForTimeout(700);
  const toggle = page.getByRole('button', { name: /Đánh dấu chưa đọc|Đánh dấu đã đọc/u }).first();
  const label = await toggle.getAttribute('aria-label');
  if (/chưa đọc/u.test(label ?? '')) await toggle.click();
  await page.waitForTimeout(800);
  say('mở một tin, bấm "Đánh dấu chưa đọc"', `số dòng chưa đọc: ${await page.locator('[data-unread=true]').count()}`);
  say('ảnh tin chưa đọc', await shot(page, '09a-unread'));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const unreadBefore = await page.locator('[data-unread=true]').count();
  await page.getByRole('button', { name: /Đọc hết/u }).click();
  await page.waitForTimeout(1200);
  say('bấm "Đọc hết"', `dòng chưa đọc ${unreadBefore} -> ${await page.locator('[data-unread=true]').count()}`);
  say('ảnh sau Đọc hết', await shot(page, '09-read-all'));

  // empty + error
  await page.getByRole('tab', { name: /Chưa đọc/u }).click();
  await page.waitForTimeout(600);
  say('tab Chưa đọc sau Đọc hết', `${await page.locator('[data-inbox-row]').count()} dòng; trống hiện: ${(await page.getByText(/Đã đọc hết/u).count()) > 0}`);
  say('ảnh trạng thái trống', await shot(page, '10-empty'));
  await page.route(/notificationInApp\/messages(\?|$)/, (r) => r.abort());
  await page.getByRole('tab', { name: /Tất cả/u }).click();
  await page.reload();
  await page.waitForTimeout(12000);
  say('chặn mạng tin nhắn rồi tải lại', `báo lỗi hiện: ${(await page.getByRole('alert').count()) > 0}`);
  say('ảnh lỗi mạng', await shot(page, '11-error'));

  // bell
  await page.unroute(/notificationInApp\/messages(\?|$)/);
  await page.goto(`${base}/inbox`);
  await page.waitForTimeout(1500);
  const bell = page.getByRole('button', { name: /Thông báo/u }).first();
  if (await bell.count()) {
    await bell.click();
    await page.waitForTimeout(800);
    say('bấm chuông', `bảng hiện ${(await page.getByRole('link', { name: /Mở hộp thư/u }).count()) ? 'có liên kết "Mở hộp thư"' : 'không thấy liên kết'}`);
    say('ảnh chuông', await shot(page, '12-bell'));
  }
  say('lỗi trình duyệt', errors.length ? JSON.stringify(errors.slice(0, 5)) : 'không có');
} finally {
  fs.writeFileSync(`${OUT}${tag}-log.txt`, log.join('\n'));
  await browser.close();
}
