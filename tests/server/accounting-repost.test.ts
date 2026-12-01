// @vitest-environment node
import { expect } from 'vitest';

import { repostServiceToken } from '../../server/accounting/repost.js';
import {
  anonymous,
  approvedJournal,
  call,
  connectionOf,
  create,
  knexOf,
  ledgerOf,
  reasonOf,
  send,
  test,
  transition,
  unit,
  world,
  type World,
} from './accounting-b12-world.js';

/**
 * B12, repost (gd2-so-ky-chieu.md 5.1 to 5.5): Repost Accounting Ledger and Repost Payment Ledger. A voucher is made again from what
 * it says now; the ledger matches the first posting, keeps the dimension and the project, a closed period refuses, a row a dead
 * process left running is taken again, and two processes never repost one voucher twice.
 */
/** The column of the dimension `[e2e] Repost Department`. */
const DEPT = 'e2erepostdepartment';
type Row = Record<string, any>;
const SHAPE = (rows: Row[]) =>
  rows.map((row) => ({
    account: row.account,
    debit: Number(row.debit),
    credit: Number(row.credit),
    cost_center: row.cost_center,
    dimension: row.e2erepostdepartment,
    project: row.project,
  }));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function ledgerAll(app: Parameters<typeof knexOf>[0], voucher: string) {
  return (await (await knexOf(app))('gl_entries')
    .where({ voucher_no: voucher })
    .orderBy('created_at')
    .orderBy('sort')) as Row[];
}

async function draft(
  w: World,
  vouchers: [string, string][],
  extra: Record<string, unknown> = {},
) {
  return create(w, 'repostAccountingLedger', {
    values: extra,
    lines: {
      vouchers: vouchers.map(([voucherType, voucherNo]) => ({
        values: { voucherType, voucherNo },
      })),
    },
  });
}

/** Runs the document's job and waits until it has ended (the follow-up of the approval may be running it too). */
async function finish(
  app: Parameters<typeof knexOf>[0],
  type: string,
  id: string,
): Promise<string> {
  const service = app.container.resolve(repostServiceToken);
  await service.run(type, id);
  const table =
    type === 'repostAccountingLedger'
      ? 'repost_accounting_ledgers'
      : 'repost_payment_ledgers';
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const row = (await (await knexOf(app))(table).where('id', id).first()) as Row;
    if (['completed', 'failed', 'partiallyReposted', 'cancelled'].includes(row.repost_status))
      return String(row.repost_status);
    await wait(100);
  }
  throw new Error('The repost did not end.');
}

const setImmutable = async (app: Parameters<typeof knexOf>[0], on: boolean) => {
  await (await knexOf(app))('account_settings')
    .where('id', 'main')
    .update({ enable_immutable_ledger: on });
};

test('a voucher is made again: the ledger is what the first posting wrote, with the dimension and the project', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const a = await unit(w, '[e2e] Repost dimension');
  const made0 = await create(w, 'accountingDimension', {
    values: { name: '[e2e] Repost Department', documentType: 'uom' },
  });
  expect(made0.body.data.fieldname).toBe(DEPT);
  const project = await create(w, 'project', {
    values: { name: '[e2e] Repost project' },
  });
  const id = await approvedJournal(w, '2026-06-10', [
    ['111', 700, 0, { [DEPT]: a, project: project.body.data.id }],
    ['31', 0, 700, { [DEPT]: a }],
  ]);
  const first = SHAPE(await ledgerOf(app, id));
  expect(first).toHaveLength(2);
  expect(first[0].dimension).toBe(a);
  expect(first[0].project).toBe(project.body.data.id);
  // The ledger is damaged (a line is gone), as after a change of setup.
  await (await knexOf(app))('gl_entries')
    .where({ voucher_no: id, account: w.acc['111'] })
    .del();
  const made = await draft(w, [['journalEntry', id]]);
  expect(made.status).toBe(201);
  expect(made.body.data.vouchers?.[0]?.voucherNumber ?? 'x').not.toBeNull();
  const submitted = await transition(w, 'repostAccountingLedger', made.body.data.id, 'submit');
  expect(submitted.status).toBe(200);
  expect(await finish(app, 'repostAccountingLedger', made.body.data.id)).toBe('completed');
  // Without `deleteCancelledEntries` the live rows were reversed and written again: the live ledger equals the first posting.
  expect(SHAPE(await ledgerOf(app, id))).toEqual(first);
  const row = (await (await knexOf(app))('repost_accounting_ledger_items')
    .where('document_id', made.body.data.id)
    .first()) as Row;
  expect(row.status).toBe('reposted');
  // A finished repost is not started again.
  const again = await call(
    w.admin,
    `/accounting/repostAccountingLedgers/${made.body.data.id}/start`,
    send({}),
  );
  expect(again.status).toBe(400);
  expect(reasonOf(again)).toBe('ACCOUNTING_REPOST_FINISHED');
});

