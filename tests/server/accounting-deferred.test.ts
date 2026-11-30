// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';

import {
  anonymous,
  call,
  connectionOf,
  create,
  glOf,
  linesOf,
  reasonOf,
  row,
  send,
  step,
  test,
  world,
  YEAR,
  type Reply,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B19 (docs/design/accounting-fields/gd3-ngan-sach-phan-bo.md 3; ERPNext accounts/deferred_revenue.py): a deferred row of an invoice books to
 * the holding account (3387, 242), a Process Deferred Accounting moves it to income or expense month by month, a cancelled run reverses
 * what it booked, and nothing is booked twice. The tests run in order on one database; each makes its own invoices and leaves them
 * cancelled when it books the same month again.
 */
const LAST = YEAR - 1;

interface Deferred {
  revenue: string;
  expense: string;
  /** An item that is a service of 12 months, deferred revenue and expense. */
  service: string;
}
let made: Promise<Deferred> | undefined;

function deferred(w: World): Promise<Deferred> {
  made ??= (async () => {
    const make = (name: string, number: string, parent: string) =>
      create(w.admin, 'account', {
        name,
        accountNumber: number,
        parentAccount: w.acc[parent],
      });
    const revenue = await make('Doanh thu chờ phân bổ', '3387', '2');
    const expense = await make('Chi phí chờ phân bổ', '242', '11');
    const mark = randomUUID().slice(0, 6);
    const uom = await create(w.admin, 'uom', { name: `Gói ${mark}` });
    const group = await create(w.admin, 'itemGroup', {
      name: `Dịch vụ ${mark}`,
    });
    const service = await create(w.admin, 'item', {
      name: `Dịch vụ năm ${mark}`,
      uom,
      itemGroup: group,
      itemType: 'service',
      enableDeferredRevenue: true,
      noOfMonths: 12,
      enableDeferredExpense: true,
      noOfMonthsExp: 12,
    });
    return { revenue, expense, service };
  })();
  return made;
}

const settings = (w: World, body: Record<string, unknown>) =>
  call(w.admin, '/accounting/settings', send(body, 'PUT'));
const companyBody = (w: World, body: Record<string, unknown>) =>
  call(w.admin, '/accounting/company', send(body, 'PUT'));

interface RowSpec {
  amount: number;
  start?: string;
  end?: string;
  stop?: string;
  item?: string;
  flag?: boolean;
  account?: string | null;
}
const itemRow = (
  w: World,
  d: Deferred,
  kind: 'sales' | 'purchase',
  spec: RowSpec,
) => ({
  values: {
    itemCode: spec.item ?? w.item,
    qty: 1,
    rate: spec.amount,
    ...(kind === 'sales'
      ? { enableDeferredRevenue: spec.flag ?? true }
      : { enableDeferredExpense: spec.flag ?? true }),
    ...(spec.start ? { serviceStartDate: spec.start } : {}),
    ...(spec.end ? { serviceEndDate: spec.end } : {}),
    ...(spec.stop ? { serviceStopDate: spec.stop } : {}),
    ...(spec.account === undefined
      ? {}
      : kind === 'sales'
        ? { deferredRevenueAccount: spec.account }
        : { deferredExpenseAccount: spec.account }),
  },
});

const draft = (
  w: World,
  d: Deferred,
  kind: 'sales' | 'purchase',
  posting: string,
  spec: RowSpec,
): Promise<Reply> =>
  call(
    w.admin,
    `/documents/${kind === 'sales' ? 'salesInvoice' : 'purchaseInvoice'}/records`,
    send({
      values: {
        postingDate: posting,
        ...(kind === 'sales'
          ? { customer: w.customer }
          : { supplier: w.supplier }),
      },
      lines: { items: [itemRow(w, d, kind, spec)] },
    }),
  );

async function approved(
  w: World,
  d: Deferred,
  kind: 'sales' | 'purchase',
  posting: string,
  spec: RowSpec,
): Promise<{ id: string }> {
  const type = kind === 'sales' ? 'salesInvoice' : 'purchaseInvoice';
  const saved = await draft(w, d, kind, posting, spec);
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = saved.body.data!.id as string;
  const done = await step(w, type, id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return { id };
}

const lineOf = async (
  app: Parameters<typeof connectionOf>[0],
  table: string,
  id: string,
) => String((await linesOf(app, table, id))[0]!.id);

/** The body of a hand-made run. */
const runBody = (
  type: 'income' | 'expense',
  startDate: string,
  endDate: string,
  extra: Record<string, unknown> = {},
) =>
  send({
    values: { type, startDate, endDate, postingDate: `${YEAR}-01-05`, ...extra },
  });
/**
 * A run made by hand. ERPNext refuses one while the automatic setting is on (process_deferred_accounting.js `validate`), so the
 * setting goes off first; the test of that refusal calls the route itself.
 */
const run = async (
  w: World,
  type: 'income' | 'expense',
  startDate: string,
  endDate: string,
  extra: Record<string, unknown> = {},
) => {
  await settings(w, { automaticallyProcessDeferredAccountingEntry: false });
  return call(
    w.admin,
    '/documents/processDeferredAccounting/records',
    runBody(type, startDate, endDate, extra),
  );
};
const approve = (w: World, id: string) =>
  step(w, 'processDeferredAccounting', id, 'submit');

/** The live ledger rows of an invoice on one account, oldest period first. */
async function booked(
  app: Parameters<typeof connectionOf>[0],
  invoice: string,
  account: string,
  side: 'debit' | 'credit',
) {
  return (await glOf(app, invoice)).filter(
    (entry) =>
      entry.account === account &&
      !entry.isCancelled &&
      Number(entry[side]) > 0 &&
      entry.againstVoucherType === 'processDeferredAccounting',
  );
}
const total = (rows: Row[], side: 'debit' | 'credit') =>
  rows.reduce((sum, entry) => sum + Number(entry[side]), 0);
const balanceOf = async (
  app: Parameters<typeof connectionOf>[0],
  invoice: string,
  account: string,
) => {
  const rows = (await glOf(app, invoice)).filter(
    (entry) => entry.account === account && !entry.isCancelled,
  );
  return rows.reduce(
    (sum, entry) => sum + Number(entry.debit) - Number(entry.credit),
    0,
  );
};

test('a deferred row of an invoice must name its dates and a holding account; the item gives them; dates go when the switch goes', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const reasonOfDraft = async (spec: RowSpec, posting = `${LAST}-01-01`) => {
    const saved = await draft(w, d, 'sales', posting, spec);
    return saved.status === 201 ? 'saved' : reasonOf(saved);
  };
  // No holding account anywhere: the row, the item and the company say nothing.
  expect(
    await reasonOfDraft({
      amount: 1_000_000,
      start: `${LAST}-01-01`,
      end: `${LAST}-12-31`,
    }),
  ).toBe('ACCOUNTING_DEFERRED_ACCOUNT_REQUIRED');
  expect(
    (
      await companyBody(w, {
        defaultDeferredRevenueAccount: d.revenue,
        defaultDeferredExpenseAccount: d.expense,
      })
    ).status,
  ).toBe(200);
  expect(await reasonOfDraft({ amount: 1_000_000 })).toBe(
    'ACCOUNTING_DEFERRED_DATES_REQUIRED',
  );
  expect(
    await reasonOfDraft({
      amount: 1_000_000,
      start: `${LAST}-12-31`,
      end: `${LAST}-01-01`,
    }),
  ).toBe('ACCOUNTING_DEFERRED_START_AFTER_END');
  expect(
    await reasonOfDraft(
      { amount: 1_000_000, start: `${LAST}-01-01`, end: `${LAST}-03-31` },
      `${LAST}-06-01`,
    ),
  ).toBe('ACCOUNTING_DEFERRED_END_BEFORE_POSTING');
  expect(
    await reasonOfDraft({
      amount: 1_000_000,
      start: `${LAST}-01-01`,
      end: `${LAST}-12-31`,
      stop: `${LAST - 1}-12-31`,
    }),
  ).toBe('ACCOUNTING_DEFERRED_STOP_BEFORE_START');
  expect(
    await reasonOfDraft({
      amount: 1_000_000,
      start: `${LAST}-01-01`,
      end: `${LAST}-12-31`,
      stop: `${YEAR}-02-01`,
    }),
  ).toBe('ACCOUNTING_DEFERRED_STOP_AFTER_END');

  // The item switches the row on and gives its dates: start on the posting date, end 12 months later.
  const saved = await draft(w, d, 'sales', `${LAST}-03-15`, {
    amount: 1_200_000,
    item: d.service,
    flag: undefined as never,
  });
  // `flag: undefined` leaves the flag out of the row: the item decides.
  expect(saved.status).toBe(201);
  const stored = (
    await linesOf(app, 'salesInvoiceItems', saved.body.data!.id)
  )[0]!;
  expect(stored.enableDeferredRevenue).toBe(true);
  expect(String(stored.serviceStartDate).slice(0, 10)).toBe(`${LAST}-03-15`);
  expect(String(stored.serviceEndDate).slice(0, 10)).toBe(`${YEAR}-03-15`);
  expect(stored.deferredRevenueAccount).toBe(d.revenue);

  // Switching the row off clears its dates and account.
  const off = await call(
    w.admin,
    `/documents/salesInvoice/records/${saved.body.data!.id}`,
    send(
      {
        lines: {
          items: [
            {
              values: {
                itemCode: d.service,
                qty: 1,
                rate: 1_200_000,
                enableDeferredRevenue: false,
              },
            },
          ],
        },
      },
      'PATCH',
    ),
  );
  expect(off.status).toBe(200);
  const cleared = (
    await linesOf(app, 'salesInvoiceItems', saved.body.data!.id)
  )[0]!;
  expect(cleared.enableDeferredRevenue).toBe(false);
  expect(cleared.serviceStartDate ?? null).toBeNull();
  expect(cleared.serviceEndDate ?? null).toBeNull();
  expect(cleared.deferredRevenueAccount ?? null).toBeNull();
});

test('36,000,000 over a year by Days: twelve entries, the sum complete, 3387 back to zero; running the month again books nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
    amount: 36_000_000,
    start: `${LAST}-01-01`,
    end: `${LAST}-12-31`,
  });
  // At approval the income goes to the holding account, not to income.
  const posted = await glOf(app, sale.id);
  expect(
    posted.filter(
      (entry) =>
        entry.account === d.revenue && Number(entry.credit) === 36_000_000,
    ),
  ).toHaveLength(1);
  expect(posted.filter((entry) => entry.account === w.acc['31'])).toHaveLength(
    0,
  );
  expect(await balanceOf(app, sale.id, d.revenue)).toBe(-36_000_000);

  const january = await run(w, 'income', `${LAST}-01-01`, `${LAST}-01-31`);
  expect(january.status).toBe(201);
  expect((await approve(w, january.body.data!.id)).status).toBe(200);
  const first = await booked(app, sale.id, d.revenue, 'debit');
  expect(first).toHaveLength(1);
  // 31 of 365 days of 36,000,000.
  expect(Number(first[0]!.debit)).toBe(Math.round((36_000_000 * 31) / 365));
  // The same month once more: nothing new.
  const again = await run(w, 'income', `${LAST}-01-01`, `${LAST}-01-31`);
  expect((await approve(w, again.body.data!.id)).status).toBe(200);
  expect(await booked(app, sale.id, d.revenue, 'debit')).toHaveLength(1);

  // The rest of the year in one run: twelve entries in all.
  const rest = await run(w, 'income', `${LAST}-02-01`, `${LAST}-12-31`);
  expect((await approve(w, rest.body.data!.id)).status).toBe(200);
  const all = await booked(app, sale.id, d.revenue, 'debit');
  expect(all).toHaveLength(12);
  expect(total(all, 'debit')).toBe(36_000_000);
  expect(await balanceOf(app, sale.id, d.revenue)).toBe(0);
  const income = (await glOf(app, sale.id)).filter(
    (entry) => entry.account === w.acc['31'] && !entry.isCancelled,
  );
  expect(total(income, 'credit')).toBe(36_000_000);
  // The entries belong to the invoice's row and name the run.
  const markers = await connectionOf(app)
    .query.selectFrom('deferredBookings')
    .selectAll()
    .where('voucherId', '=', sale.id)
    .execute<Row>();
  expect(markers).toHaveLength(12);
  const lineId = await lineOf(app, 'salesInvoiceItems', sale.id);
  expect(markers.every((marker) => marker.lineId === lineId)).toBe(true);
});

