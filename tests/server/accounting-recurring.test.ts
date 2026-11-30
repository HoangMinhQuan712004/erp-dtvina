// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { afterEach, expect, vi } from 'vitest';

import {
  accountingMailerToken,
  type AccountingMailer,
} from '../../server/accounting/accounting-mail.js';
import { autoRepeatServiceToken } from '../../server/accounting/auto-repeat-service.js';
import { nextScheduleDate } from '../../server/accounting/auto-repeat.js';
import { documentServiceToken } from '../../server/documents/service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  knexOf,
  create,
  reasonOf,
  row,
  send,
  step,
  world,
  TODAY,
  YEAR,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B14: the journal entry template ("From Template") and the auto repeat (Frappe `auto_repeat.py`), through the HTTP routes and the
 * document service, on the real database. The mailer is spied: nothing is sent. Dates the job works on are passed in, so no test
 * depends on the day it runs; the dates the save rule sets are compared with the pure function the rule calls.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

afterEach(() => {
  vi.restoreAllMocks();
});

const mailerOf = (app: Parameters<typeof world>[0]): AccountingMailer =>
  app.container.resolve(accountingMailerToken);

// ---- The journal entry template ---------------------------------------------------------------------------------------

test('a template fills a journal entry: the type, the rows, and the entry is saved by the ordinary route', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const template = await create(
    w.admin,
    'journalEntryTemplate',
    { name: '[e2e] Mẫu thu tiền', voucherType: 'bankEntry', multiCurrency: false },
    {
      lines: {
        accounts: [
          { values: { account: w.acc['111'] } },
          { values: { account: w.acc['113'], partyType: 'customer', party: w.customer } },
        ],
      },
    },
  );
  const filled = await call(w.admin, `/accounting/journalEntryTemplates/${template}/fill`);
  expect(filled.status).toBe(200);
  expect(filled.body.data.values).toMatchObject({ voucherType: 'bankEntry', isOpening: false, fromTemplate: template });
  expect(filled.body.data.lines.accounts).toHaveLength(2);
  expect(filled.body.data.lines.accounts[1]).toMatchObject({ partyType: 'customer', party: w.customer });
  // The entry is saved like any entry: this one is still unbalanced, so its own rules say so.
  const made = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { ...filled.body.data.values, postingDate: `${YEAR}-06-15` },
      lines: {
        accounts: filled.body.data.lines.accounts.map((line: Row, index: number) => ({
          values: { ...line, debitInAccountCurrency: index ? 0 : 50_000, creditInAccountCurrency: index ? 50_000 : 0 },
        })),
      },
    }),
  );
  expect(made.status).toBe(201);
  expect((await row(app, 'journalEntries', made.body.data.id)).fromTemplate).toBe(template);
});

test('an opening entry template always fills isOpening', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const template = await create(w.admin, 'journalEntryTemplate', { name: '[e2e] Mẫu số dư đầu', voucherType: 'openingEntry' }, { lines: { accounts: [{ values: { account: w.acc['111'] } }] } });
  const filled = await call(w.admin, `/accounting/journalEntryTemplates/${template}/fill`);
  expect(filled.body.data.values.isOpening).toBe(true);
});

test('a template refuses a party type on an account that is not receivable or payable, and a party with no type', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const wrongAccount = await call(
    w.admin,
    '/documents/journalEntryTemplate/records',
    send({ values: { name: '[e2e] Sai TK' }, lines: { accounts: [{ values: { account: w.acc['111'], partyType: 'customer' } }] } }),
  );
  expect(wrongAccount.status).toBe(400);
  expect(reasonOf(wrongAccount)).toBe('ACCOUNTING_JET_PARTY_TYPE');
  const noType = await call(
    w.admin,
    '/documents/journalEntryTemplate/records',
    send({ values: { name: '[e2e] Thiếu loại' }, lines: { accounts: [{ values: { account: w.acc['113'], party: w.customer } }] } }),
  );
  expect(reasonOf(noType)).toBe('ACCOUNTING_JET_PARTY');
});