test('deleting the cancelled entries leaves only the new ones; an immutable ledger refuses it but reposts without it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approvedJournal(w, '2026-06-11', [
    ['111', 50, 0],
    ['31', 0, 50],
  ]);
  const first = SHAPE(await ledgerOf(app, id));
  const made = await draft(w, [['journalEntry', id]], {
    deleteCancelledEntries: true,
  });
  expect(made.status).toBe(201);
  await transition(w, 'repostAccountingLedger', made.body.data.id, 'submit');
  expect(await finish(app, 'repostAccountingLedger', made.body.data.id)).toBe('completed');
  const rows = await ledgerAll(app, id);
  expect(rows).toHaveLength(2);
  expect(SHAPE(rows)).toEqual(first);
  // The same voucher without the deleting form keeps the history: the old rows, their reversal and the new ones.
  const keep = await draft(w, [['journalEntry', id]]);
  await transition(w, 'repostAccountingLedger', keep.body.data.id, 'submit');
  await finish(app, 'repostAccountingLedger', keep.body.data.id);
  expect(await ledgerAll(app, id)).toHaveLength(6);
  // Immutable ledger on: ERPNext (`repost_accounting_ledger.py:327`) does not look at it, so the deleting form still works.
  await setImmutable(app, true);
  try {
    const again = await draft(w, [['journalEntry', id]], {
      deleteCancelledEntries: true,
    });
    expect(again.status).toBe(201);
    await transition(w, 'repostAccountingLedger', again.body.data.id, 'submit');
    expect(await finish(app, 'repostAccountingLedger', again.body.data.id)).toBe('completed');
    expect(await ledgerAll(app, id)).toHaveLength(2);
  } finally {
    await setImmutable(app, false);
  }
});

test('the vouchers are checked: none, too many, a type the settings do not allow, twice, not approved, in a closed period', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  expect(reasonOf(await draft(w, []))).toBe('ACCOUNTING_REPOST_NO_VOUCHERS');
  const many = await draft(
    w,
    Array.from({ length: 51 }, (_, index): [string, string] => [
      'journalEntry',
      `x${index}`,
    ]),
  );
  expect(reasonOf(many)).toBe('ACCOUNTING_REPOST_TOO_MANY');
  const id = await approvedJournal(w, '2026-06-12', [
    ['111', 5, 0],
    ['31', 0, 5],
  ]);
  expect(reasonOf(await draft(w, [['uom', id]]))).toBe(
    'ACCOUNTING_REPOST_TYPE_NOT_ALLOWED',
  );
  expect(
    reasonOf(
      await draft(w, [
        ['journalEntry', id],
        ['journalEntry', id],
      ]),
    ),
  ).toBe('ACCOUNTING_REPOST_DUPLICATE');
  const unsaved = await create(w, 'journalEntry', {
    values: { postingDate: '2026-06-12' },
    lines: {
      accounts: [
        {
          values: {
            account: w.acc['111'],
            costCenter: w.costCenter,
            debitInAccountCurrency: 1,
            creditInAccountCurrency: 0,
          },
        },
        {
          values: {
            account: w.acc['31'],
            costCenter: w.costCenter,
            debitInAccountCurrency: 0,
            creditInAccountCurrency: 1,
          },
        },
      ],
    },
  });
  expect(
    reasonOf(await draft(w, [['journalEntry', unsaved.body.data.id]])),
  ).toBe('ACCOUNTING_REPOST_VOUCHER_NOT_APPROVED');
  expect(reasonOf(await draft(w, [['journalEntry', 'nope']]))).toBe(
    'ACCOUNTING_REPOST_VOUCHER_NOT_FOUND',
  );
  // A fiscal year closed on or after the date of the vouchers of a type refuses the repost.
  const knex = await knexOf(app);
  const closing = 'closed-e2e';
  await knex('period_closing_vouchers').insert({
    id: closing,
    status: 'approved',
    period_end_date: '2026-06-30',
    created_at: new Date(),
    updated_at: new Date(),
  });
  try {
    const closed = await draft(w, [['journalEntry', id]]);
    expect(reasonOf(closed)).toBe('ACCOUNTING_REPOST_PERIOD_CLOSED');
  } finally {
    await knex('period_closing_vouchers').where('id', closing).del();
  }
  expect((await draft(w, [['journalEntry', id]])).status).toBe(201);
});