test('by Months each month books a twelfth; the purchase side moves 242 to expense', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  expect(
    (await settings(w, { bookDeferredEntriesBasedOn: 'months' })).status,
  ).toBe(200);
  try {
    const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
      amount: 36_000_000,
      start: `${LAST}-01-01`,
      end: `${LAST}-12-31`,
    });
    const made = await run(w, 'income', `${LAST}-01-01`, `${LAST}-12-31`);
    expect((await approve(w, made.body.data!.id)).status).toBe(200);
    const entries = await booked(app, sale.id, d.revenue, 'debit');
    expect(entries.map((entry) => Number(entry.debit))).toEqual(
      Array(12).fill(3_000_000),
    );

    // The purchase of 24,000,000 from 1 March for twelve months: 2,000,000 a month, Nợ expense / Có 242.
    const buy = await approved(w, d, 'purchase', `${LAST}-03-01`, {
      amount: 24_000_000,
      start: `${LAST}-03-01`,
      end: `${YEAR}-02-28`,
    });
    expect(await balanceOf(app, buy.id, d.expense)).toBe(24_000_000);
    const spent = await run(w, 'expense', `${LAST}-03-01`, `${LAST}-12-31`);
    expect((await approve(w, spent.body.data!.id)).status).toBe(200);
    const out = await booked(app, buy.id, d.expense, 'credit');
    expect(out).toHaveLength(10);
    expect(out.every((entry) => Number(entry.credit) === 2_000_000)).toBe(true);
    expect(await balanceOf(app, buy.id, d.expense)).toBe(4_000_000);
    const expenseSide = (await glOf(app, buy.id)).filter(
      (entry) => entry.account === w.acc['41'] && !entry.isCancelled,
    );
    expect(total(expenseSide, 'debit')).toBe(20_000_000);
  } finally {
    await settings(w, { bookDeferredEntriesBasedOn: 'days' });
  }
});