test('the template routes answer 401 with no sign in, 403 with no role, 404 for a template that is not there', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const template = await create(w.admin, 'journalEntryTemplate', { name: '[e2e] Mẫu quyền' }, { lines: { accounts: [{ values: { account: w.acc['111'] } }] } });
  expect((await anonymous(testApp, `/accounting/journalEntryTemplates/${template}/fill`)).status).toBe(401);
  expect((await call(w.stranger, `/accounting/journalEntryTemplates/${template}/fill`)).status).toBe(403);
  expect((await call(w.stranger, '/accounting/journalEntryTemplates/defaultAccount?accountType=bank')).status).toBe(403);
  expect((await call(w.admin, '/accounting/journalEntryTemplates/nope/fill')).status).toBe(404);
  const none = await call(w.admin, '/accounting/journalEntryTemplates/defaultAccount?accountType=cash');
  expect(none.status).toBe(200);
});

// ---- The auto repeat --------------------------------------------------------------------------------------------------

const entry = async (w: World, extra: Row = {}): Promise<string> =>
  create(
    w.admin,
    'journalEntry',
    { voucherType: 'journalEntry', postingDate: `${YEAR}-01-31`, ...extra },
    {
      lines: {
        accounts: [
          { values: { account: w.acc['111'], debitInAccountCurrency: 100_000, creditInAccountCurrency: 0 } },
          { values: { account: w.acc['51'], debitInAccountCurrency: 0, creditInAccountCurrency: 100_000 } },
        ],
      },
    },
  );

/** An auto repeat of a new entry from `YEAR-01-31` every month, set to be due from the first of its dates. */
async function repeat(app: Parameters<typeof world>[0], w: World, values: Row = {}, source?: string): Promise<{ id: string; source: string }> {
  const sourceId = source ?? (await entry(w));
  const id = await create(w.admin, 'autoRepeat', {
    referenceDoctype: 'journalEntry',
    referenceDocument: sourceId,
    frequency: 'monthly',
    startDate: `${YEAR}-01-31`,
    ...values,
  });
  // The record is made today and its next date is already past the year's first months: put it back to the first date, as if
  // the job had not run since the start.
  await connectionOf(app)
    .query.updateTable('autoRepeats')
    .set({ nextScheduleDate: `${YEAR}-02-28`, repeatStatus: 'active', disabled: false })
    .where('id', '=', id)
    .execute();
  return { id, source: sourceId };
}
/** The copies the auto repeat made (not its source, which carries the link too). */
const made = async (app: Parameters<typeof world>[0], id: string) => {
  const repeatRow = await row(app, 'autoRepeats', id);
  return connectionOf(app)
    .query.selectFrom('journalEntries')
    .selectAll()
    .where('autoRepeat', '=', id)
    .where('id', '!=', String(repeatRow.referenceDocument))
    .orderBy('postingDate')
    .execute<Row>();
};

test('the save sets the next date, the status and the default message; a source on auto repeat refuses a second', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const source = await entry(w);
  const first = await create(w.admin, 'autoRepeat', { referenceDoctype: 'journalEntry', referenceDocument: source, frequency: 'monthly', startDate: `${YEAR}-01-31` });
  const stored = await row(app, 'autoRepeats', first);
  expect(stored.nextScheduleDate).toBe(
    nextScheduleDate({ frequency: 'monthly', startDate: `${YEAR}-01-31`, endDate: null, repeatOnDay: null, repeatOnLastDay: false, repeatOnDays: [] }, `${YEAR}-01-31`, TODAY),
  );
  expect(stored.repeatStatus).toBe('active');
  // The source names its auto repeat the moment the record is created (`update_auto_repeat_id`).
  expect((await row(app, 'journalEntries', source)).autoRepeat).toBe(first);
  expect(stored.message).toContain('Please find attached');
  const second = await call(w.admin, '/documents/autoRepeat/records', send({ values: { referenceDoctype: 'journalEntry', referenceDocument: source, frequency: 'monthly', startDate: `${YEAR}-01-31` } }));
  expect(second.status).toBe(400);
  expect(reasonOf(second)).toBe('ACCOUNTING_AR_ALREADY_REPEATING');
});