test('a row a dead process left running is taken again, and two processes reposting one document repost each voucher once', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const ids: string[] = [];
  for (const amount of [11, 12, 13])
    ids.push(
      await approvedJournal(w, '2026-06-13', [
        ['111', amount, 0],
        ['31', 0, amount],
      ]),
    );
  const made = await draft(
    w,
    ids.map((id): [string, string] => ['journalEntry', id]),
  );
  await transition(w, 'repostAccountingLedger', made.body.data.id, 'submit');
  // Let the approval's own job end first, then put the document back as a crash would leave it.
  expect(await finish(app, 'repostAccountingLedger', made.body.data.id)).toBe('completed');
  const knex = await knexOf(app);
  await knex('repost_accounting_ledger_items')
    .where('document_id', made.body.data.id)
    .update({ status: 'pending', claimed_at: null, attempts: 0 });
  // The process that took the first row died an hour ago.
  const first = (await knex('repost_accounting_ledger_items')
    .where('document_id', made.body.data.id)
    .orderBy('sort')
    .first('id')) as Row;
  await knex('repost_accounting_ledger_items').where('id', first.id).update({
    status: 'running',
    claimed_at: new Date(Date.now() - 3_600_000),
    attempts: 1,
  });
  await knex('repost_accounting_ledgers')
    .where('id', made.body.data.id)
    .update({ repost_status: 'inProgress' });
  const before = await Promise.all(ids.map((id) => ledgerAll(app, id)));
  const service = app.container.resolve(repostServiceToken);
  await Promise.all([
    service.run('repostAccountingLedger', made.body.data.id),
    service.run('repostAccountingLedger', made.body.data.id),
  ]);
  expect(await finish(app, 'repostAccountingLedger', made.body.data.id)).toBe('completed');
  const rows = (await knex('repost_accounting_ledger_items')
    .where('document_id', made.body.data.id)
    .orderBy('sort')) as Row[];
  expect(rows.map((row) => row.status)).toEqual(['reposted', 'reposted', 'reposted']);
  // The row taken again was claimed twice in all; the others once: a voucher was never run by two processes.
  expect(rows.map((row) => Number(row.attempts)).sort()).toEqual([1, 1, 2]);
  // Each voucher was reposted once more: four rows more (the reversal and the new two), two of them live.
  for (const [index, id] of ids.entries()) {
    const all = await ledgerAll(app, id);
    expect(all).toHaveLength(before[index].length + 4);
    expect(all.filter((row) => !row.is_cancelled)).toHaveLength(2);
  }
});

test('a cancelled voucher is skipped, and the start needs the right to change the document', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await approvedJournal(w, '2026-06-14', [
    ['111', 21, 0],
    ['31', 0, 21],
  ]);
  const made = await draft(w, [['journalEntry', id]]);
  const doc = made.body.data.id as string;
  await transition(w, 'repostAccountingLedger', doc, 'submit');
  // Let the approval's own job end, then put the document back as it was queued.
  await finish(app, 'repostAccountingLedger', doc);
  // The follow-up of the approval may still be on its way to the same document: it finds nothing left to do.
  await wait(1_500);
  const knex = await knexOf(app);
  await knex('repost_accounting_ledger_items')
    .where('document_id', doc)
    .update({ status: 'pending', claimed_at: null, attempts: 0 });
  // The voucher is cancelled before the job reaches it.
  await knex('repost_accounting_ledgers')
    .where('id', doc)
    .update({ repost_status: 'queued' });
  expect(
    (await transition(w, 'journalEntry', id, 'cancel', { reason: 'x' })).status,
  ).toBe(200);
  const url = `/accounting/repostAccountingLedgers/${doc}/start`;
  expect((await anonymous(testApp, url)).status).toBe(401);
  expect((await call(w.stranger, url, send({}))).status).toBe(403);
  const started = await call(w.admin, url, send({}));
  expect(started.status).toBe(200);
  expect(started.body.data.status).toBe('completed');
  const row = (await knex('repost_accounting_ledger_items')
    .where('document_id', doc)
    .first()) as Row;
  expect(row.status).toBe('skipped');
  expect(row.traceback).toContain('cancelled');
});

