// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { expect, vi } from 'vitest';

import {
  anonymous,
  call,
  connectionOf,
  create,
  glOf,
  knexOf,
  linesOf,
  reasonOf,
  row,
  send,
  step,
  test,
  world,
  YEAR,
  TODAY,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B20-2 (docs/design/accounting-fields/gd3-tai-san.md 3.2, 3.3, 4, 11; ERPNext asset_depreciation_schedule, asset_shift_allocation,
 * assets/doctype/asset/depreciation.py, journal_entry/services/asset_service.py): the schedule that follows the card, the entry that
 * books a row, what cancelling it gives back, the daily job (once, from two processes, a crashed claim taken again, a closed period
 * skipped, a failure marked and told), the shift allocation and the permissions. The tests run in order on one database.
 */
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const LAST = YEAR - 1;

interface Assets {
  category: string;
  item: string;
  hall: string;
  cost: string;
  accumulated: string;
  expense: string;
  book: Record<string, unknown>;
}
let made: Promise<Assets> | undefined;

const save = (w: World, type: string, body: Record<string, unknown>) =>
  call(w.admin, `/documents/${type}/records`, send(body));

function setup(w: World, app: Parameters<typeof connectionOf>[0]): Promise<Assets> {
  made ??= (async () => {
    const mark = randomUUID().slice(0, 6);
    const accumulated = await create(w.admin, 'account', {
      name: `Hao mòn lũy kế ${mark}`,
      accountNumber: `122${mark.slice(0, 2)}`,
      parentAccount: w.acc['12'],
      accountType: 'accumulatedDepreciation',
    });
    const expense = w.acc['42']!;
    const book = {
      depreciationMethod: 'straightLine',
      totalNumberOfDepreciations: 60,
      frequencyOfDepreciation: 1,
      salvageValuePercentage: 10,
    };
    const category = await create(
      w.admin,
      'assetCategory',
      { name: `Máy móc ${mark}` },
      {
        lines: {
          financeBooks: [{ values: book }],
          accounts: [
            {
              values: {
                fixedAssetAccount: w.acc['121'],
                accumulatedDepreciationAccount: accumulated,
                depreciationExpenseAccount: expense,
              },
            },
          ],
        },
      },
    );
    const uom = await create(w.admin, 'uom', { name: `Chiếc ${mark}` });
    const group = await create(w.admin, 'itemGroup', { name: `TSCĐ ${mark}` });
    const item = await create(w.admin, 'item', {
      name: `Máy cắt ${mark}`,
      uom,
      itemGroup: group,
      itemType: 'service',
      isFixedAsset: true,
      assetCategory: category,
    });
    const db = connectionOf(app);
    const root = await db.query
      .selectFrom('locations')
      .select(['id'])
      .where('parentLocation', 'is', null)
      .executeTakeFirstOrThrow<Row>();
    const hall = await create(w.admin, 'location', {
      name: `Xưởng ${mark}`,
      parentLocation: root.id,
    });
    const costRoot = await db.query
      .selectFrom('costCenters')
      .select(['id'])
      .where('isGroup', '=', true)
      .executeTakeFirstOrThrow<Row>();
    const cost = await create(w.admin, 'costCenter', {
      name: `[e2e] Trung tâm khấu hao ${mark}`,
      parentCostCenter: costRoot.id,
      isGroup: false,
    });
    return { category, item, hall, cost, accumulated, expense, book };
  })();
  return made;
}

/** A card of 100,000,000, salvage 10,000,000, 60 periods from the end of March of last year: 1,500,000 a period. */
const card = (
  a: Assets,
  values: Record<string, unknown> = {},
  book: Record<string, unknown> = {},
): {
  values: Record<string, unknown>;
  lines: { financeBooks: { values: Record<string, unknown> }[] };
} => ({
  values: {
    assetName: 'Máy cắt CNC',
    itemCode: a.item,
    location: a.hall,
    costCenter: a.cost,
    purchaseDate: `${LAST}-03-01`,
    availableForUseDate: `${LAST}-03-01`,
    netPurchaseAmount: 100_000_000,
    calculateDepreciation: true,
    ...values,
  },
  lines: {
    financeBooks: [
      {
        values: {
          ...a.book,
          depreciationStartDate: `${LAST}-03-31`,
          expectedValueAfterUsefulLife: 10_000_000,
          ...book,
        },
      },
    ],
  },
});

async function approvedCard(
  w: World,
  a: Assets,
  values: Record<string, unknown> = {},
  book: Record<string, unknown> = {},
): Promise<string> {
  const saved = await save(w, 'asset', card(a, values, book));
  expect(saved.status).toBe(201);
  const id = saved.body.data!.id as string;
  const done = await step(w, 'asset', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return id;
}

const schedule = async (app: Parameters<typeof connectionOf>[0], asset: string) => {
  const heads = await connectionOf(app)
    .query.selectFrom('assetDepreciationSchedules')
    .selectAll()
    .where('asset', '=', asset)
    .orderBy('createdAt')
    .execute<Row>();
  const out: (Row & { rows: Row[] })[] = [];
  for (const head of heads)
    out.push({
      ...head,
      rows: await linesOf(app, 'depreciationScheduleRows', head.id),
    });
  return out;
};
const liveRows = async (app: Parameters<typeof connectionOf>[0], asset: string) => {
  const live = (await schedule(app, asset)).filter((item) => item.status !== 'cancelled');
  expect(live).toHaveLength(1);
  return live[0]!.rows;
};
const money = (value: unknown): number => Number(value);

const manager = async (app: Parameters<typeof connectionOf>[0]) => {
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
  return owner;
};

async function deps(app: Parameters<typeof connectionOf>[0], extra: Record<string, unknown> = {}) {
  const { documentServiceToken } = await import('../../server/documents/service.js');
  return {
    database: () => connectionOf(app),
    documents: () => app.container.resolve(documentServiceToken),
    callerFor: (userId: string) => ({
      authz: app.container
        .resolve(authorizationToken)
        .for({ principal: { type: 'user' as const, id: userId } }),
      userId,
    }),
    ...extra,
  };
}

test('a draft card has a schedule that follows its saves; approving makes it the live one', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const saved = await save(w, 'asset', card(a));
  expect(saved.status).toBe(201);
  const id = saved.body.data!.id as string;
  // Nothing is stored before the first save after the creation, but the screen can ask for what the schedule would be.
  const preview = await call(w.admin, `/accounting/assetSchedule?asset=${id}`);
  expect(preview.status).toBe(200);
  const view = preview.body.data.schedules as Row[];
  expect(view).toHaveLength(1);
  expect(view[0]).toMatchObject({ preview: true, id: null, status: 'draft' });
  expect(view[0]!.rows).toHaveLength(60);
  expect(view[0]!.rows[0]).toMatchObject({
    scheduleDate: `${LAST}-03-31`,
    depreciationAmount: 1_500_000,
    accumulatedDepreciationAmount: 1_500_000,
  });
  // A save makes the stored draft schedule (`on_update`); a change of the book makes it again.
  expect(
    (
      await call(
        w.admin,
        `/documents/asset/records/${id}`,
        send({ values: { assetName: 'Máy cắt CNC 2' } }, 'PATCH'),
      )
    ).status,
  ).toBe(200);
  let stored = await schedule(app, id);
  expect(stored).toHaveLength(1);
  expect(stored[0]).toMatchObject({ status: 'draft', depreciationMethod: 'straightLine' });
  expect(stored[0]!.rows).toHaveLength(60);
  const edited = await call(
    w.admin,
    `/documents/asset/records/${id}`,
    send(
      {
        values: {},
        lines: {
          financeBooks: [
            {
              values: { ...a.book, totalNumberOfDepreciations: 12, depreciationStartDate: `${LAST}-03-31`, expectedValueAfterUsefulLife: 10_000_000 },
            },
          ],
        },
      },
      'PATCH',
    ),
  );
  expect({ status: edited.status, error: edited.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  stored = await schedule(app, id);
  expect(stored.filter((item) => item.status !== 'cancelled')).toHaveLength(1);
  expect(stored[0]!.rows).toHaveLength(12);
  expect(money(stored[0]!.rows[0]!.depreciationAmount)).toBe(7_500_000);
  // The schedule is not a thing a person makes: it has no route of its own to create it.
  const done = await step(w, 'asset', id, 'submit');
  expect(done.status).toBe(200);
  stored = await schedule(app, id);
  expect(stored).toHaveLength(1);
  expect(stored[0]!.status).toBe('active');
  expect(String((await row(app, 'assets', id)).nextDepreciationDate).slice(0, 10)).toBe(
    `${LAST}-03-31`,
  );
  // An active schedule cannot be typed over, and is not typed at all unless the method is Manual.
  const typed = await call(
    w.admin,
    `/accounting/assetSchedule/${stored[0]!.id}/rows`,
    send({ rows: [{ scheduleDate: `${LAST}-04-30`, depreciationAmount: 1 }] }, 'PUT'),
  );
  expect(reasonOf(typed)).toBe('ACCOUNTING_ASSET_SCHEDULE_NOT_DRAFT');
});

test('booking a row by hand: the entry, the card, and what cancelling it gives back', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedCard(w, a);
  const rows = await liveRows(app, id);
  expect(rows).toHaveLength(60);
  const first = rows[0]!;
  const init = send({ rowId: first.id });
  const booked = await call(w.admin, `/accounting/assets/${id}/bookDepreciation`, init);
  expect({ status: booked.status, error: booked.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(booked.body.data.booked).toHaveLength(1);
  const entryId = booked.body.data.booked[0].journalEntry as string;
  const entry = await row(app, 'journalEntries', entryId);
  expect(entry).toMatchObject({ voucherType: 'depreciationEntry', status: 'approved' });
  expect(String(entry.postingDate).slice(0, 10)).toBe(`${LAST}-03-31`);
  // Nợ chi phí khấu hao, Có hao mòn luỹ kế, on the cost centre of the card, naming the card.
  const lines = await linesOf(app, 'journalEntryAccounts', entryId);
  expect(lines).toHaveLength(2);
  const debit = lines.find((line) => money(line.debit) > 0)!;
  const credit = lines.find((line) => money(line.credit) > 0)!;
  expect(debit).toMatchObject({ account: a.expense, costCenter: a.cost, referenceType: 'asset', referenceName: id });
  expect(money(debit.debit)).toBe(1_500_000);
  expect(credit).toMatchObject({ account: a.accumulated, costCenter: a.cost, referenceType: 'asset', referenceName: id });
  expect(money(credit.credit)).toBe(1_500_000);
  // The ledger has the two lines of the entry.
  const gl = await glOf(app, entryId);
  expect(gl).toHaveLength(2);
  expect(gl.reduce((sum, line) => sum + money(line.debit) - money(line.credit), 0)).toBe(0);
  // The row is linked, the value of the card and of the book went down, the status moved on.
  expect((await liveRows(app, id))[0]!.journalEntry).toBe(entryId);
  const after = await row(app, 'assets', id);
  expect(money(after.valueAfterDepreciation)).toBe(98_500_000);
  expect(after.assetStatus).toBe('partiallyDepreciated');
  expect(after.deprEntryPostingStatus).toBe('successful');
  const bookRow = (await linesOf(app, 'assetFinanceBooks', id))[0]!;
  expect(money(bookRow.valueAfterDepreciation)).toBe(98_500_000);
  expect(Number(bookRow.totalNumberOfBookedDepreciations)).toBe(1);
  expect(String(after.nextDepreciationDate).slice(0, 10)).toBe(`${LAST}-04-30`);
  // The same key again answers the first result and books nothing; a new key for the same row finds nothing due.
  const again = await call(w.admin, `/accounting/assets/${id}/bookDepreciation`, init);
  expect(again.status).toBe(200);
  expect(again.body.data.booked[0].journalEntry).toBe(entryId);
  const other = await call(
    w.admin,
    `/accounting/assets/${id}/bookDepreciation`,
    send({ rowId: first.id }),
  );
  expect(other.body.data).toEqual({ booked: [], skipped: 0 });
  expect(
    await connectionOf(app)
      .query.selectFrom('journalEntryAccounts')
      .select(['documentId'])
      .where('referenceName', '=', id)
      .execute<Row>(),
  ).toHaveLength(2);

  // Cancelling the entry: the row is free again, the value is back, the job's record of the row is gone.
  const cancelled = await step(w, 'journalEntry', entryId, 'cancel');
  expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await liveRows(app, id))[0]!.journalEntry).toBeNull();
  const back = await row(app, 'assets', id);
  expect(money(back.valueAfterDepreciation)).toBe(100_000_000);
  expect(back.assetStatus).toBe('submitted');
  expect(Number((await linesOf(app, 'assetFinanceBooks', id))[0]!.totalNumberOfBookedDepreciations)).toBe(0);
  expect(
    await connectionOf(app)
      .query.selectFrom('depreciationRuns')
      .select(['id'])
      .where('rowId', '=', first.id)
      .execute<Row>(),
  ).toHaveLength(0);
  // The row can be booked again.
  const second = await call(w.admin, `/accounting/assets/${id}/bookDepreciation`, send({ rowId: first.id }));
  expect(second.body.data.booked).toHaveLength(1);
  expect(second.body.data.booked[0].journalEntry).not.toBe(entryId);
});

test('only a depreciation entry may use a depreciation account, and its expense account must be an expense', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const made = await save(w, 'journalEntry', {
    values: { voucherType: 'journalEntry', postingDate: TODAY },
    lines: {
      accounts: [
        { values: { account: a.expense, debit: 1000, costCenter: a.cost } },
        { values: { account: a.accumulated, credit: 1000, costCenter: a.cost } },
      ],
    },
  });
  const reason =
    made.status === 201
      ? reasonOf(await step(w, 'journalEntry', made.body.data.id, 'submit'))
      : reasonOf(made);
  expect(reason).toBe('ACCOUNTING_ASSET_DEPR_ENTRY_TYPE');
});

test('the daily job books every row due once, and a second run books nothing', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  await manager(app);
  const id = await approvedCard(w, a);
  const { runDepreciationJob } = await import('../../server/accounting/asset-depreciation.js');
  const notices = vi.fn();
  const base = await deps(app, {
    mailer: () => ({ toPerson: notices }),
    holdersOf: async () => [],
  });
  // Off: nothing.
  expect(
    (await call(w.admin, '/accounting/settings', send({ bookAssetDepreciationEntryAutomatically: false }, 'PUT'))).status,
  ).toBe(200);
  expect(await runDepreciationJob(base)).toMatchObject({ due: 0, booked: 0 });
  expect(
    (await call(w.admin, '/accounting/settings', send({ bookAssetDepreciationEntryAutomatically: true }, 'PUT'))).status,
  ).toBe(200);
  const first = await runDepreciationJob(base);
  expect(first.failed).toBe(0);
  expect(first.booked).toBeGreaterThanOrEqual(1);
  const due = (await liveRows(app, id)).filter((item) => String(item.scheduleDate).slice(0, 10) <= TODAY);
  expect(due.length).toBeGreaterThan(12);
  expect(due.every((item) => item.journalEntry)).toBe(true);
  const unbooked = (await liveRows(app, id)).filter((item) => String(item.scheduleDate).slice(0, 10) > TODAY);
  expect(unbooked.every((item) => !item.journalEntry)).toBe(true);
  // One entry for each row, each in its date.
  const entries = await connectionOf(app)
    .query.selectFrom('journalEntryAccounts')
    .select(['documentId'])
    .where('referenceName', '=', id)
    .where('debit', '>', 0)
    .execute<Row>();
  expect(entries).toHaveLength(due.length);
  const value = money((await row(app, 'assets', id)).valueAfterDepreciation);
  expect(value).toBe(100_000_000 - 1_500_000 * due.length);
  // A second run finds nothing due.
  expect(await runDepreciationJob(base)).toMatchObject({ due: 0, booked: 0, failed: 0 });
  expect(
    (await connectionOf(app)
      .query.selectFrom('depreciationRuns')
      .select(['status'])
      .where('asset', '=', id)
      .execute<Row>()).every((run) => run.status === 'done'),
  ).toBe(true);
  expect(notices).not.toHaveBeenCalled();
});