test('a stop date ends the booking there with what is left; it cannot change once set', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
    amount: 12_000_000,
    start: `${LAST}-01-01`,
    end: `${LAST}-12-31`,
  });
  const lineId = await lineOf(app, 'salesInvoiceItems', sale.id);
  const stopAt = (stop: string | null) =>
    call(
      w.admin,
      `/documents/salesInvoice/records/${sale.id}`,
      send(
        {
          lines: { items: [{ values: { id: lineId, serviceStopDate: stop } }] },
        },
        'PATCH',
      ),
    );
  expect(reasonOf(await stopAt(`${YEAR}-01-01`))).toBe(
    'ACCOUNTING_DEFERRED_STOP_AFTER_END',
  );
  expect((await stopAt(`${LAST}-06-30`)).status).toBe(200);
  expect(reasonOf(await stopAt(`${LAST}-07-31`))).toBe(
    'ACCOUNTING_DEFERRED_STOP_CHANGED',
  );
  const made = await run(w, 'income', `${LAST}-01-01`, `${LAST}-12-31`);
  expect((await approve(w, made.body.data!.id)).status).toBe(200);
  const entries = await booked(app, sale.id, d.revenue, 'debit');
  expect(entries).toHaveLength(6);
  expect(total(entries, 'debit')).toBe(12_000_000);
  expect(await balanceOf(app, sale.id, d.revenue)).toBe(0);
  // Reposting an invoice with a deferred row is refused (the entries of the runs would go with it): a change that reposts is not made.
  const header = await row(app, 'salesInvoices', sale.id);
  const root = await connectionOf(app)
    .query.selectFrom('costCenters')
    .select(['id'])
    .where('isGroup', '=', true)
    .executeTakeFirstOrThrow<Row>();
  const other = {
    id: await create(w.admin, 'costCenter', {
      name: `[e2e] Trung tâm ${randomUUID().slice(0, 6)}`,
      parentCostCenter: root.id,
      isGroup: false,
    }),
  };
  void header;
  const edit = await call(
    w.admin,
    `/documents/salesInvoice/records/${sale.id}`,
    send({ values: { costCenter: other.id } }, 'PATCH'),
  );
  expect(reasonOf(edit)).toBe('ACCOUNTING_DEFERRED_REPOST_BLOCKED');
  expect(await booked(app, sale.id, d.revenue, 'debit')).toHaveLength(6);
});

