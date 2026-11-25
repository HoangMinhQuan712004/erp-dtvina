import { AppClientRoot, resolveAppBase } from '@nocobase/app-client';
import { defineAppRoutes } from '@nocobase/app-client/plugins';
import { resolveAppRuntime } from '@nocobase/app-client/runtime';
import { createRoot } from 'react-dom/client';

import { createApp } from '../../client/app';
import { focusPanelsOpenedByTouch } from '../../client/lib/touch-dialog-focus';
import { createApplicationRoutes } from '../../client/routes';
import appRuntime from '../../client/runtime';
import '../../client/styles.css';
import { initializeTheme } from '../../client/theme/theme-preferences';
import { themePresets } from '../../client/theme/theme-presets';

// Phase 11 browser fixture for the shared record page (.agents/rules/record-page.md): the real application shell, a
// signed-in session and every application route, plus one test-only route `/fixture/orders/:id` rendering a fixture
// type. The application registers no demo type, so this page exists only here. The record page's own endpoints for
// the fixture type `orders` are answered in the browser; every other request reaches the running server.
// Open /main/tests/fixtures/record-page.html?state=draft|approver (signed in); it moves itself to the record path.
// storage/ui-workflow/record-page/check.mjs measures it at phone, tablet and desktop widths.
const params = new URLSearchParams(location.search);
const state = params.get('state') ?? 'draft';
const base = resolveAppBase().replace(/\/$/, '');
const tab = params.get('detailTab');
history.replaceState(
  null,
  '',
  `${base}/fixture/orders/r1${tab ? `?detailTab=${tab}` : ''}`,
);

const approver = state === 'approver';
const at = (hoursAgo: number) =>
  new Date(Date.now() - hoursAgo * 3_600_000).toISOString();