test('two processes that take the same row make one entry; a claim that was not finished is taken again once it expires', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const owner = await manager(app);
  const id = await approvedCard(w, a);
  const { bookByHand, claimRun, dueRows, bookRow } = await import(
    '../../server/accounting/asset-depreciation.js'
  );
  const base = await deps(app);
  const caller = base.callerFor(owner);
  // Two processes, one caller each, the same row at the same moment.
  const rows = await dueRows(connectionOf(app), TODAY, { asset: id });
  expect(rows.length).toBeGreaterThan(2);
  const target = rows[0]!;
  const claims = await Promise.all([
    claimRun({ ...base, claimMs: 600_000 }, target, 'auto'),
    claimRun({ ...base, claimMs: 600_000 }, target, 'auto'),
  ]);
  expect(claims.filter(Boolean)).toHaveLength(1);
  // The one that won books it; the one that lost, running the whole thing, finds it taken.
  const winner = claims.find(Boolean)!;
  const outcome = await bookRow(base, caller, target, winner);
  expect(outcome.status).toBe('done');
  const raced = await Promise.all([
    bookByHand({ ...base, asCaller: caller }, { asset: id, rowId: rows[1]!.rowId, date: TODAY }),
    bookByHand({ ...base, asCaller: caller }, { asset: id, rowId: rows[1]!.rowId, date: TODAY }),
  ]);
  expect(raced.reduce((sum, item) => sum + item.booked.length, 0)).toBe(1);
  expect(
    (await liveRows(app, id)).filter((item) => item.journalEntry).length,
  ).toBe(2);
  // A claim that was never finished (the process died) holds the row until it expires, then another process takes it.
  const third = rows[2]!;
  const t0 = new Date(Date.now() - 3 * 3_600_000);
  const dead = await claimRun({ ...base, now: () => t0, claimMs: 600_000 }, third, 'auto');
  expect(dead).not.toBeNull();
  expect(await claimRun(base, third, 'auto')).not.toBeNull();
  // (the second claim above is after the expiry: the claim of the dead process ended two and a half hours ago)
  const entries = await connectionOf(app)
    .query.selectFrom('journalEntryAccounts')
    .select(['documentId'])
    .where('referenceName', '=', id)
    .where('debit', '>', 0)
    .execute<Row>();
  expect(entries).toHaveLength(2);
});

