// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { expect } from 'vitest';

import { companyToday } from '../../server/accounting/company-today.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { withItemCode } from './item-code';

/**
 * The server side of the home page of 2026-12-13 (`storage/ui-workflow/vong-3/trang-chu/brief-dung.md`, đợt 1):
 * `homeSummary?detail=true` with the module, group and urgency of each kind of work and the new kinds `returned` and
 * `assigned`, `approvals` with who sent them and what they add up to, "Tạo nhanh" and the welcome of a new person.
 * Three profiles: a chief accountant (money and every list), a clerk (only own sales invoices, no money) and a keeper
 * (Kho and Bán hàng only). Each sees only the keys its roles open and counts only the records in its scope.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});
const PASSWORD = 'Member-test-123!';
const TODAY = companyToday();
type Session = Awaited<ReturnType<typeof signIn>>;
type Row = Record<string, any>;

const send = (body: unknown) => ({
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    origin: 'http://localhost',
    'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
  },
  body: JSON.stringify(body),
});

async function data<T = any>(
  session: Session,
  url: string,
  init?: Parameters<Session['fetch']>[1],
): Promise<T> {
  const response = await session.fetch(url, init);
  const body = (await response.json()) as { data?: T; error?: unknown };
  if (response.status >= 300)
    throw new Error(`${url}: ${response.status} ${JSON.stringify(body.error)}`);
  return body.data as T;
}

const grant = (
  resource: { type: string; id: string },
  actions: readonly (readonly [string, string | null])[],
) => ({
  resource,
  actions: actions.map(([action, scope]) => ({
    action,
    policy: {
      type: 'composite',
      scopes: scope ? { records: scope } : {},
    },
  })),
});

/** Milliseconds one answer took, noted for the report. */
const timings: Record<string, number> = {};
async function timed<T>(name: string, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await run();
  } finally {
    timings[name] = Math.round(performance.now() - start);
  }
}