const users = {
  'u-1': 'Trần Thị Lan',
  'u-2': 'Lê Văn Minh',
  'u-3': 'Nguyễn Hoàng Phương Anh',
};
const bundle = {
  record: {
    id: 'r1',
    number: 'DBH-2026-000123',
    status: approver ? 'review' : 'draft',
    ownerId: 'u-1',
    createdById: 'u-1',
    updatedById: 'u-2',
    createdAt: at(30),
    updatedAt: at(2),
  },
  refs: { users, units: {} },
  type: {
    key: 'orders',
    kind: 'document',
    title: 'fixtureOrders.title',
    tone: 'sky',
    subsystem: 'sales',
  },
  permissions: {
    update: true,
    delete: !approver,
    duplicate: true,
    changeOwner: true,
    cancel: true,
    comment: true,
  },
  process: {
    status: approver ? 'review' : 'draft',
    version: 3,
    transitions: [],
    history: approver
      ? [
          {
            id: 'h1',
            transition: 'submit',
            from: 'draft',
            to: 'review',
            at: at(3),
          },
        ]
      : [],
  },
  related: {
    ancestors: [
      {
        type: 'quotes',
        typeTitle: 'fixtureOrders.quote',
        tone: 'violet',
        depth: 1,
        id: 'q1',
        number: 'BG-2026-000088',
        status: 'approved',
        forbidden: false,
      },
      {
        type: 'contracts',
        typeTitle: 'fixtureOrders.contract',
        tone: null,
        depth: 2,
        id: null,
        number: null,
        status: null,
        forbidden: true,
      },
    ],
    descendants: [
      {
        type: 'deliveries',
        typeTitle: 'fixtureOrders.delivery',
        tone: 'amber',
        depth: 1,
        id: 'd1',
        number: 'PGH-2026-000410',
        status: 'active',
        forbidden: false,
      },
    ],
    truncated: false,
    pending: [
      {
        key: 'delivery',
        type: 'deliveries',
        typeTitle: 'fixtureOrders.delivery',
        tone: 'amber',
        title: 'fixtureOrders.delivery',
        percent: 40,
        work: [
          {
            id: 'w1',
            status: 'queued',
            queueKind: 'dispatch',
            unit: 'Tổ giao hàng 1',
            assignee: null,
            dueAt: null,
            overdue: false,
          },
          {
            id: 'w2',
            status: 'assigned',
            queueKind: 'dispatch',
            unit: 'Tổ giao hàng 1',
            assignee: users['u-3'],
            dueAt: at(-30),
            overdue: false,
          },
        ],
      },
    ],
  },
  approval: { taskId: approver ? 't1' : null, hasRuns: approver },
  commentCount: 3,
};
const comments = [
  {
    id: 'c3',
    author: { id: 'u-3', name: users['u-3'] },
    body: '@Trần Thị Lan khách xin dời ngày giao sang thứ Sáu, em đã báo kho.',
    mentions: [{ id: 'u-1', name: users['u-1'] }],
    createdAt: at(1),
    updatedAt: at(1),
    mine: false,
  },
  {
    id: 'c2',
    author: { id: 'u-1', name: users['u-1'] },
    body: 'Đã kiểm lại đơn giá theo báo giá BG-2026-000088.',
    mentions: [],
    createdAt: at(5),
    updatedAt: at(5),
    mine: true,
  },
  {
    id: 'c1',
    author: { id: 'u-2', name: users['u-2'] },
    body: 'Nhờ chị xem lại chiết khấu dòng 3.',
    mentions: [],
    createdAt: at(26),
    updatedAt: at(26),
    mine: false,
  },
];
const system = { type: 'system', id: null, name: null };
const activity = [
  {
    id: 'a1',
    occurredAt: at(2),
    action: 'record.update',
    actor: { type: 'user', id: 'u-2', name: users['u-2'] },
    onBehalfOf: null,
    reason: null,
    changes: {
      fields: {
        deliveryDate: { from: '2026-11-26', to: '2026-11-28' },
        salary: 'hidden',
      },
    },
  },
  ...[3, 4, 5].map((hours) => ({
    id: `s${hours}`,
    occurredAt: at(hours),
    action: 'record.update',
    actor: system,
    onBehalfOf: null,
    reason: null,
    changes: { fields: { stock: { from: 10 + hours, to: 9 + hours } } },
  })),
  {
    id: 'a6',
    occurredAt: at(30),
    action: 'record.create',
    actor: { type: 'user', id: 'u-1', name: users['u-1'] },
    onBehalfOf: null,
    reason: null,
    changes: null,
    cause: {
      type: 'quotes',
      id: 'q1',
      number: 'BG-2026-000088',
      forbidden: false,
    },
  },
];
const progress = [
  {
    runId: 'run1',
    round: 1,
    flowTitle: 'Duyệt đơn bán hàng',
    flowVersion: 1,
    status: 'pending',
    submitter: { id: 'u-1', name: users['u-1'] },
    submittedAt: at(3),
    endedAt: null,
    currentLevel: 0,
    levels: [
      {
        index: 0,
        key: 'manager',
        title: 'Trưởng phòng kinh doanh',
        status: 'active',
        skipReason: null,
        pass: 1,
        groups: [
          {
            index: 0,
            title: null,
            mode: 'one',
            quorum: null,
            status: 'open',
            members: [{ id: 'u-2', name: users['u-2'] }],
          },
        ],
        tasks: [
          {
            taskId: 't1',
            pass: 1,
            assignee: { id: 'u-2', name: users['u-2'] },
            kind: 'original',
            parentId: null,
            addedBy: null,
            delegatedFrom: null,
            status: 'pending',
            auto: null,
            comment: null,
            dueAt: null,
            decidedAt: null,
            createdAt: at(3),
          },
        ],
      },
    ],
  },
];
const task = {
  taskId: 't1',
  runId: 'run1',
  type: 'orders',
  typeTitle: 'fixtureOrders.title',
  round: 1,
  submitter: { id: 'u-1', name: users['u-1'] },
  submittedAt: at(3),
  delegatedFrom: null,
  addedBy: null,
  decidedAt: null,
  recordId: 'r1',
  number: 'DBH-2026-000123',
  kind: 'original',
  status: 'pending',
  comment: null,
  dueAt: null,
  level: {
    index: 0,
    title: 'Trưởng phòng kinh doanh',
    returnTo: 'submitter',
    allowAdd: false,
    allowTransfer: false,
  },
  actions: { approve: true, reject: true },
  returnTargets: [],
  document: null,
};