test('the save refuses a document type that may not repeat, a bad end date and a notice with no recipients', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const source = await entry(w);
  const attempt = async (values: Row) =>
    reasonOf(await call(w.admin, '/documents/autoRepeat/records', send({ values: { referenceDoctype: 'journalEntry', referenceDocument: source, frequency: 'monthly', startDate: `${YEAR}-01-31`, ...values } })));
  // Only the two types ERPNext allows are offered; anything else is refused before the rule runs.
  expect(await attempt({ referenceDoctype: 'salesInvoice' })).toBe('INVALID_VALUE');
  expect(await attempt({ endDate: `${YEAR}-01-30` })).toBe('ACCOUNTING_AR_END_BEFORE_START');
  expect(await attempt({ endDate: `${YEAR}-01-31` })).toBe('ACCOUNTING_AR_END_START_SAME');
  expect(await attempt({ endDate: TODAY })).toBe('ACCOUNTING_AR_END_TODAY');
  expect(await attempt({ notifyByEmail: true })).toBe('ACCOUNTING_AR_RECIPIENTS_MISSING');
  expect(await attempt({ notifyByEmail: true, recipients: 'not-an-address' })).toBe('ACCOUNTING_AR_RECIPIENT_INVALID');
  expect(await attempt({ referenceDocument: 'nope' })).toBe('ACCOUNTING_AR_REFERENCE');
});

test('the job makes a draft copy only on the day its next date falls, dated by that date, and links the source', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id, source } = await repeat(app, w);
  const service = app.container.resolve(autoRepeatServiceToken);
  expect(await service.run(id, `${YEAR}-02-27`)).toEqual({ made: 0, failed: 0, skipped: 0 });
  // `create_repeated_entries` (auto_repeat.py:606): 28 February is not today on 31 March, so the missed day makes nothing and stays.
  expect(await service.run(id, `${YEAR}-03-31`)).toEqual({ made: 0, failed: 0, skipped: 0 });
  expect(String((await row(app, 'autoRepeats', id)).nextScheduleDate).slice(0, 10)).toBe(`${YEAR}-02-28`);
  expect(await service.run(id, `${YEAR}-02-28`)).toEqual({ made: 1, failed: 0, skipped: 0 });
  expect(String((await row(app, 'autoRepeats', id)).nextScheduleDate).slice(0, 10)).toBe(`${YEAR}-03-31`);
  expect(await service.run(id, `${YEAR}-03-31`)).toEqual({ made: 1, failed: 0, skipped: 0 });
  const copies = await made(app, id);
  expect(copies.map((copy) => String(copy.postingDate).slice(0, 10))).toEqual([`${YEAR}-02-28`, `${YEAR}-03-31`]);
  expect(copies.every((copy) => copy.status === 'draft')).toBe(true);
  // The copy leaves out what ERPNext does not copy and keeps the rows.
  expect(copies[0]!.fromTemplate ?? null).toBeNull();
  expect((await connectionOf(app).query.selectFrom('journalEntryAccounts').selectAll().where('documentId', '=', copies[0]!.id).execute<Row>()).length).toBe(2);
  const after = await row(app, 'autoRepeats', id);
  expect(String(after.nextScheduleDate).slice(0, 10)).toBe(`${YEAR}-04-30`);
  expect((await row(app, 'journalEntries', source)).autoRepeat).toBe(id);
  // The same day again makes nothing.
  expect(await service.run(id, `${YEAR}-03-31`)).toEqual({ made: 0, failed: 0, skipped: 0 });
  expect(await made(app, id)).toHaveLength(2);
});

test('the sweep picks the active records that are due and makes the copy of those whose date is today', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w);
  const service = app.container.resolve(autoRepeatServiceToken);
  expect(await service.sweep(`${YEAR}-02-27`)).toEqual({ made: 0, failed: 0, skipped: 0 });
  expect(await service.sweep(`${YEAR}-02-28`)).toEqual({ made: 1, failed: 0, skipped: 0 });
  expect(await made(app, id)).toHaveLength(1);
});