test('frozen books move the entry to the month after the frozen date, the period keeps its own end', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
    amount: 12_000_000,
    start: `${LAST}-01-01`,
    end: `${LAST}-12-31`,
  });
  expect(
    (await companyBody(w, { accountsFrozenTillDate: `${LAST}-03-31` })).status,
  ).toBe(200);
  try {
    const made = await run(w, 'income', `${LAST}-01-01`, `${LAST}-04-30`);
    const done = await approve(w, made.body.data!.id);
    expect({ status: done.status, error: done.body.error }).toEqual({
      status: 200,
      error: undefined,
    });
    const entries = await booked(app, sale.id, d.revenue, 'debit');
    expect(entries).toHaveLength(4);
    // January to March go to 30 April; April, which is after the frozen date, to its own end (also 30 April).
    expect(
      entries.map((entry) => String(entry.postingDate).slice(0, 10)),
    ).toEqual(Array(4).fill(`${LAST}-04-30`));
    const markers = await connectionOf(app)
      .query.selectFrom('deferredBookings')
      .select(['periodEnd'])
      .where('voucherId', '=', sale.id)
      .orderBy('periodEnd')
      .execute<Row>();
    expect(
      markers.map((marker) => String(marker.periodEnd).slice(0, 10)),
    ).toEqual([
      `${LAST}-01-31`,
      `${LAST}-02-28`,
      `${LAST}-03-31`,
      `${LAST}-04-30`,
    ]);
  } finally {
    await companyBody(w, { accountsFrozenTillDate: null });
  }
});