test('a row in a frozen period is skipped and told, and booked once the date is open; a failure marks the card and tells the role', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const owner = await manager(app);
  const { runDepreciationJob } = await import('../../server/accounting/asset-depreciation.js');
  const notices = vi.fn();
  const base = await deps(app, {
    mailer: () => ({ toPerson: notices }),
    holdersOf: async (role: string) => (role ? [owner] : []),
  });
  const id = await approvedCard(w, a, {}, { depreciationStartDate: `${LAST}-03-31` });
  // The job already booked the due rows of the cards before this one: freeze, then make a new card with older rows.
  const frozen = `${LAST}-06-30`;
  expect(
    (await call(w.admin, '/accounting/company', send({ accountsFrozenTillDate: frozen }, 'PUT'))).status,
  ).toBe(200);
  const run = await runDepreciationJob(base);
  expect(run.skipped).toBeGreaterThanOrEqual(4);
  expect(run.failed).toBe(0);
  const rows = await liveRows(app, id);
  expect(rows.filter((item) => item.journalEntry && String(item.scheduleDate).slice(0, 10) <= frozen)).toHaveLength(0);
  expect(rows.filter((item) => item.journalEntry).length).toBeGreaterThan(0);
  const skipped = await connectionOf(app)
    .query.selectFrom('depreciationRuns')
    .selectAll()
    .where('asset', '=', id)
    .where('status', '=', 'skipped')
    .execute<Row>();
  expect(skipped.length).toBeGreaterThanOrEqual(4);
  expect(String(skipped[0]!.error)).toContain('on or before');
  expect(notices).toHaveBeenCalledWith(
    'depreciationFailed',
    expect.objectContaining({ userId: owner }),
  );
  // Open the date: the next run books what was skipped.
  expect(
    (await call(w.admin, '/accounting/company', send({ accountsFrozenTillDate: null }, 'PUT'))).status,
  ).toBe(200);
  const next = await runDepreciationJob(base);
  expect(next.booked).toBeGreaterThanOrEqual(4);
  expect((await liveRows(app, id)).filter((item) => String(item.scheduleDate).slice(0, 10) <= TODAY).every((item) => item.journalEntry)).toBe(true);

  // A failure: the person the job acts for may not make entries.
  notices.mockClear();
  const other = await approvedCard(w, a);
  const stranger = String(
    (
      await connectionOf(app)
        .query.selectFrom('user')
        .select(['id'])
        .where('id', '!=', owner)
        .orderBy('createdAt', 'desc')
        .executeTakeFirstOrThrow<Row>()
    ).id,
  );
  const failed = await runDepreciationJob({ ...base, asCaller: base.callerFor(stranger) }, { force: true });
  expect(failed.failed).toBeGreaterThan(0);
  expect((await row(app, 'assets', other)).deprEntryPostingStatus).toBe('failed');
  expect(
    (await connectionOf(app)
      .query.selectFrom('depreciationRuns')
      .select(['status'])
      .where('asset', '=', other)
      .execute<Row>()).some((item) => item.status === 'failed'),
  ).toBe(true);
  expect(notices).toHaveBeenCalledWith('depreciationFailed', expect.anything());
  // The next run (by the person of the company) takes the failed rows again.
  const retry = await runDepreciationJob(base);
  expect(retry.failed).toBe(0);
  expect((await row(app, 'assets', other)).deprEntryPostingStatus).toBe('successful');
});