test('two processes running the same day make one document for the date', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w);
  const service = app.container.resolve(autoRepeatServiceToken);
  const outcomes = await Promise.all([service.run(id, `${YEAR}-02-28`), service.run(id, `${YEAR}-02-28`), service.run(id, `${YEAR}-02-28`)]);
  expect(outcomes.reduce((sum, outcome) => sum + outcome.made, 0)).toBe(1);
  expect(await made(app, id)).toHaveLength(1);
  const runs = await connectionOf(app).query.selectFrom('autoRepeatRuns').selectAll().where('autoRepeat', '=', id).execute<Row>();
  expect(runs).toHaveLength(1);
  expect(runs[0]!.runStatus).toBe('created');
});

test('a stale claim of a process that died is taken over, and the document it made is adopted, not made twice', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w);
  const service = app.container.resolve(autoRepeatServiceToken);
  expect(await service.run(id, `${YEAR}-02-28`)).toMatchObject({ made: 1 });
  // Put the run back as a claim of a process that died before it wrote `created`, and the next date back with it.
  await (await knexOf(app))('auto_repeat_runs').where({ auto_repeat: id }).update({ run_status: 'claimed', claimed_at: new Date(Date.now() - 3_600_000) });
  await connectionOf(app).query.updateTable('autoRepeats').set({ nextScheduleDate: `${YEAR}-02-28` }).where('id', '=', id).execute();
  expect(await service.run(id, `${YEAR}-02-28`)).toMatchObject({ made: 1 });
  expect(await made(app, id)).toHaveLength(1);
});

test('submit on creation approves the copy', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w, { submitOnCreation: true });
  await app.container.resolve(autoRepeatServiceToken).run(id, `${YEAR}-02-28`);
  const [copy] = await made(app, id);
  expect(copy!.status).toBe('approved');
});

test('the end date stops the repeat and lets the source go', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id, source } = await repeat(app, w, { endDate: `${YEAR}-03-31` });
  await connectionOf(app).query.updateTable('autoRepeats').set({ repeatStatus: 'active', nextScheduleDate: `${YEAR}-02-28` }).where('id', '=', id).execute();
  const service = app.container.resolve(autoRepeatServiceToken);
  await service.run(id, `${YEAR}-02-28`);
  await service.run(id, `${YEAR}-03-31`);
  expect(await made(app, id)).toHaveLength(2);
  // The date after the end date is not taken: it stays on the last one until the end date has passed, then the record is completed.
  expect(String((await row(app, 'autoRepeats', id)).nextScheduleDate).slice(0, 10)).toBe(`${YEAR}-03-31`);
  await service.run(id, `${YEAR}-04-30`);
  const stored = await row(app, 'autoRepeats', id);
  expect(stored.repeatStatus).toBe('completed');
  expect((await row(app, 'journalEntries', source)).autoRepeat).toBeNull();
});

test('a failure disables the repeat, clears its next date, and tells its owner', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w);
  const toPerson = vi.spyOn(mailerOf(app), 'toPerson').mockResolvedValue(undefined as never);
  vi.spyOn(app.container.resolve(documentServiceToken), 'create').mockRejectedValueOnce(new Error('boom'));
  expect(await app.container.resolve(autoRepeatServiceToken).run(id, `${YEAR}-02-28`)).toMatchObject({ failed: 1, made: 0 });
  const stored = await row(app, 'autoRepeats', id);
  expect(stored).toMatchObject({ disabled: true, repeatStatus: 'disabled', nextScheduleDate: null });
  expect(String(stored.lastError)).toContain('boom');
  expect(toPerson).toHaveBeenCalledWith('autoRepeatFailed', expect.objectContaining({ referenceId: id }));
});