test('cancelling a run reverses what it booked and frees the periods; cancelling the invoice reverses the rest', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
    amount: 12_000_000,
    start: `${LAST}-01-01`,
    end: `${LAST}-12-31`,
  });
  const made = await run(w, 'income', `${LAST}-01-01`, `${LAST}-06-30`);
  expect((await approve(w, made.body.data!.id)).status).toBe(200);
  expect(await booked(app, sale.id, d.revenue, 'debit')).toHaveLength(6);
  const cancelled = await step(
    w,
    'processDeferredAccounting',
    made.body.data!.id,
    'cancel',
  );
  expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(await booked(app, sale.id, d.revenue, 'debit')).toHaveLength(0);
  expect(await balanceOf(app, sale.id, d.revenue)).toBe(-12_000_000);
  expect(
    await connectionOf(app)
      .query.selectFrom('deferredBookings')
      .select(['id'])
      .where('voucherId', '=', sale.id)
      .execute(),
  ).toHaveLength(0);
  // The periods can be booked again.
  const again = await run(w, 'income', `${LAST}-01-01`, `${LAST}-03-31`);
  expect((await approve(w, again.body.data!.id)).status).toBe(200);
  expect(await booked(app, sale.id, d.revenue, 'debit')).toHaveLength(3);
  // Cancelling the invoice reverses every live entry it has, the runs' too (ERPNext: the entries are the invoice's).
  const gone = await step(w, 'salesInvoice', sale.id, 'cancel');
  expect({ status: gone.status, error: gone.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(await balanceOf(app, sale.id, d.revenue)).toBe(0);
  expect(await balanceOf(app, sale.id, w.acc['31']!)).toBe(0);
});