test('cancelling an asset cancels its depreciation entries and its schedule', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedCard(w, a);
  const booked = await call(
    w.admin,
    `/accounting/assets/${id}/bookDepreciation`,
    send({ date: `${LAST}-05-31` }),
  );
  expect(booked.body.data.booked).toHaveLength(3);
  const gone = await step(w, 'asset', id, 'cancel');
  expect({ status: gone.status, error: gone.body.error }).toEqual({ status: 200, error: undefined });
  const entries = await connectionOf(app)
    .query.selectFrom('journalEntries')
    .select(['status'])
    .where('id', 'in', booked.body.data.booked.map((item: Row) => item.journalEntry))
    .execute<Row>();
  expect(entries.every((item) => item.status === 'cancelled')).toBe(true);
  expect((await schedule(app, id)).every((item) => item.status === 'cancelled')).toBe(true);
  expect((await row(app, 'assets', id)).assetStatus).toBe('cancelled');
});

test('a Manual book takes the rows a person types, and refuses rows that do not add up', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const saved = await save(w, 'asset', card(a, {}, { depreciationMethod: 'manual', totalNumberOfDepreciations: 2 }));
  expect(saved.status).toBe(201);
  const id = saved.body.data.id as string;
  await call(w.admin, `/documents/asset/records/${id}`, send({ values: { assetName: 'Thủ công' } }, 'PATCH'));
  const [draft] = await schedule(app, id);
  expect(draft).toBeDefined();
  // As in ERPNext a Manual book starts as the straight line rows, and a person edits them.
  expect(draft!.rows).toHaveLength(2);
  expect(draft!.rows.map((item) => money(item.depreciationAmount))).toEqual([45_000_000, 45_000_000]);
  const put = (rows: unknown[]) =>
    call(w.admin, `/accounting/assetSchedule/${draft!.id}/rows`, send({ rows }, 'PUT'));
  expect(reasonOf(await put([{ scheduleDate: `${LAST}-04-30`, depreciationAmount: 0 }]))).toBe(
    'ACCOUNTING_ASSET_SCHEDULE_MANUAL_AMOUNT',
  );
  expect(reasonOf(await put([{ scheduleDate: `${LAST}-02-28`, depreciationAmount: 90_000_000 }]))).toBe(
    'ACCOUNTING_ASSET_SCHEDULE_MANUAL_DATE',
  );
  expect(reasonOf(await put([{ scheduleDate: `${LAST}-04-30`, depreciationAmount: 50_000_000 }]))).toBe(
    'ACCOUNTING_ASSET_SCHEDULE_MANUAL_TOTAL',
  );
  const good = await put([
    { scheduleDate: `${LAST}-10-31`, depreciationAmount: 40_000_000 },
    { scheduleDate: `${LAST}-03-31`, depreciationAmount: 50_000_000 },
  ]);
  expect({ status: good.status, error: good.body.error }).toEqual({ status: 200, error: undefined });
  expect(good.body.data.rows.map((item: Row) => [item.scheduleDate, item.accumulatedDepreciationAmount])).toEqual([
    [`${LAST}-03-31`, 50_000_000],
    [`${LAST}-10-31`, 90_000_000],
  ]);
  // The typed rows stay when the card is saved again without changing the book (`has_depreciation_settings_changed`: the start date is
  // still the date of the first row), and are the live schedule once it is approved.
  await call(w.admin, `/documents/asset/records/${id}`, send({ values: { assetName: 'Thủ công 2' } }, 'PATCH'));
  expect((await schedule(app, id))[0]!.rows.map((item) => money(item.depreciationAmount))).toEqual([50_000_000, 40_000_000]);
  expect((await step(w, 'asset', id, 'submit')).status).toBe(200);
  expect((await liveRows(app, id)).map((item) => money(item.depreciationAmount))).toEqual([50_000_000, 40_000_000]);
});

