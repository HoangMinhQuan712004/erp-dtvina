// Tạo một vòng duyệt THẬT trên dev bằng tài khoản thử có sẵn (không tạo tài khoản, không đổi vai/quyền):
//   PHASE=probe   đọc trạng thái, danh sách trường, luồng hiện có (chỉ đọc)
//   PHASE=reject  thêm một luồng tạm CHỈ khớp hoá đơn nháp đã chọn, gửi duyệt, trả lại
//   PHASE=approve gửi lại và duyệt
//   PHASE=cleanup xoá luồng tạm
// Mật khẩu đọc từ /root/.config/erp2-e2e.env, không in.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { chromium } from '@playwright/test';

const env = Object.fromEntries(
  fs.readFileSync('/root/.config/erp2-e2e.env', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
);
const base = env.APP_URL ?? 'http://127.0.0.1:13100/main';
const PHASE = process.env.PHASE ?? 'probe';
const RECORD = process.env.RECORD ?? '2f046039-5f04-4117-b75d-c9a2e247cf0b';
const NUMBER = process.env.NUMBER ?? 'HDM-2026-00004';
const BILL = process.env.BILL ?? 'MS-áp-11';
const FLOW = process.env.FLOW ?? '';
const browser = await chromium.launch();
try {
  const page = await (await browser.newContext({ locale: 'vi-VN' })).newPage();
  await page.goto(`${base}/login`);
  await page.locator('input[name=identifier]').fill(env.E2E_EMAIL);
  await page.locator('input[name=password]').fill(env.E2E_PASSWORD);
  await page.locator('button[type=submit]').click();
  await page.waitForURL((u) => !u.pathname.endsWith('/login'), { timeout: 90000 });
  const call = (method, path, body) => page.evaluate(async ({ method, path, body, key }) => {
    const r = await fetch(`/main/api/${path}`, { method, credentials: 'include', headers: { 'content-type': 'application/json', 'Idempotency-Key': key }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, body: text.slice(0, 1500) };
  }, { method, path, body, key: `${Date.now()}.${randomUUID()}` });
  const show = (label, r) => console.log(label, r.status, r.body);
  const me = (await page.evaluate(async () => (await (await fetch('/main/api/auth/get-session', { credentials: 'include' })).json())?.user?.id));
  if (PHASE === 'probe') {
    show('flows', await call('GET', 'approvals/flows?type=purchaseInvoice'));
    const f = await page.evaluate(async () => (await (await fetch('/main/api/approvals/types/purchaseInvoice/fields', { credentials: 'include' })).json()).data.map((x) => x.name));
    console.log('fields', f.join(','));
    show('record', await call('GET', `documents/purchaseInvoice/records/${RECORD}`));
  }
  if (PHASE === 'reject') {
    const created = await call('POST', 'approvals/flows', {
      type: 'purchaseInvoice', title: 'TẠM kiểm tin duyệt (xoá sau)',
      definition: { conditions: [{ field: 'billNo', op: 'eq', value: BILL }], levels: [{ title: 'Trưởng phòng kiểm thử', groups: [{ sources: [{ kind: 'user', userIds: [me] }] }] }] },
    });
    show('create flow', created);
    show('submit', await call('POST', `documents/purchaseInvoice/records/${RECORD}/transitions/submit`, {}));
    const list = JSON.parse((await call('GET', 'approvals/tasks?view=pending&limit=20')).body);
    const task = list.data.items.find((i) => i.recordId === RECORD);
    console.log('my pending task for the record', task?.taskId);
    if (task) show('reject', await call('POST', `approvals/tasks/${task.taskId}/reject`, { reason: 'Thiếu chữ ký của kế toán trưởng trên hóa đơn, bổ sung rồi gửi lại.', returnTo: 'submitter' }));
    show('record after', await call('GET', `documents/purchaseInvoice/records/${RECORD}`).then((r) => ({ status: r.status, body: (r.body.match(/"status":"[a-zA-Z]+"/) ?? [''])[0] })));
  }
  if (PHASE === 'approve') {
    show('submit again', await call('POST', `documents/purchaseInvoice/records/${RECORD}/transitions/submit`, {}));
    const list = JSON.parse((await call('GET', 'approvals/tasks?view=pending&limit=20')).body);
    const task = list.data.items.find((i) => i.recordId === RECORD);
    console.log('my pending task', task?.taskId);
    if (task) show('approve', await call('POST', `approvals/tasks/${task.taskId}/approve`, { comment: 'Đã đối chiếu hợp đồng và hóa đơn gốc.' }));
    show('record after', await call('GET', `documents/purchaseInvoice/records/${RECORD}`).then((r) => ({ status: r.status, body: (r.body.match(/"status":"[a-zA-Z]+"/) ?? [''])[0] })));
  }
  if (PHASE === 'cleanup') show('delete flow', await call('DELETE', `approvals/flows/${FLOW}`));
} finally {
  await browser.close();
}