test('booking through a journal entry makes one journal for each period, approved when the setting says so', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  expect(
    (
      await settings(w, {
        bookDeferredEntriesViaJournalEntry: true,
        submitJournalEntries: true,
      })
    ).status,
  ).toBe(200);
  try {
    const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
      amount: 12_000_000,
      start: `${LAST}-01-01`,
      end: `${LAST}-12-31`,
    });
    const made = await run(w, 'income', `${LAST}-01-01`, `${LAST}-03-31`);
    expect((await approve(w, made.body.data!.id)).status).toBe(200);
    const journals = await connectionOf(app)
      .query.selectFrom('journalEntries')
      .selectAll()
      .where('processDeferredAccounting', '=', made.body.data!.id)
      .execute<Row>();
    expect(journals).toHaveLength(3);
    expect(
      journals.every((journal) => journal.voucherType === 'deferredRevenue'),
    ).toBe(true);
    expect(journals.every((journal) => journal.status === 'approved')).toBe(
      true,
    );
    // The ledger rows are the journals', not the invoice's.
    expect(await booked(app, sale.id, d.revenue, 'debit')).toHaveLength(0);
    const markers = await connectionOf(app)
      .query.selectFrom('deferredBookings')
      .selectAll()
      .where('voucherId', '=', sale.id)
      .execute<Row>();
    expect(markers).toHaveLength(3);
    expect(
      markers.every(
        (marker) => marker.mode === 'journal' && marker.journalEntryId,
      ),
    ).toBe(true);
    // The amount already booked counts the journals: the next run starts in April.
    const next = await run(w, 'income', `${LAST}-01-01`, `${LAST}-04-30`);
    expect((await approve(w, next.body.data!.id)).status).toBe(200);
    expect(
      await connectionOf(app)
        .query.selectFrom('journalEntries')
        .select(['id'])
        .where('processDeferredAccounting', '=', next.body.data!.id)
        .execute(),
    ).toHaveLength(1);
  } finally {
    await settings(w, {
      bookDeferredEntriesViaJournalEntry: false,
      submitJournalEntries: false,
    });
  }
});