test('when the owner can no longer read the source the date is skipped, logged, and the repeat goes on', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w);
  const stranger = await connectionOf(app).query.selectFrom('user').select(['id']).where('name', '=', 'stranger').executeTakeFirstOrThrow<{ id: string }>();
  await connectionOf(app).query.updateTable('autoRepeats').set({ ownerId: stranger.id }).where('id', '=', id).execute();
  expect(await app.container.resolve(autoRepeatServiceToken).run(id, `${YEAR}-02-28`)).toMatchObject({ skipped: 1, made: 0 });
  const stored = await row(app, 'autoRepeats', id);
  expect(stored.repeatStatus).toBe('active');
  expect(String(stored.lastError)).toContain('Auto repeat skipped');
  expect(String(stored.nextScheduleDate).slice(0, 10)).toBe(`${YEAR}-03-31`);
  expect(await made(app, id)).toHaveLength(0);
});

test('the creation notice goes to the recipients through the mailer (spied)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w, { notifyByEmail: true, recipients: 'khach@example.test', subject: 'Bút toán {{ doc.name }}' });
  const email = vi.spyOn(mailerOf(app), 'email').mockResolvedValue({ queued: ['khach@example.test'] } as never);
  await app.container.resolve(autoRepeatServiceToken).run(id, `${YEAR}-02-28`);
  expect(email).toHaveBeenCalledTimes(1);
  expect(email.mock.calls[0]![0]).toBe('autoRepeatCreated');
  expect(email.mock.calls[0]![1]).toMatchObject({ to: ['khach@example.test'] });
});

test('the auto repeat routes: schedule and runs answer, and each is guarded', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const { id } = await repeat(app, w, { endDate: `${YEAR}-05-31` });
  await connectionOf(app).query.updateTable('autoRepeats').set({ repeatStatus: 'active', nextScheduleDate: `${YEAR}-02-28` }).where('id', '=', id).execute();
  const schedule = await call(w.admin, `/accounting/autoRepeats/${id}/schedule`);
  expect(schedule.status).toBe(200);
  expect(schedule.body.data.map((item: Row) => item.scheduledDate)).toEqual([`${YEAR}-02-28`, `${YEAR}-03-31`, `${YEAR}-04-30`, `${YEAR}-05-31`]);
  await app.container.resolve(autoRepeatServiceToken).run(id, `${YEAR}-02-28`);
  const runs = await call(w.admin, `/accounting/autoRepeats/${id}/runs`);
  expect(runs.status).toBe(200);
  expect(runs.body.data.length).toBe(1);
  // Each made document comes with its type and number, so the run tab can name and open it.
  for (const item of runs.body.data as Row[]) {
    expect(item.documentType).toBe('journalEntry');
    expect(typeof item.documentNumber === 'string' || item.documentNumber === null).toBe(true);
    expect(item.documentId).toBeTruthy();
  }
  // "Create now" is not in ERPNext: there is no such route.
  expect((await call(w.admin, `/accounting/autoRepeats/${id}/run`, send(undefined))).status).toBe(404);
  for (const url of [`/accounting/autoRepeats/${id}/schedule`, `/accounting/autoRepeats/${id}/runs`]) {
    expect((await anonymous(testApp, url)).status).toBe(401);
    expect((await call(w.stranger, url)).status).toBe(403);
  }
  expect((await call(w.admin, '/accounting/autoRepeats/nope/schedule')).status).toBe(404);
});

test('the payment entry repeats too: its copy drops the clearance date and keeps the amount', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const payment = await create(
    w.admin,
    'paymentEntry',
    { paymentType: 'receive', postingDate: `${YEAR}-01-31`, partyType: 'customer', party: w.customer, paidFrom: w.acc['113'], paidTo: w.acc['111'], paidAmount: 100_000, receivedAmount: 100_000 },
  );
  const id = await create(w.admin, 'autoRepeat', { referenceDoctype: 'paymentEntry', referenceDocument: payment, frequency: 'monthly', startDate: `${YEAR}-01-31` });
  await connectionOf(app).query.updateTable('autoRepeats').set({ nextScheduleDate: `${YEAR}-02-28`, repeatStatus: 'active' }).where('id', '=', id).execute();
  const result = await app.container.resolve(autoRepeatServiceToken).run(id, `${YEAR}-02-28`);
  expect(result.made + result.failed).toBe(1);
  const copies = await connectionOf(app).query.selectFrom('paymentEntries').selectAll().where('autoRepeat', '=', id).where('id', '!=', payment).execute<Row>();
  expect(copies).toHaveLength(1);
  expect(Number(copies[0]!.paidAmount)).toBe(100_000);
  expect(String(copies[0]!.postingDate).slice(0, 10)).toBe(`${YEAR}-02-28`);
  void step;
});