test('three profiles see their own keys and only the records in their scope', async ({
  app,
  testApp,
  request,
}) => {
  // 401 for each route without a session.
  for (const path of [
    '/accounting/homeSummary?detail=true',
    '/accounting/homeFinance',
    '/accounting/homeQuickCreate',
    '/accounting/homeWelcome',
  ])
    expect((await request(path)).status).toBe(401);

  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const connection = (app as Application).container
    .resolve(databaseManagerToken)
    .connection();
  for (const table of ['fiscalYears', 'costCenters', 'accounts'])
    await connection.query.deleteFrom(table).allowAllRows().execute();
  await connection.query
    .updateTable('companies')
    .set({ chartOfAccounts: null, costCenter: null, roundOffCostCenter: null })
    .where('id', '=', 'main')
    .execute();
  await data(
    admin,
    '/erp/setup',
    send({
      companyName: 'Công ty Thử',
      chart: 'vn_tt133_2016',
      fiscalYearStart: `${TODAY.slice(0, 4)}-01-01`,
    }),
  );

  const ids: Record<string, string> = {};
  const names: Record<string, string> = {};
  for (const name of ['chief', 'clerk', 'keeper', 'nobody']) {
    const username = `${name}${randomUUID().replaceAll('-', '').slice(0, 6)}`;
    ids[name] = (
      await data<{ id: string }>(
        admin,
        '/users',
        send({
          name: `Người ${name}`,
          username,
          email: `${username}@example.test`,
          password: PASSWORD,
        }),
      )
    ).id;
    names[name] = username;
  }
  const authz = app.container.resolve(authorizationToken);
  const sets: Record<string, unknown[]> = {
    homeChief: [
      ...[
        'salesInvoice',
        'purchaseInvoice',
        'paymentEntry',
        'journalEntry',
      ].map((type) =>
        grant({ type: 'composite', id: `doc.${type}` }, [
          ['view', 'erp.all'],
          ['create', null],
        ]),
      ),
      {
        resource: { type: 'settings', id: 'accounting.reports' },
        actions: [{ action: 'view' }],
      },
    ],
    homeClerk: [
      grant({ type: 'composite', id: 'doc.salesInvoice' }, [
        ['view', 'erp.personal'],
        ['create', null],
        ['update', 'erp.personal'],
        // The clerk prices their own invoices: without this the server drops the rate (money rights per side).
        ['group.price.view', null],
        ['group.price.edit', null],
      ]),
    ],
    homeKeeper: [
      grant({ type: 'composite', id: 'doc.salesInvoice' }, [
        ['view', 'erp.all'],
      ]),
      grant({ type: 'composite', id: 'doc.customer' }, [['view', 'erp.all']]),
      grant({ type: 'composite', id: 'doc.item' }, [['view', 'erp.all']]),
    ],
  };
  for (const [key, grants] of Object.entries(sets))
    await authz.permissionSets.create({ key, grants: grants as never });
  for (const [set, name] of [
    ['homeChief', 'chief'],
    ['homeClerk', 'clerk'],
    ['homeKeeper', 'keeper'],
  ] as const)
    await authz.permissionSets.assign({
      permissionSet: set,
      subject: { type: 'user', id: ids[name]! },
    });
  const session = (name: string) =>
    signIn(testApp, { username: names[name]!, password: PASSWORD });
  const chief = await session('chief');
  const clerk = await session('clerk');
  const keeper = await session('keeper');
  const nobody = await session('nobody');

  // Two draft sales invoices: the admin's and the clerk's own.
  const customer = (
    await data<{ id: string }>(
      admin,
      '/documents/customer/records',
      send({ values: { name: 'Khách A' } }),
    )
  ).id;
  const uom = (
    await data<{ id: string }>(
      admin,
      '/documents/uom/records',
      send({ values: { name: 'Cái thử' } }),
    )
  ).id;
  const itemGroup = (
    await data<{ id: string }>(
      admin,
      '/documents/itemGroup/records',
      send({ values: { name: 'Nhóm thử' } }),
    )
  ).id;
  const item = (
    await data<{ id: string }>(
      admin,
      '/documents/item/records',
      send({
        values: { name: 'Hàng thử', uom, itemGroup },
        ...withItemCode('item'),
      }),
    )
  ).id;
  const draft = async (who: Session): Promise<string> =>
    (
      await data<{ id: string }>(
        who,
        '/documents/salesInvoice/records',
        send({
          values: {
            customer,
            postingDate: TODAY,
            dueDate: TODAY,
            setPostingTime: true,
          },
          lines: {
            items: [{ values: { itemCode: item, qty: 1, rate: 1_000_000 } }],
          },
        }),
      )
    ).id;
  const adminDraft = await draft(admin);
  const clerkDraft = await draft(clerk);

  // ---- the chief: every key its roles open, every record --------------------------------------------------------------
  const chiefSummary = await timed('homeSummary chief', () =>
    data<Row>(chief, '/accounting/homeSummary?detail=true'),
  );
  expect(chiefSummary.draftSales).toMatchObject({
    count: 2,
    module: 'sales',
    group: 'open',
    urgency: 'low',
  });
  expect(chiefSummary).not.toHaveProperty('draftVouchers');
  expect((await chief.fetch('/accounting/homeFinance')).status).toBe(200);

  // ---- the clerk: own records only ---------------------------------------------------------------------------
  const clerkSummary = await timed('homeSummary clerk', () =>
    data<Row>(clerk, '/accounting/homeSummary?detail=true'),
  );
  expect(clerkSummary.draftSales).toMatchObject({ count: 1 });
  for (const key of ['draftPurchase', 'draftVouchers', 'overduePurchase'])
    expect(clerkSummary).not.toHaveProperty(key);
  expect((await clerk.fetch('/accounting/homeFinance')).status).toBe(403);

  // ---- the keeper: sales and stock lists only ---------------------------------------------------------------------------
  const keeperSummary = await data<Row>(
    keeper,
    '/accounting/homeSummary?detail=true',
  );
  expect(keeperSummary.draftSales).toMatchObject({ count: 2 });
  expect(Object.keys(keeperSummary).sort()).toEqual(
    ['currency', 'draftSales', 'focus', 'groups', 'order'].sort(),
  );
  expect((await keeper.fetch('/accounting/homeFinance')).status).toBe(403);
  // A person with no role: nothing at all, an empty answer rather than an error.
  const nobodySummary = await data<Row>(
    nobody,
    '/accounting/homeSummary?detail=true',
  );
  expect(nobodySummary.order).toEqual([]);
  expect(nobodySummary.focus).toBeNull();

  // ---- work given to a person: only on records of types they may view ---------------------------------------------------
  const now = new Date();
  const todo = (allocatedTo: string, type: string, id: string, due: string) =>
    connection.query
      .insertInto('todos')
      .values({
        id: randomUUID(),
        status: 'open',
        priority: 'medium',
        dueDate: due,
        description: 'Việc thử',
        referenceType: type,
        referenceName: id,
        allocatedTo,
        assignedBy: ids.chief!,
        createdAt: now,
        updatedAt: now,
      })
      .execute();
  await todo(ids.keeper!, 'salesInvoice', adminDraft, TODAY);
  await todo(ids.keeper!, 'purchaseInvoice', randomUUID(), TODAY);
  await todo(ids.chief!, 'purchaseInvoice', randomUUID(), '2000-01-01');
  const keeperAssigned = (
    await data<Row>(keeper, '/accounting/homeSummary?detail=true')
  ).assigned;
  // The purchase invoice is not a type the keeper may view, so only the sales one counts.
  expect(keeperAssigned).toMatchObject({
    count: 1,
    module: 'sales',
    group: 'waiting',
    urgency: 'high',
    dueToday: 1,
    overdue: 0,
  });
  // The keeper's roles do not show the selling price, so the work is counted without its money.
  expect(keeperAssigned).not.toHaveProperty('amount');
  const chiefAssigned = (
    await data<Row>(chief, '/accounting/homeSummary?detail=true')
  ).assigned;
  expect(chiefAssigned).toMatchObject({
    count: 1,
    overdue: 1,
    urgency: 'high',
  });
  expect(clerkSummary).not.toHaveProperty('assigned');

  // ---- documents sent back: the owner's own, with who sent them back and why -----------------------------------------
  const runId = randomUUID();
  await connection.query
    .insertInto('approvalRuns')
    .values({
      id: runId,
      type: 'salesInvoice',
      recordId: clerkDraft,
      round: 1,
      state: JSON.stringify({ levels: [] }),
      status: 'returned',
      submitterId: ids.clerk!,
      submittedAt: new Date(now.getTime() - 3600_000),
      endedAt: now,
    })
    .execute();
  await connection.query
    .insertInto('approvalTasks')
    .values({
      id: randomUUID(),
      runId,
      type: 'salesInvoice',
      recordId: clerkDraft,
      level: 0,
      pass: 1,
      assigneeId: ids.chief!,
      kind: 'original',
      status: 'rejected',
      comment: 'Sai thuế suất',
      decidedAt: now,
      createdAt: new Date(now.getTime() - 1800_000),
    })
    .execute();
  await connection.query
    .updateTable('salesInvoices')
    .set({ status: 'returned' })
    .where('id', '=', clerkDraft)
    .execute();
  const returned = await timed('homeSummary clerk returned', () =>
    data<Row>(clerk, '/accounting/homeSummary?detail=true'),
  );
  expect(returned.returned).toMatchObject({
    count: 1,
    module: 'sales',
    group: 'waiting',
    urgency: 'high',
  });
  expect(returned.returned.amount).toBeGreaterThan(0);
  // The most urgent kind is the card "làm trước" and the groups do not repeat it.
  expect(returned.focus.key).toBe('returned');
  expect(returned.focus.returnedBy).toMatchObject({
    type: 'salesInvoice',
    recordId: clerkDraft,
    reason: 'Sai thuế suất',
    by: { id: ids.chief, name: 'Người chief' },
  });
  expect(Object.values(returned.groups).flat()).not.toContain('returned');
  // Not the clerk's, not in the keeper's or the chief's answer: owner only.
  expect(
    await data<Row>(chief, '/accounting/homeSummary?detail=true'),
  ).not.toHaveProperty('returned');

  // ---- approvals waiting for the chief: who sent them, how much ----------------------------------------------------------
  const second = randomUUID();
  await connection.query
    .insertInto('approvalRuns')
    .values({
      id: second,
      type: 'salesInvoice',
      recordId: adminDraft,
      round: 1,
      state: JSON.stringify({ levels: [] }),
      status: 'running',
      submitterId: ids.clerk!,
      submittedAt: now,
    })
    .execute();
  await connection.query
    .insertInto('approvalTasks')
    .values({
      id: randomUUID(),
      runId: second,
      type: 'salesInvoice',
      recordId: adminDraft,
      level: 0,
      pass: 1,
      assigneeId: ids.chief!,
      kind: 'original',
      status: 'pending',
      createdAt: now,
    })
    .execute();
  const waiting = await timed('homeSummary chief approvals', () =>
    data<Row>(chief, '/accounting/homeSummary?detail=true'),
  );
  expect(waiting.approvals).toMatchObject({
    count: 1,
    module: 'sales',
    group: 'waiting',
    urgency: 'high',
    submitterCount: 1,
    submitters: [{ id: ids.clerk, name: 'Người clerk', initials: 'NC' }],
  });
  expect(waiting.approvals.amount).toBeGreaterThan(0);
  expect(waiting.order[0]).toBe('approvals');
  expect(waiting.focus.key).toBe('approvals');

  // ---- "Tạo nhanh": what the person wrote, within what they may create ---------------------------------------------------
  const quick = async (who: Session, name: string) =>
    timed(`homeQuickCreate ${name}`, () =>
      data<Row[]>(who, '/accounting/homeQuickCreate'),
    );
  const clerkQuick = await quick(clerk, 'clerk');
  expect(clerkQuick).toEqual([
    expect.objectContaining({
      type: 'salesInvoice',
      module: 'sales',
      recent: 1,
    }),
  ]);
  // The chief wrote nothing: the first kinds they may create, `recent` 0, no more than three.
  const chiefQuick = await quick(chief, 'chief');
  expect(chiefQuick.length).toBeGreaterThan(0);
  expect(chiefQuick.length).toBeLessThanOrEqual(3);
  expect(chiefQuick.every((entry) => entry.recent === 0)).toBe(true);
  // Nothing to create: nothing offered.
  expect(await quick(keeper, 'keeper')).toEqual([]);
  expect(await quick(nobody, 'nobody')).toEqual([]);

  // ---- the welcome: unit, head and the records each module opens ---------------------------------------------------------
  const unit = `home${randomUUID().replaceAll('-', '').slice(0, 6)}`;
  expect(
    (
      await admin.fetch(
        '/org/units',
        send({ id: unit, title: 'Phòng Kinh doanh', headId: ids.chief }),
      )
    ).status,
  ).toBe(201);
  expect(
    (
      await admin.fetch(
        `/org/units/${unit}/members`,
        send({ userIds: [ids.keeper, ids.chief], primary: true }),
      )
    ).status,
  ).toBe(200);
  const keeperWelcome = await timed('homeWelcome keeper', () =>
    data<Row>(keeper, '/accounting/homeWelcome'),
  );
  expect(keeperWelcome.unit).toMatchObject({
    id: unit,
    title: 'Phòng Kinh doanh',
    isHead: false,
    head: { id: ids.chief, name: 'Người chief' },
  });
  const modules = Object.fromEntries(
    keeperWelcome.modules.map((entry: Row) => [entry.module, entry.pages]),
  );
  expect(Object.keys(modules).sort()).toEqual(['sales', 'stock']);
  const pageOf = (module: string, type: string) =>
    modules[module].find((page: Row) => page.type === type);
  expect(pageOf('sales', 'salesInvoice')).toMatchObject({ count: 2 });
  expect(pageOf('sales', 'customer')).toMatchObject({ count: 1 });
  expect(pageOf('stock', 'item')).toMatchObject({ count: 1 });
  for (const entry of keeperWelcome.modules)
    expect(entry.pages.length).toBeLessThanOrEqual(4);
  // The same type counted in the scope of the person: the clerk sees only their own invoice.
  const clerkWelcome = await data<Row>(clerk, '/accounting/homeWelcome');
  expect(clerkWelcome.unit).toBeNull();
  expect(
    clerkWelcome.modules
      .find((entry: Row) => entry.module === 'sales')
      .pages.find((page: Row) => page.type === 'salesInvoice').count,
  ).toBe(1);
  // The head of the unit has no head above in this unit.
  const chiefWelcome = await data<Row>(chief, '/accounting/homeWelcome');
  expect(chiefWelcome.unit).toMatchObject({ isHead: true, head: null });
  // No role at all: no module.
  expect((await data<Row>(nobody, '/accounting/homeWelcome')).modules).toEqual(
    [],
  );

  // Dev data, small: the times are for the report, not a bar (the budget is 150 ms a block on the build).
  console.info('home timings (ms)', JSON.stringify(timings));
});
