// Walk 3: the Duyệt and Phân việc parts with real-shaped fixtures (the test account has none), four sizes. Writes are answered locally.
// Run from the erp2 root: node storage/ui-workflow/inbox-redo/walk3.mjs [size] 
import fs from 'node:fs';
import { chromium } from '@playwright/test';
const env = Object.fromEntries(fs.readFileSync('/root/.config/erp2-e2e.env','utf8').split('\n').filter(Boolean).map(l=>{const i=l.indexOf('=');return [l.slice(0,i),l.slice(i+1).replace(/^["']|["']$/g,'')]}));
const APP=(env.APP_URL||'http://127.0.0.1:13100/main').replace(/\/$/,'');
const OUT='storage/ui-workflow/inbox-redo';
const approval = JSON.parse(fs.readFileSync('storage/ui-workflow/approval-ui/check/fixtures.json', 'utf8'));
const now = Date.now();
const iso = (hours) => new Date(now + hours * 3_600_000).toISOString();
const A = approval.ids.a;
const type = (key, title, tone) => ({ type: key, typeTitle: title, tone });
function item(id, patch) {
  return {
    id,
    stepId: 'A.b',
    status: 'assigned',
    queueKind: null,
    source: { ...type('A', 'Đề nghị mua hàng', 'blue'), id: A, number: 'A-001' },
    target: type('B', 'Đơn đặt hàng', 'violet'),
    lineIds: null,
    splitLines: true,
    unit: { id: 'P1.T1', title: 'Tổ 1' },
    assignee: { id: '1', name: 'Hùng' },
    arrivedAt: iso(-26),
    assignedAt: iso(-3),
    dueAt: iso(20),
    overdue: false,
    downstream: null,
    doneAt: null,
    cancelledAt: null,
    note: null,
    updatedAt: iso(-3),
    ...patch,
  };
}
const mine = [
  item('w-1', {}),
  item('w-2', {
    source: { ...type('A', 'Đề nghị mua hàng', 'blue'), id: A, number: 'A-002' },
    lineIds: ['l1', 'l2'],
    dueAt: iso(-5),
    overdue: true,
    unit: { id: 'P1', title: 'Phòng Kinh doanh khu vực miền Bắc' },
  }),
];
const queue = [
  item('q-1', {
    status: 'queued',
    queueKind: 'dispatch',
    assignee: null,
    assignedAt: null,
    unit: { id: 'P1', title: 'Phòng 1' },
    source: { ...type('A', 'Đề nghị mua hàng', 'blue'), id: A, number: 'A-010' },
    dueAt: iso(4),
  }),
  item('q-2', {
    status: 'queued',
    queueKind: 'dispatch',
    assignee: null,
    assignedAt: null,
    unit: { id: 'P1', title: 'Phòng 1' },
    source: { ...type('A', 'Đề nghị mua hàng', 'blue'), id: A, number: 'A-011' },
    note: 'Thiếu báo giá của nhà cung cấp',
    dueAt: iso(-2),
    overdue: true,
  }),
  item('q-3', {
    status: 'queued',
    queueKind: 'pool',
    assignee: null,
    assignedAt: null,
    splitLines: false,
    unit: { id: 'P2', title: 'Phòng 2' },
    source: { ...type('A', 'Đề nghị mua hàng', 'blue'), id: A, number: 'A-012' },
    dueAt: null,
  }),
];
const done = [
  item('d-1', { status: 'done', doneAt: iso(-30), downstream: { type: 'B', id: 'b1' } }),
  item('d-2', { status: 'cancelled', cancelledAt: iso(-50) }),
];
const units = [
  { id: 'P1', title: 'Phòng 1', role: 'dispatch' },
  { id: 'P2', title: 'Phòng 2', role: 'pool' },
];
const lines = [
  { id: 'l1', position: 1 },
  { id: 'l2', position: 2 },
  { id: 'l3', position: 3 },
];
const allActions = { create: false, giveBack: false, dispatch: false, selfAssign: false, split: false, claim: false, takeBack: false };
const details = {
  'w-1': { ...mine[0], sourceStatus: 'approved', lines: [], actions: { ...allActions, create: true, giveBack: true } },
  'w-2': { ...mine[1], sourceStatus: 'paused', lines: lines.slice(0, 2), actions: { ...allActions, giveBack: true } },
  'q-1': { ...queue[0], sourceStatus: 'approved', lines, actions: { ...allActions, create: true, dispatch: true, selfAssign: true, split: true } },
  'q-2': { ...queue[1], sourceStatus: 'approved', lines, actions: { ...allActions, create: true, dispatch: true, selfAssign: true, split: true } },
  'q-3': { ...queue[2], sourceStatus: 'approved', lines: [], actions: { ...allActions, claim: true } },
  'd-1': { ...done[0], sourceStatus: 'active', lines: [], actions: allActions },
  'd-2': { ...done[1], sourceStatus: 'cancelled', lines: [], actions: allActions },
};
const candidates = {
  people: [
    { id: '1', name: 'Hùng', open: 3, dispatcher: false },
    { id: '2', name: 'Mai', open: 0, dispatcher: false },
    { id: '3', name: 'Nguyễn Thị Phương Thảo', open: 12, dispatcher: true },
  ],
  units: [
    { id: 'P1.T1', title: 'Tổ 1', mode: 'auto' },
    { id: 'P1.T2', title: 'Tổ 2', mode: 'pool' },
  ],
};
const steps = [
  {
    id: 'A.b', sourceType: 'A', partKey: 'b', targetType: 'B', title: 'Đơn đặt hàng', on: 'approved', splitLines: true,
    enabled: true, targetRule: 'fixed', targetUnitId: 'P1', targetUnitTitle: 'Phòng 1', targetField: null,
    dispatchDueHours: 8, workDueHours: 48, version: 2, updatedAt: iso(-100), unitFields: [{ name: 'execUnitId', title: 'Nơi thực hiện' }],
  },
];

function work(apiPath) {
  const [path, query = ''] = apiPath.split('?');
  const params = new URLSearchParams(query);
  if (path === 'work/count') return { data: { assigned: mine.length, queue: queue.length } };
  if (path === 'work/items') {
    const view = params.get('view') ?? 'mine';
    const list = view === 'queue' ? queue : view === 'done' ? done : mine;
    const unit = params.get('unitId');
    return { data: { items: list.filter((entry) => !unit || entry.unit?.id === unit), nextCursor: null, units } };
  }
  const one = /^work\/items\/([^/]+)$/.exec(path);
  if (one) return details[decodeURIComponent(one[1])] ? { data: details[decodeURIComponent(one[1])] } : null;
  if (/^work\/units\/[^/]+\/candidates$/.test(path)) return { data: candidates };
  if (path === 'work/steps') return { data: steps };
  return undefined;
}
function answer(apiPath) {
  const fromWork = work(apiPath);
  if (fromWork !== undefined) return fromWork;
  const { responses } = approval;
  if (responses[apiPath]) return responses[apiPath];
  const [path] = apiPath.split('?');
  const key = Object.keys(responses).find((entry) => entry.split('?')[0] === path);
  return key ? responses[key] : null;
}

const taskId=Object.keys(approval.responses).find(k=>/^approvals\/tasks\/[0-9a-f-]{36}$/.test(k)).split('/').pop();
const SIZES={'1440':{viewport:{width:1440,height:900}},'1024':{viewport:{width:1024,height:768},hasTouch:true},'768':{viewport:{width:768,height:1024},hasTouch:true},'390':{viewport:{width:390,height:844},hasTouch:true,isMobile:true}};
const only=process.argv[2];
const browser=await chromium.launch();
try{
 for(const [size,opts] of Object.entries(SIZES)){
  if(only&&only!==size)continue;
  const ctx=await browser.newContext({...opts,locale:'vi-VN'});
  await ctx.routeWebSocket(/\/@vite|vite-hmr|\?token=/,()=>{});
  await ctx.route(/\/api\/(approvals|process|work)\//,async route=>{
    const url=new URL(route.request().url());const apiPath=`${url.pathname.replace(/^.*?\/api\//,'')}${url.search}`;
    if(route.request().method()!=='GET')return route.fulfill({status:200,json:{data:{ok:true}}});
    if(/^work\/units\/[^/]+\/intake$/.test(apiPath))return route.continue();
    const body=answer(apiPath);
    if(!body){console.log('   (no fixture)',apiPath);return route.fulfill({status:404,json:{error:{code:404,status:'NOT_FOUND',reason:'NOT_FOUND'}}});}
    return route.fulfill({status:200,json:body});
  });
  const page=await ctx.newPage();
  await page.request.post(`${APP}/api/auth/sign-in/username`,{data:{username:env.E2E_EMAIL,password:env.E2E_PASSWORD},headers:{origin:new URL(APP).origin}});
  const shots=[
   ['approval-detail',`/inbox?view=todo&approvalTask=${taskId}`],
   ['work-detail','/inbox?view=todo&workItem=w-1'],
   ['work-queue-detail','/inbox?kind=work&workView=queue&workEntry=q-1'],
   ['approval-handled','/inbox?kind=approval&approvalView=handled'],
  ];
  for(const [name,p] of shots){
    await page.goto(`${APP}${p}`,{waitUntil:'networkidle'});await page.waitForTimeout(1500);
    await page.screenshot({path:`${OUT}/now-${size}-${name}.png`});
    const btns=(await page.getByRole('button').allInnerTexts()).filter(Boolean).join(' / ');console.log(size,name,'BTNS',btns.slice(0,400));
    const txt=(await page.locator('body').innerText()).replace(/\n+/g,' | ').slice(0,420);
    console.log(size,name,'::',txt);
  }
  await ctx.close();
 }
}finally{await browser.close();}
