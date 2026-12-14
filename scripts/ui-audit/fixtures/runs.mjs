// The run endpoints' answers for the Lượt chạy screens, in the shapes of server/approval/runs.ts. The dev data has no waiting or
// stuck run, so runs-shots.mjs and `run.mjs --fixture runs` answer these three routes from here; everything else is the real server.
// The diagram has a Điều kiện (three ranges of "Tổng thanh toán") of which the run took the last, so the folded "2 nhánh khác" shows.
const ago = (hours) => new Date(Date.now() - hours * 3_600_000).toISOString();
const person = (id, name, delegatedFrom = null) => ({
  id,
  name,
  delegatedFrom,
});
const maker = { id: 'u-maker', name: 'Nguyễn Thị Lan' };
const row = (n, over) => ({
  id: `run-${n}`,
  type: 'purchaseInvoice',
  recordId: `rec-${n}`,
  number: `HDM-2026-${String(300 + n).padStart(5, '0')}`,
  status: 'running',
  submitter: maker,
  submittedAt: ago(30 + n),
  endedAt: null,
  active: [],
  waitingSince: ago(26 + n),
  overdueSince: null,
  stuck: null,
  ...over,
});
const waitingRows = [
  row(1, {
    active: [
      {
        index: 1,
        title: 'Kế toán trưởng',
        people: [person('u1', 'Trần Văn Hùng')],
      },
      {
        index: 2,
        title: 'Giám đốc tài chính',
        people: [person('u2', 'Lê Minh Châu')],
      },
    ],
  }),
  row(2, {
    active: [
      {
        index: 1,
        title: 'Trưởng phòng',
        people: [person('u3', 'Phạm Quốc Bảo', 'u9')],
      },
    ],
  }),
  row(3, {
    active: [
      { index: 2, title: 'Giám đốc', people: [person('u4', 'Vũ Thanh Hà')] },
    ],
    waitingSince: ago(90),
  }),
];
const stuckRows = [
  row(4, {
    active: [
      {
        index: 1,
        title: 'Kế toán trưởng',
        people: [person('u5', 'Đặng Văn Long')],
      },
    ],
    overdueSince: ago(50),
    stuck: {
      code: 'overdue',
      level: 1,
      title: 'Kế toán trưởng',
      since: ago(98),
    },
  }),
  row(5, {
    active: [{ index: 1, title: 'Kế toán trưởng', people: [] }],
    stuck: {
      code: 'locked',
      level: 1,
      title: 'Kế toán trưởng',
      since: ago(74),
    },
  }),
  row(6, {
    active: [{ index: 3, title: 'Giám đốc', people: [] }],
    stuck: { code: 'nobody', level: 3, title: 'Giám đốc', since: ago(120) },
  }),
];
const doneRow = row(7, {
  status: 'approved',
  endedAt: ago(5),
  waitingSince: null,
});
const counts = {
  waiting: 6,
  stuck: 3,
  stuckCapped: false,
  failed: 0,
  hint: {
    code: 'locked',
    title: 'Kế toán trưởng',
    count: 2,
    of: 3,
    type: 'purchaseInvoice',
  },
};
const step = (id, next, title, extra = {}) => ({
  id,
  kind: 'step',
  next,
  title,
  who: [{ kind: 'user', userIds: ['u1'] }],
  decide: 'one',
  whenEmpty: 'error',
  remindAfterHours: null,
  dueAfterHours: null,
  onOverdue: 'none',
  returnTo: 'submitter',
  resubmit: 'restart',
  allowAdd: false,
  allowTransfer: false,
  ...extra,
});
const graph = {
  schema: 2,
  nodes: [
    { id: 'start', kind: 'start', next: 'c' },
    {
      id: 'c',
      kind: 'condition',
      join: 'cj',
      rule: {
        kind: 'ranges',
        field: 'total',
        bounds: [10_000_000, 20_000_000],
        empty: 'b1',
      },
      branches: [
        { key: 'b1', active: true, next: 'sx' },
        { key: 'b2', active: true, next: 'sy' },
        { key: 'b3', active: true, next: 's0' },
      ],
    },
    step('sx', 'cj', 'Trưởng đơn vị'),
    step('sy', 'cj', 'Kế toán viên'),
    step('s0', 'p', 'Trưởng phòng'),
    {
      id: 'p',
      kind: 'parallel',
      join: 'pj',
      whenAllEmpty: 'error',
      branches: [
        { key: 'a', active: true, next: 'sa' },
        { key: 'b', active: true, next: 'sb' },
      ],
    },
    step('sa', 'pj', 'Kế toán trưởng'),
    step('sb', 'pj', 'Giám đốc tài chính'),
    { id: 'pj', kind: 'join', of: 'p', next: 's3' },
    step('s3', 'cj', 'Giám đốc'),
    { id: 'cj', kind: 'join', of: 'c', next: 'end' },
    { id: 'end', kind: 'end' },
  ],
};
const level = (index, node, title, status, after, people) => ({
  index,
  node,
  after,
  title,
  status,
  skipReason: null,
  returnTo: 'submitter',
  returnStep: null,
  resubmit: 'restart',
  people,
});
const who = (id, name, status, decidedAt = null) => ({
  id,
  name,
  status,
  decidedAt,
  dueAt: null,
  createdAt: ago(40),
  delegatedFrom: null,
});
const detailOf = (run, levels) => ({
  run,
  flow: { id: 'flow-1', title: 'Hoá đơn mua hàng', version: 4 },
  graph,
  route: {
    nodes: ['start', 'c', 's0', 'p', 'sa', 'sb', 'pj', 's3', 'cj', 'end'],
    choices: {},
    values: {},
  },
  levels,
  amount: { field: 'total', title: 'Tổng thanh toán', value: 48_500_000 },
});
const details = {
  'run-1': detailOf(waitingRows[0], [
    level(
      0,
      's0',
      'Trưởng phòng',
      'passed',
      [],
      [who('u0', 'Ngô Thị Mai', 'approved', ago(28))],
    ),
    level(
      1,
      'sa',
      'Kế toán trưởng',
      'active',
      [0],
      [who('u1', 'Trần Văn Hùng', 'pending')],
    ),
    level(
      2,
      'sb',
      'Giám đốc tài chính',
      'active',
      [0],
      [who('u2', 'Lê Minh Châu', 'pending')],
    ),
    level(3, 's3', 'Giám đốc', 'waiting', [1, 2], []),
  ]),
  'run-4': detailOf(stuckRows[0], [
    level(
      0,
      's0',
      'Trưởng phòng',
      'passed',
      [],
      [who('u0', 'Ngô Thị Mai', 'approved', ago(100))],
    ),
    level(
      1,
      'sa',
      'Kế toán trưởng',
      'active',
      [0],
      [{ ...who('u5', 'Đặng Văn Long', 'pending'), dueAt: ago(50) }],
    ),
    level(
      2,
      'sb',
      'Giám đốc tài chính',
      'passed',
      [0],
      [who('u2', 'Lê Minh Châu', 'approved', ago(90))],
    ),
    level(3, 's3', 'Giám đốc', 'waiting', [1, 2], []),
  ]),
  'run-7': detailOf(doneRow, [
    level(
      0,
      's0',
      'Trưởng phòng',
      'passed',
      [],
      [who('u0', 'Ngô Thị Mai', 'approved', ago(28))],
    ),
    level(
      1,
      'sa',
      'Kế toán trưởng',
      'passed',
      [0],
      [who('u1', 'Trần Văn Hùng', 'approved', ago(20))],
    ),
    level(
      2,
      'sb',
      'Giám đốc tài chính',
      'passed',
      [0],
      [who('u2', 'Lê Minh Châu', 'approved', ago(18))],
    ),
    level(
      3,
      's3',
      'Giám đốc',
      'passed',
      [1, 2],
      [who('u4', 'Vũ Thanh Hà', 'approved', ago(5))],
    ),
  ]),
};
details['run-1'].graph = graph;