// ---- Assign To (F61: `assignee` and `generate_separate_documents_for_each_assignee`) -----------------------------------
const people = async (app: Parameters<typeof world>[0]): Promise<string[]> =>
  (
    await connectionOf(app)
      .query.selectFrom('user')
      .select(['id'])
      .orderBy('id')
      .limit(2)
      .execute<{ id: string }>()
  ).map((user) => user.id);

const todosOf = async (app: Parameters<typeof world>[0], documents: readonly Row[]): Promise<Row[]> =>
  connectionOf(app)
    .query.selectFrom('todos')
    .selectAll()
    .where('referenceType', '=', 'journalEntry')
    .where('referenceName', 'in', documents.map((document) => String(document.id)))
    .where('status', '=', 'open')
    .execute<Row>();

test('with assignees the copy is given to all of them as one document', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const [first, second] = await people(app);
  const { id } = await repeat(app, w, {}, undefined).then(async (made_) => {
    // The assignee rows are written with the record: put them on the record the helper made.
    await connectionOf(app)
      .query.insertInto('autoRepeatAssignees')
      .values([
        { id: 'ara-1', documentId: made_.id, sort: 0, user: first },
        { id: 'ara-2', documentId: made_.id, sort: 1, user: second },
      ])
      .execute();
    return made_;
  });
  const service = app.container.resolve(autoRepeatServiceToken);
  expect(await service.run(id, `${YEAR}-02-28`)).toMatchObject({ made: 1 });
  const copies = await made(app, id);
  expect(copies).toHaveLength(1);
  const todos = await todosOf(app, copies);
  expect(todos.map((todo) => todo.allocatedTo).sort()).toEqual([first, second].sort());
  // The description is the number of the document (`new_doc.get_title()`).
  expect(todos.every((todo) => todo.description === copies[0]!.number)).toBe(true);
});

test('with the separate flag each assignee gets a document of their own', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const [first, second] = await people(app);
  const made_ = await repeat(app, w, { generateSeparateDocumentsForEachAssignee: true });
  await connectionOf(app)
    .query.insertInto('autoRepeatAssignees')
    .values([
      { id: 'arb-1', documentId: made_.id, sort: 0, user: first },
      { id: 'arb-2', documentId: made_.id, sort: 1, user: second },
    ])
    .execute();
  const service = app.container.resolve(autoRepeatServiceToken);
  expect(await service.run(made_.id, `${YEAR}-02-28`)).toMatchObject({ made: 1 });
  const copies = await made(app, made_.id);
  expect(copies).toHaveLength(2);
  const todos = await todosOf(app, copies);
  expect(todos).toHaveLength(2);
  expect(new Set(todos.map((todo) => todo.referenceName)).size).toBe(2);
  // A claim of a process that died after making both is taken over: nothing is made twice.
  await (await knexOf(app))('auto_repeat_runs').where({ auto_repeat: made_.id }).update({ run_status: 'claimed', claimed_at: new Date(Date.now() - 3_600_000) });
  await connectionOf(app).query.updateTable('autoRepeats').set({ nextScheduleDate: `${YEAR}-02-28` }).where('id', '=', made_.id).execute();
  expect(await service.run(made_.id, `${YEAR}-02-28`)).toMatchObject({ made: 1 });
  expect(await made(app, made_.id)).toHaveLength(2);
  expect(await todosOf(app, copies)).toHaveLength(2);
});