test('the hourly job makes one run for each month that ended, catches up, and does nothing twice', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-06-01`, {
    amount: 6_000_000,
    start: `${LAST}-06-01`,
    end: `${LAST}-11-30`,
  });
  const { runDeferredJob } =
    await import('../../server/accounting/deferred-auto.js');
  const { deferredBookingToken } =
    await import('../../server/accounting/deferred-booking.js');
  const { documentServiceToken } =
    await import('../../server/documents/service.js');
  const { authorizationToken } =
    await import('@nocobase/app-plugin-authorization/server');
  const callerFor = (userId: string) => ({
    authz: app.container
      .resolve(authorizationToken)
      .for({ principal: { type: 'user' as const, id: userId } }),
    userId,
  });
  // The first person of the application is the administrator.
  const owner = String(
    (
      await connectionOf(app)
        .query.selectFrom('user')
        .select(['id'])
        .orderBy('createdAt')
        .executeTakeFirstOrThrow<Row>()
    ).id,
  );
  await connectionOf(app)
    .query.updateTable('companies')
    .set({ updatedById: owner })
    .allowAllRows()
    .execute();
  const deps = {
    database: () => connectionOf(app),
    documents: () => app.container.resolve(documentServiceToken),
    booking: () => app.container.resolve(deferredBookingToken),
    callerFor,
  };
  // Off: nothing.
  expect(
    (await settings(w, { automaticallyProcessDeferredAccountingEntry: false }))
      .status,
  ).toBe(200);
  expect(await runDeferredJob(deps)).toEqual({
    claimed: 0,
    booked: 0,
    failed: 0,
  });
  expect(
    (await settings(w, { automaticallyProcessDeferredAccountingEntry: true }))
      .status,
  ).toBe(200);
  // A tick makes at most twelve months of each type: the months since the oldest row take a few ticks.
  const first = await runDeferredJob(deps);
  for (let tick = 0; tick < 6; tick += 1)
    if (!(await runDeferredJob(deps)).claimed) break;
  expect(
    (
      await connectionOf(app)
        .query.selectFrom('deferredRuns')
        .select(['lockKey', 'notes'])
        .where('status', '=', 'failed')
        .limit(3)
        .execute<Row>()
    ).map((failed) => `${failed.lockKey}: ${failed.notes}`),
  ).toEqual([]);
  expect(first.failed).toBe(0);
  expect(first.claimed).toBeGreaterThan(0);
  const entries = await booked(app, sale.id, d.revenue, 'debit');
  expect(entries).toHaveLength(6);
  expect(total(entries, 'debit')).toBe(6_000_000);
  // A second tick finds every month settled.
  expect((await runDeferredJob(deps)).claimed).toBe(0);
  expect(await booked(app, sale.id, d.revenue, 'debit')).toHaveLength(6);
});

test('who may read and run what: anonymous 401, a person with no role 403, the administrator 200; the sweep needs a key', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-02-01`, {
    amount: 3_000_000,
    start: `${LAST}-02-01`,
    end: `${LAST}-04-30`,
  });
  const urls = [
    '/accounting/deferredRuns',
    `/accounting/deferredSchedule?voucherType=salesInvoice&voucherId=${sale.id}`,
  ];
  for (const url of urls) {
    const nobody = await anonymous(testApp, url);
    expect(nobody.status).toBe(401);
    expect((await call(w.stranger, url)).status).toBe(403);
    expect((await call(w.admin, url)).status).toBe(200);
  }
  const schedule = await call(w.admin, urls[1]!);
  expect(schedule.body.data.rows).toHaveLength(1);
  expect(schedule.body.data.rows[0]).toMatchObject({
    total: 3_000_000,
    booked: 0,
    remaining: 3_000_000,
  });
  const bare = await call(w.admin, '/accounting/deferredRuns/sweep', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: '{}',
  });
  expect(reasonOf(bare)).toBe('OPERATION_KEY_REQUIRED');
  expect(
    (await call(w.stranger, '/accounting/deferredRuns/sweep', send({}))).status,
  ).toBe(403);
  const key = send({});
  const first = await call(w.admin, '/accounting/deferredRuns/sweep', key);
  expect(first.status).toBe(200);
  const replay = await call(w.admin, '/accounting/deferredRuns/sweep', key);
  expect(replay.status).toBe(200);
  expect(replay.body.data).toEqual(first.body.data);
  const runs = await call(w.admin, '/accounting/deferredRuns?limit=5');
  expect(runs.body.data.length).toBeGreaterThan(0);
});

test('two runs approved at the same moment book each period of each row once (two processes on PostgreSQL wait on the invoice lock)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
    amount: 6_000_000,
    start: `${LAST}-01-01`,
    end: `${LAST}-06-30`,
  });
  const a = await run(w, 'income', `${LAST}-01-01`, `${LAST}-06-30`);
  const b = await run(w, 'income', `${LAST}-01-01`, `${LAST}-06-30`);
  const both = await Promise.all([
    approve(w, a.body.data!.id),
    approve(w, b.body.data!.id),
  ]);
  expect(both.map((reply) => reply.status)).toEqual([200, 200]);
  const entries = await booked(app, sale.id, d.revenue, 'debit');
  expect(entries).toHaveLength(6);
  expect(total(entries, 'debit')).toBe(6_000_000);
  expect(await balanceOf(app, sale.id, d.revenue)).toBe(0);
  const markers = await connectionOf(app)
    .query.selectFrom('deferredBookings')
    .select(['periodEnd'])
    .where('voucherId', '=', sale.id)
    .execute<Row>();
  expect(new Set(markers.map((marker) => String(marker.periodEnd))).size).toBe(
    6,
  );
  expect(markers).toHaveLength(6);
});