test('a payment ledger repost makes the payment ledger rows again from the voucher and leaves the general ledger alone', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const customer = await create(w, 'customer', { values: { name: '[e2e] Repost customer' } });
  const made = await create(w, 'journalEntry', {
    values: { postingDate: '2026-07-01' },
    lines: {
      accounts: [
        {
          values: {
            account: w.acc['113'],
            costCenter: w.costCenter,
            debitInAccountCurrency: 300,
            creditInAccountCurrency: 0,
            partyType: 'customer',
            party: customer.body.data.id,
          },
        },
        {
          values: {
            account: w.acc['31'],
            costCenter: w.costCenter,
            debitInAccountCurrency: 0,
            creditInAccountCurrency: 300,
          },
        },
      ],
    },
  });
  expect(made.status).toBe(201);
  const id = made.body.data.id as string;
  expect((await transition(w, 'journalEntry', id, 'submit')).status).toBe(200);
  const knex = await knexOf(app);
  const before = (await knex('payment_ledger_entries').where({ voucher_no: id, delinked: false })) as Row[];
  expect(before).toHaveLength(1);
  const glBefore = (await ledgerAll(app, id)).length;
  await knex('payment_ledger_entries').where({ voucher_no: id }).del();
  // `addManually` off: the vouchers of the type dated on or after the posting date are loaded when the draft is saved.
  const draftDoc = await create(w, 'repostPaymentLedger', {
    values: { postingDate: '2026-07-01', voucherType: 'journalEntry' },
  });
  expect(draftDoc.status).toBe(201);
  const doc = draftDoc.body.data.id as string;
  const loaded = (await knex('repost_payment_ledger_items').where('document_id', doc)) as Row[];
  expect(loaded.map((row) => row.voucher_no)).toContain(id);
  await transition(w, 'repostPaymentLedger', doc, 'submit');
  expect(await finish(app, 'repostPaymentLedger', doc)).toBe('completed');
  const after = (await knex('payment_ledger_entries').where({ voucher_no: id, delinked: false })) as Row[];
  expect(after).toHaveLength(1);
  expect(Number(after[0].amount)).toBe(Number(before[0].amount));
  expect(after[0].party).toBe(before[0].party);
  expect(after[0].account).toBe(before[0].account);
  expect((await ledgerAll(app, id)).length).toBe(glBefore);
  // Only the four vouchers of the payment ledger; every voucher must be of the chosen type.
  const wrong = await create(w, 'repostPaymentLedger', {
    values: { postingDate: '2026-07-01', voucherType: 'uom' },
  });
  expect(wrong.status).toBe(400);
  // As ERPNext, the type is optional: none loads the vouchers of every type.
  const anyType = await create(w, 'repostPaymentLedger', {
    values: { postingDate: '2026-07-01' },
  });
  expect(anyType.status).toBe(201);
  const everyLoaded = (await knex('repost_payment_ledger_items').where('document_id', anyType.body.data.id as string)) as Row[];
  expect(everyLoaded.map((row) => row.voucher_no)).toContain(id);
  const url = `/accounting/repostPaymentLedgers/${doc}/start`;
  expect((await anonymous(testApp, url)).status).toBe(401);
  expect((await call(w.stranger, url, send({}))).status).toBe(403);
  expect(reasonOf(await call(w.admin, url, send({})))).toBe(
    'ACCOUNTING_REPOST_FINISHED',
  );
  void connectionOf;
});

test('a repost that is running cannot be cancelled', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await approvedJournal(w, '2026-06-15', [
    ['111', 31, 0],
    ['31', 0, 31],
  ]);
  const made = await draft(w, [['journalEntry', id]]);
  const doc = made.body.data.id as string;
  await (await knexOf(app))('repost_accounting_ledgers')
    .where('id', doc)
    .update({ repost_status: 'inProgress' });
  // The approval's step runs `onStep`; a draft never meets the job, so the check is made on the step itself.
  const service = app.container.resolve(repostServiceToken);
  await expect(
    connectionOf(app).transaction((tx) =>
      service.onStep(tx, 'repostAccountingLedger', {
        id: doc,
        transition: 'cancel',
        to: 'cancelled',
      }),
    ),
  ).rejects.toMatchObject({ reason: 'ACCOUNTING_REPOST_IN_PROGRESS' });
});