test('two depreciation books are two schedules; an entry is made for one book and takes the value of that book only', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const tax = await create(w.admin, 'financeBook', { name: `[e2e] Sổ thuế ${randomUUID().slice(0, 6)}` });
  const ifrs = await create(w.admin, 'financeBook', { name: `[e2e] Sổ IFRS ${randomUUID().slice(0, 6)}` });
  const body = card(a);
  body.lines.financeBooks[0]!.values.financeBook = ifrs;
  body.lines.financeBooks.push({
    values: {
      ...a.book,
      financeBook: tax,
      totalNumberOfDepreciations: 30,
      frequencyOfDepreciation: 2,
      // Two whole months from the available date: no part period at the start.
      depreciationStartDate: `${LAST}-04-30`,
      expectedValueAfterUsefulLife: 10_000_000,
    },
  });
  const saved = await save(w, 'asset', body);
  expect(saved.status).toBe(201);
  const id = saved.body.data.id as string;
  expect((await step(w, 'asset', id, 'submit')).status).toBe(200);
  const live = (await schedule(app, id)).filter((item) => item.status === 'active');
  expect(live).toHaveLength(2);
  expect(live.map((item) => item.rows.length).sort()).toEqual([30, 60]);
  const taxRow = live.find((item) => item.financeBook === tax)!.rows[0]!;
  const booked = await call(
    w.admin,
    `/accounting/assets/${id}/bookDepreciation`,
    send({ rowId: taxRow.id, financeBook: tax }),
  );
  expect({ status: booked.status, error: booked.body.error }).toEqual({ status: 200, error: undefined });
  const entryId = booked.body.data.booked[0].journalEntry as string;
  expect((await row(app, 'journalEntries', entryId)).financeBook).toBe(tax);
  expect(money(taxRow.depreciationAmount)).toBe(3_000_000);
  const books = await linesOf(app, 'assetFinanceBooks', id);
  expect(books.map((item) => money(item.valueAfterDepreciation)).sort((x, y) => x - y)).toEqual([
    97_000_000, 100_000_000,
  ]);
  // The ledger of that book carries the book.
  expect((await glOf(app, entryId)).every((line) => line.financeBook === tax)).toBe(true);
});

