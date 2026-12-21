// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import { leaf, nextDay } from './manufacturing-costing-cases.js';
import {
  orderOf,
  shop,
  transferRows,
  worldFor,
} from './manufacturing-material-world.js';
import { strangerOf } from './purchasing-cases.js';

/**
 * Sản xuất đợt 6 through the real routes (the list "nối sau commit" of dot-6-gia-thanh-ky.md, point 6): the papers and the costing are made
 * and approved with the document routes, the costing runs with `POST /manufacturing/costings/:id/run`, and the books come from the posting
 * path (`posting.post`, balanced). The figures of every case are in `manufacturing-costing-tt99.test.ts` and its sisters.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worldOf = worldFor('vn_tt99_2025');
const rows = (list: readonly Row[]) => list.map((values) => ({ values }));

test('overview and defaults, then the costing: run, approve (the books balance, 154 ends empty, the excess loss is in 632), cancel (reversed)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const stock152 = await leaf(app, '152');
  const s = await shop(app, w, {
    extra: 25,
    accounts: { source: stock152, wip: stock152, fg: await leaf(app, '155') },
  });
  // A bill with a loss norm of 10 %.
  const head = await orderOf(app, s.order);
  await connectionOf(app)
    .query.updateTable('boms')
    .set({ processLossPercentage: 10 })
    .where('id', '=', String(head.bomId))
    .execute();

  // What the order's overview says before anything is issued: both materials still to issue, none short.
  const overview = await call(
    w.admin,
    `/manufacturing/workOrders/${s.order}/overview`,
  );
  expect(overview.status).toBe(200);
  const body = overview.body.data as unknown as {
    materials: { pending: number; short: number; onHand: number }[];
    shortages: unknown[];
    left: number;
  };
  expect(body.materials.map((row) => [row.pending, row.onHand])).toEqual([
    [4, 100],
    [6, 100],
  ]);
  expect(body.shortages).toEqual([]);
  expect(body.left).toBe(20);

  // The issue, from the defaults the route gives.
  const defaults = async (kind: string, qty?: number) =>
    (
      await call(
        w.admin,
        `/manufacturing/workOrders/${s.order}/paperDefaults?kind=${kind}${qty ? `&qty=${qty}` : ''}`,
      )
    ).body.data as unknown as { values: Row; rows: Row[] };
  const transfer = await defaults('transfer');
  expect(transfer.rows.map((row) => Number(row.qty))).toEqual([4, 6]);
  const issued = await call(
    w.admin,
    '/documents/manufactureTransfer/records',
    send({
      sources: [{ type: 'workOrder', id: s.order }],
      values: { workOrderId: s.order },
      lines: { items: rows(transferRows(s, [4, 6])) },
    }),
  );
  expect(issued.status).toBe(201);
  expect(
    (await step(w.admin, 'manufactureTransfer', issued.body.data!.id, 'submit'))
      .status,
  ).toBe(200);

  // The entry of 20 with a loss of 5 (norm 10 % of 20 is 2, so 3 are excess), on its own day.
  const day = nextDay();
  const entry = await defaults('entry', 20);
  expect(entry.rows.length).toBe(2);
  const made = await call(
    w.admin,
    '/documents/manufactureEntry/records',
    send({
      sources: [{ type: 'workOrder', id: s.order }],
      values: { ...entry.values, processLossQty: 5, postingDate: day },
      lines: { items: rows(entry.rows) },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(
    (await step(w.admin, 'manufactureEntry', made.body.data!.id, 'submit'))
      .status,
  ).toBe(200);

  // The costing of that day.
  const created = await call(
    w.admin,
    '/documents/productionCosting/records',
    send({ values: { periodFrom: day, periodTo: day, postingDate: day } }),
  );
  expect({ status: created.status, error: created.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = created.body.data!.id;
  const ran = await call(
    w.admin,
    `/manufacturing/costings/${id}/run`,
    send({}),
  );
  expect({ status: ran.status, error: ran.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(ran.body.data).toEqual({ lines: 1 });
  const approved = await step(w.admin, 'productionCosting', id, 'submit');
  expect({ status: approved.status, error: approved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });

  const knex = await connectionOf(app).client<import('knex').Knex>();
  const books = async () =>
    (await knex('gl_entries').where({ voucher_no: id })) as {
      account: string;
      debit: number;
      credit: number;
      is_cancelled: boolean | number;
    }[];
  const posted = await books();
  const sum = (key: 'debit' | 'credit') =>
    posted
      .filter((row) => !row.is_cancelled)
      .reduce((all, row) => all + Number(row[key]), 0);
  expect(posted.length).toBeGreaterThan(0);
  expect(sum('debit')).toBe(sum('credit'));
  const to632 = posted
    .filter((row) => row.account === `${''}` || true)
    .reduce(
      (all, row) => ({
        ...all,
        [row.account]:
          (all[row.account] ?? 0) + Number(row.debit) - Number(row.credit),
      }),
      {} as Record<string, number>,
    );
  expect(to632[await leaf(app, '632')]).toBe(1500);
  expect(
    (await knex('production_costings').where({ id }).first('posting_status'))
      .posting_status,
  ).toBe('posted');

  // The books of the costing: the cost card (S37-DN) and the ledgers (S36-DN) read what the run and the approval wrote.
  const booksReply = await call(w.admin, `/manufacturing/costings/${id}/books`);
  expect(booksReply.status).toBe(200);
  const cardBooks = booksReply.body.data as unknown as {
    framework: string;
    cards: {
      opening: { total: number; material: number; labor: number; overhead: number };
      incurred: { total: number; material: number; labor: number; overhead: number };
      cost: { total: number; material: number; labor: number; overhead: number };
      ending: { total: number; material: number; labor: number; overhead: number };
    }[];
    accounts: { number: string }[];
  };
  expect(cardBooks.framework).toBe('tt99');
  expect(cardBooks.accounts.map((one) => one.number)).toEqual(['621', '622', '627', '154']);
  expect(cardBooks.cards.length).toBe(1);
  const card = cardBooks.cards[0];
  // Row 3 is row 1 + row 2 - row 4 in every column, and the columns add up to the total.
  for (const key of ['total', 'material', 'labor', 'overhead'] as const)
    expect(card.cost[key]).toBeCloseTo(card.opening[key] + card.incurred[key] - card.ending[key], 6);
  expect(card.incurred.material + card.incurred.labor + card.incurred.overhead).toBeCloseTo(card.incurred.total, 6);
  const ledgerReply = await call(w.admin, `/manufacturing/costings/${id}/books/ledger?account=154`);
  expect(ledgerReply.status).toBe(200);
  const ledger = ledgerReply.body.data as unknown as {
    opening: number;
    debit: number;
    credit: number;
    closing: number;
    lines: { debit: number; credit: number; parts: Record<string, number> }[];
    columns: { key: string }[];
  };
  // 154 is left with the work in progress at the end; each debit is in one column of the form.
  expect(ledger.closing).toBeCloseTo(card.ending.total, 4);
  expect(ledger.opening + ledger.debit - ledger.credit).toBeCloseTo(ledger.closing, 6);
  for (const line of ledger.lines.filter((one) => one.debit > 0))
    expect(Object.values(line.parts).reduce((all, value) => all + value, 0)).toBeCloseTo(line.debit, 6);
  expect((await call(w.admin, `/manufacturing/costings/${id}/books/ledger?account=999`)).status).not.toBe(200);
  for (const path of ['books/cards.xlsx', 'books/ledger.xlsx?account=621']) {
    const file = await w.admin.fetch(`/manufacturing/costings/${id}/${path}`);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toContain('spreadsheetml');
    expect((await file.arrayBuffer()).byteLength).toBeGreaterThan(1000);
  }
  const outsider = await strangerOf(testApp, w);
  expect((await call(outsider, `/manufacturing/costings/${id}/books`)).status).toBeGreaterThanOrEqual(403);
  expect((await anonymous(testApp, `/manufacturing/costings/${id}/books`)).status).toBe(401);

  // The entry of a period an approved costing covers is not cancelled: the costing goes first (dot-6, "Nối sau commit", 3).
  const blocked = await step(w.admin, 'manufactureEntry', made.body.data!.id, 'cancel');
  expect({ status: blocked.status, reason: blocked.body.error?.reason }).toEqual({
    status: 400,
    reason: 'ACCOUNTING_MFG_COSTING_PERIOD_COSTED',
  });

  // Cancelled, the books are reversed; the same period can be costed again.
  expect((await step(w.admin, 'productionCosting', id, 'cancel')).status).toBe(
    200,
  );
  expect(
    (await step(w.admin, 'manufactureEntry', made.body.data!.id, 'cancel')).status,
  ).toBe(200);
  const after = await books();
  const live = after.filter((row) => !row.is_cancelled);
  expect(
    live.reduce((all, row) => all + Number(row.debit) - Number(row.credit), 0),
  ).toBe(0);
});

test('the routes: 401 without a session, 403 without the right; the marks of the fixed overhead are read and written by the item and audited', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  expect(
    (await anonymous(testApp, '/manufacturing/fixedOverheads')).status,
  ).toBe(401);
  expect(
    (await anonymous(testApp, '/manufacturing/costings/x/run', send({})))
      .status,
  ).toBe(401);
  const stranger = await strangerOf(testApp, w);
  expect((await call(stranger, '/manufacturing/fixedOverheads')).status).toBe(
    403,
  );
  expect(
    (
      await call(
        stranger,
        '/manufacturing/fixedOverheads',
        send({ accounts: [], costCenters: [] }, 'PUT'),
      )
    ).status,
  ).toBe(403);
  expect(
    (await call(stranger, '/manufacturing/costings/x/run', send({}))).status,
  ).toBe(404);

  const account = await leaf(app, '627');
  const saved = await call(
    w.admin,
    '/manufacturing/fixedOverheads',
    send({ accounts: [account, account], costCenters: [] }, 'PUT'),
  );
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const read = await call(w.admin, '/manufacturing/fixedOverheads');
  const { view, ...marks } = read.body.data as {
    view: {
      accounts: { id: string; fixed: boolean; number: string }[];
      costCenters: unknown[];
    };
  };
  expect(marks).toEqual({ accounts: [account], costCenters: [] });
  // The screen's list: the detail accounts of the family with the marked one on, and no amount before any costing was run.
  const listed = view.accounts.find((one) => one.id === account);
  expect(listed).toMatchObject({ fixed: true });
  expect(listed?.number.startsWith('627')).toBe(true);
  expect(view.accounts.every((one) => one.number.startsWith('627'))).toBe(true);
  const audit = await connectionOf(app)
    .query.selectFrom('auditEvents')
    .select(['action'])
    .where('action', '=', 'manufacturing.fixedOverheadsUpdate')
    .execute<Row>();
  expect(audit.length).toBeGreaterThan(0);
  await call(
    w.admin,
    '/manufacturing/fixedOverheads',
    send({ accounts: [], costCenters: [] }, 'PUT'),
  );
});