test('the schedule plans the periods still to come and the run lists what it booked (U-B19)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  const sale = await approved(w, d, 'sales', `${LAST}-01-01`, {
    amount: 36_000_000,
    start: `${LAST}-01-01`,
    end: `${LAST}-12-31`,
  });
  const url = `/accounting/deferredSchedule?voucherType=salesInvoice&voucherId=${sale.id}`;
  // Nothing booked yet: twelve periods are planned, and together they are the whole row.
  const before = (await call(w.admin, url)).body.data.rows[0];
  expect(before.periods).toHaveLength(0);
  expect(before.planned).toHaveLength(12);
  expect(before.planned[0]).toMatchObject({
    periodStart: `${LAST}-01-01`,
    periodEnd: `${LAST}-01-31`,
    amount: Math.round((36_000_000 * 31) / 365),
  });
  expect(
    before.planned.reduce((sum: number, one: Row) => sum + Number(one.amount), 0),
  ).toBe(36_000_000);

  const january = await run(w, 'income', `${LAST}-01-01`, `${LAST}-01-31`);
  expect((await approve(w, january.body.data!.id)).status).toBe(200);
  const after = (await call(w.admin, url)).body.data.rows[0];
  expect(after.periods).toHaveLength(1);
  // The planned periods are the eleven left, and what is booked plus what is planned is still the whole row.
  expect(after.planned).toHaveLength(11);
  expect(after.planned[0].periodStart).toBe(`${LAST}-02-01`);
  expect(
    after.booked +
      after.planned.reduce((sum: number, one: Row) => sum + Number(one.amount), 0),
  ).toBe(36_000_000);

  // The run, found by its document, lists the period it booked with the invoice's number and the row's item.
  const runs = await call(
    w.admin,
    `/accounting/deferredRuns?processId=${january.body.data!.id}`,
  );
  expect(runs.body.data).toHaveLength(1);
  const detail = await call(
    w.admin,
    `/accounting/deferredRuns/${january.body.data!.id}`,
  );
  expect(detail.status).toBe(200);
  expect(detail.body.data.bookings).toHaveLength(1);
  expect(detail.body.data.bookings[0]).toMatchObject({
    voucherType: 'salesInvoice',
    voucherId: sale.id,
    periodStart: `${LAST}-01-01`,
    periodEnd: `${LAST}-01-31`,
    amount: Math.round((36_000_000 * 31) / 365),
  });
  expect(detail.body.data.bookings[0].voucherNumber).toBeTruthy();
});

test('a run cannot be made or approved by hand while the automatic setting is on (process_deferred_accounting.js validate)', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const d = await deferred(w);
  await approved(w, d, 'sales', `${LAST}-01-01`, {
    amount: 12_000_000,
    start: `${LAST}-01-01`,
    end: `${LAST}-12-31`,
  });
  try {
    expect(
      (await settings(w, { automaticallyProcessDeferredAccountingEntry: true }))
        .status,
    ).toBe(200);
    const refused = await call(
      w.admin,
      '/documents/processDeferredAccounting/records',
      runBody('income', `${LAST}-01-01`, `${LAST}-03-31`),
    );
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(refused.body)).toContain(
      'ACCOUNTING_DEFERRED_PROCESS_MANUAL',
    );
    // A draft made while it was off is refused at approval once it is on again.
    const draft = await run(w, 'income', `${LAST}-01-01`, `${LAST}-03-31`);
    expect(draft.status).toBe(201);
    await settings(w, { automaticallyProcessDeferredAccountingEntry: true });
    const approval = await approve(w, draft.body.data!.id);
    expect(approval.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(approval.body)).toContain(
      'ACCOUNTING_DEFERRED_PROCESS_MANUAL',
    );
  } finally {
    await settings(w, { automaticallyProcessDeferredAccountingEntry: true });
  }
});