const json = (body: unknown, status = 200) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
function answer(method: string, path: string): Response | null {
  const record = 'documents/orders/records/r1';
  if (method === 'GET' && path === `${record}/page`)
    return json({ data: bundle });
  if (method === 'GET' && path === `${record}/comments`)
    return json({ data: { items: comments, nextCursor: null } });
  if (method === 'POST' && path === `${record}/comments`)
    return json(
      {
        data: {
          id: `c${Date.now()}`,
          author: { id: 'u-1', name: users['u-1'] },
          body: 'Đã nhận.',
          mentions: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          mine: true,
        },
      },
      201,
    );
  if (method === 'GET' && path === `${record}/activity`)
    return json({ data: { items: activity, nextCursor: null } });
  if (method === 'GET' && path === `${record}/attachments`)
    return json({
      data: {
        items: [
          {
            id: '6f1c2a5e-1111-4a3b-9c2d-000000000001',
            filename: 'hop-dong-khung-2026-ban-ky.pdf',
            ext: 'pdf',
            mimeType: 'application/pdf',
            size: 482_133,
            uploadedBy: { id: 'u-1', name: users['u-1'] },
            createdAt: at(28),
            contentUrl: '#',
          },
        ],
      },
    });
  if (method === 'GET' && path === 'documents/orders/records/r1/ownerOptions')
    return json({
      data: Object.entries(users).map(([id, name]) => ({ id, name })),
      meta: { hiddenMatches: false },
    });
  if (method === 'GET' && path === 'documents/orders/records/r1/mentionOptions')
    return json({
      data: {
        people: Object.entries(users).map(([id, name]) => ({ id, name })),
        hiddenMatches: false,
      },
    });
  if (method === 'GET' && path === 'approvals/documents/orders/r1/progress')
    return json({ data: progress });
  if (method === 'GET' && path === 'approvals/tasks/t1')
    return json({ data: task });
  if (path.startsWith('documents/orders/')) return json(null, 204);
  return null;
}
const realFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  const path = url.pathname.replace(/^.*?\/api\//, '');
  return Promise.resolve(answer(request.method, path) ?? realFetch(request));
};

document.documentElement.dataset.theme = 'default';
initializeTheme(
  resolveAppBase(),
  themePresets.map((preset) => preset.id),
);
focusPanelsOpenedByTouch();
const runtime = await resolveAppRuntime({
  ...appRuntime,
  routes: () => [
    ...createApplicationRoutes(),
    defineAppRoutes([
      {
        authz: 'skip',
        auth: 'required',
        breadcrumb: { title: 'fixtureOrders.title' },
        componentLoader: () => import('./record-page-orders'),
        name: 'fixtureOrders',
        path: '/fixture/orders/:id',
      },
    ]),
  ],
});
for (const [locale, copy] of [
  [
    'vi-VN',
    {
      title: 'Đơn bán hàng',
      quote: 'Báo giá',
      contract: 'Hợp đồng',
      delivery: 'Phiếu giao hàng',
    },
  ],
  [
    'en-US',
    {
      title: 'Sales order',
      quote: 'Quotation',
      contract: 'Contract',
      delivery: 'Delivery note',
    },
  ],
] as const)
  runtime.i18n.i18n.addResourceBundle(
    locale,
    'erp2',
    { fixtureOrders: copy },
    true,
    true,
  );
const app = createApp(runtime);
await app.start();
createRoot(document.getElementById('root')!).render(
  <AppClientRoot app={app} />,
);