test('shift based depreciation: the allocation picks the shifts, approving replaces the schedule, cancelling puts it back', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const mark = randomUUID().slice(0, 6);
  const knex = await knexOf(app);
  expect(
    (await save(w, 'assetShiftFactor', { values: { name: `Ca ngày ${mark}`, shiftFactor: 1, isDefault: true } })).status,
  ).toBe(201);
  const night = await create(w.admin, 'assetShiftFactor', { name: `Ca đêm ${mark}`, shiftFactor: 2 });
  void knex;
  const id = await approvedCard(
    w,
    a,
    { netPurchaseAmount: 100_000_000 },
    {
      shiftBased: true,
      totalNumberOfDepreciations: 4,
      salvageValuePercentage: 0,
      expectedValueAfterUsefulLife: 0,
      depreciationStartDate: `${YEAR + 1}-01-31`,
    },
  );
  const old = (await schedule(app, id)).find((item) => item.status === 'active')!;
  expect(old.rows.map((item) => money(item.depreciationAmount))).toEqual([25_000_000, 25_000_000, 25_000_000, 25_000_000]);
  // A new allocation starts as the live schedule.
  const made = await save(w, 'assetShiftAllocation', { values: { asset: id } });
  expect({ status: made.status, error: made.body.error }).toEqual({ status: 201, error: undefined });
  const allocation = made.body.data.id as string;
  const lines = await linesOf(app, 'assetShiftAllocationRows', allocation);
  expect(lines).toHaveLength(4);
  // The first period on the night shift (factor 2): one factor more, so the last day period goes.
  const edited = await call(
    w.admin,
    `/documents/assetShiftAllocation/records/${allocation}`,
    send(
      {
        values: {},
        lines: {
          depreciationSchedule: lines.map((line, index) => ({
            values: {
              scheduleDate: String(line.scheduleDate).slice(0, 10),
              depreciationAmount: money(line.depreciationAmount),
              accumulatedDepreciationAmount: money(line.accumulatedDepreciationAmount),
              shift: index === 0 ? night : line.shift,
            },
          })),
        },
      },
      'PATCH',
    ),
  );
  expect({ status: edited.status, error: edited.body.error }).toEqual({ status: 200, error: undefined });
  const worked = await linesOf(app, 'assetShiftAllocationRows', allocation);
  expect(worked.map((item) => money(item.depreciationAmount))).toEqual([50_000_000, 25_000_000, 25_000_000]);
  expect((await step(w, 'assetShiftAllocation', allocation, 'submit')).status).toBe(200);
  const live = (await schedule(app, id)).filter((item) => item.status === 'active');
  expect(live).toHaveLength(1);
  expect(live[0]!.rows.map((item) => money(item.depreciationAmount))).toEqual([50_000_000, 25_000_000, 25_000_000]);
  expect((await row(app, 'assetShiftAllocations', allocation)).previousDepreciationSchedule).toBe(old.id);
  expect((await schedule(app, id)).find((item) => item.id === old.id)!.status).toBe('cancelled');
  // Cancelling it puts the old schedule back.
  const cancelled = await step(w, 'assetShiftAllocation', allocation, 'cancel');
  expect({ status: cancelled.status, error: cancelled.body.error }).toEqual({ status: 200, error: undefined });
  const restored = (await schedule(app, id)).filter((item) => item.status === 'active');
  expect(restored).toHaveLength(1);
  expect(restored[0]!.rows.map((item) => money(item.depreciationAmount))).toEqual([25_000_000, 25_000_000, 25_000_000, 25_000_000]);
  // A card that is not shift based has no allocation.
  const plain = await approvedCard(w, a);
  expect(reasonOf(await save(w, 'assetShiftAllocation', { values: { asset: plain } }))).toBe(
    'ACCOUNTING_ASSET_SHIFT_ALLOCATION_NOT_SHIFT_BASED',
  );
});