const json = (route, data) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ data }),
  });

export async function installRunsMocks(page, { locked = true } = {}) {
  // "Hỏi AI" asks agents/models for a chat model; an empty list is an application without one.
  await page.route('**/api/agents/models**', (r) => json(r, []));
  await page.route('**/api/process/runs/counts**', (r) => json(r, counts));
  await page.route(/\/api\/process\/runs\?/, (r) => {
    const view =
      new URL(r.request().url()).searchParams.get('view') ?? 'waiting';
    const items =
      view === 'stuck'
        ? stuckRows
        : view === 'done'
          ? [doneRow]
          : view === 'failed'
            ? []
            : view === 'all'
              ? [...waitingRows, ...stuckRows, doneRow]
              : [...waitingRows, ...stuckRows];
    return json(r, { items, nextCursor: null });
  });
  await page.route(/\/api\/process\/runs\/(?!counts)[^/?]+$/, (r) => {
    const id = r.request().url().split('/').pop();
    return json(r, details[id] ?? details['run-1']);
  });
  // The record's own process view (follow-up actions, history): the fixture records exist nowhere, so it answers empty.
  await page.route(/\/api\/process\/types\/[^/]+\/runs\/[^/?]+$/, (r) =>
    json(r, { status: 'running', history: [], followUps: [], progress: [] }),
  );
  await page.route('**/api/approvals/admin/lockedApprovers**', (r) =>
    json(
      r,
      locked
        ? [{ userId: 'u5', name: 'Đặng Văn Long', steps: 3, tasks: 4 }]
        : [],
    ),
  );
  await page.route('**/api/approvals/admin/replaceApprover/preview**', (r) =>
    json(r, {
      steps: [
        {
          type: 'purchaseInvoice',
          flowId: 'flow-1',
          node: 'sa',
          title: 'Kế toán trưởng',
        },
        {
          type: 'salesInvoice',
          flowId: 'flow-2',
          node: 's1',
          title: 'Kế toán trưởng',
        },
        {
          type: 'expenseClaim',
          flowId: 'flow-3',
          node: 's2',
          title: 'Duyệt chi',
        },
      ],
      tasks: 4,
      taskTypes: ['purchaseInvoice', 'salesInvoice'],
      peers: [
        { id: 'u2', name: 'Lê Minh Châu' },
        { id: 'u1', name: 'Trần Văn Hùng' },
      ],
    }),
  );
}