test('who may read and book what: anonymous 401, a person with no role 403, the administrator 200; a write needs a key', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedCard(w, a);
  const get = `/accounting/assetSchedule?asset=${id}`;
  expect((await anonymous(testApp, get)).status).toBe(401);
  expect((await call(w.stranger, get)).status).toBe(403);
  expect((await call(w.admin, get)).status).toBe(200);
  const book = `/accounting/assets/${id}/bookDepreciation`;
  expect((await anonymous(testApp, book)).status).toBe(401);
  expect((await call(w.stranger, book, send({}))).status).toBe(403);
  const noKey = await w.admin.fetch(book, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'http://localhost' },
    body: '{}',
  });
  expect(noKey.status).toBe(400);
  // An unknown card is a 404, and so is the schedule of one the caller cannot see.
  expect((await call(w.admin, '/accounting/assetSchedule?asset=none')).status).toBe(404);
});

// add-e3: "Create > Depreciation Entry" of a card that does not work its depreciation out (asset/mapper.py `make_journal_entry`).
test('the depreciation entry of a card: two lines naming it, nothing saved, and who may open it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await setup(w, app);
  const id = await approvedCard(w, a, { calculateDepreciation: false });
  const url = `/accounting/journalEntries/depreciationDraft?asset=${id}`;
  const draft = await call(w.admin, url);
  expect({ status: draft.status, error: draft.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const { values, lines } = draft.body.data as {
    values: Row;
    lines: { accounts: { values: Row }[] };
  };
  expect(values).toMatchObject({ voucherType: 'depreciationEntry', customRemark: true });
  expect(String(values.remark)).toContain('Depreciation Entry against asset');
  expect(lines.accounts).toHaveLength(2);
  // The expense account takes the card's cost centre; the accumulated one has none; both name the card; no amount.
  expect(lines.accounts[0]!.values).toMatchObject({
    account: a.expense,
    costCenter: a.cost,
    referenceType: 'asset',
    referenceName: id,
  });
  expect(lines.accounts[1]!.values).toMatchObject({
    account: a.accumulated,
    referenceType: 'asset',
    referenceName: id,
  });
  expect(lines.accounts[1]!.values.costCenter).toBeUndefined();
  expect(lines.accounts.some((line) => 'debit' in line.values || 'credit' in line.values)).toBe(false);
  // Nothing is saved, and the draft saves as an ordinary depreciation entry once the figure is typed.
  expect(await linesOf(app, 'journalEntryAccounts', id)).toEqual([]);
  const saved = await save(w, 'journalEntry', {
    values: { ...values, postingDate: TODAY },
    lines: {
      accounts: [
        { values: { ...lines.accounts[0]!.values, debitInAccountCurrency: 1_000_000 } },
        { values: { ...lines.accounts[1]!.values, creditInAccountCurrency: 1_000_000 } },
      ],
    },
  });
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  // 401 without a sign-in, 403 without the right to make a journal entry, 404 for a card that is not there.
  expect((await anonymous(testApp, url)).status).toBe(401);
  const denied = await call(w.stranger, url);
  expect(denied.status).toBe(403);
  expect((await call(w.admin, '/accounting/journalEntries/depreciationDraft?asset=missing')).status).toBe(404);
});
