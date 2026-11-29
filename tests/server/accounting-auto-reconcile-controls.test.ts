// @vitest-environment node
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { expect } from 'vitest';

import { autoReconcileServiceToken } from '../../server/accounting/auto-reconcile.js';
import {
  ACCOUNTING_SCHEDULES,
  autoReconcileScheduleJob,
} from '../../server/accounting/schedules.js';
import {
  TODAY,
  YEAR,
  call,
  connectionOf,
  create,
  invoice,
  knexOf,
  linesOf,
  payment,
  row,
  send,
  step,
  test,
  world,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B13 patch (B14 step 0): the automatic reconciliation next to the closed period and the frozen date, and the schedule that starts it.
 *
 * ERPNext's `reconcile_against_document` (accounts/utils.py) rewrites no general ledger line of a payment or an invoice, so a closed
 * period and the frozen date do not stop a receipt from being allocated to an invoice. They stop the thing the tool writes: the
 * debit or credit note of a return invoice (a journal entry dated on the day of the run). The batch of the job is the manual tool's
 * own `reconcile`, so it answers the same way: the plain pair goes through, the pair that needs a note is refused with the reason of
 * the guard, written to the document's error log, and left after three tries.
 */
const setting = async (w: World, values: Row) =>
  expect(
    (await call(w.admin, '/accounting/settings', send(values, 'PUT'))).status,
  ).toBe(200);
const company = (w: World, values: Row) =>
  call(w.admin, '/accounting/company', send(values, 'PUT'));

async function process(w: World, customer: string): Promise<string> {
  const made = await call(
    w.admin,
    '/documents/processPaymentReconciliation/records',
    send({
      values: {
        partyType: 'customer',
        party: customer,
        receivablePayableAccount: w.acc['113'],
      },
    }),
  );
  expect(made.status).toBe(201);
  const done = await step(
    w,
    'processPaymentReconciliation',
    made.body.data.id,
    'submit',
  );
  expect(done.status).toBe(200);
  return made.body.data.id;
}
const outstanding = async (app: Parameters<typeof connectionOf>[0], id: string) =>
  Number((await row(app, 'salesInvoices', id)).outstandingAmount);
const doc = (app: Parameters<typeof connectionOf>[0], id: string) =>
  row(app, 'processPaymentReconciliations', id);

/** A customer with an invoice of 2M, a return of 400k against it (a credit note is owed) and a receipt of 1M. */
async function stock(w: World, name: string) {
  const customer = await create(w.admin, 'customer', { name: `[e2e] ${name}` });
  const owed = await invoice(w, 'salesInvoice', 2_000_000, {
    customer,
    postingDate: `${YEAR}-06-01`,
  });
  const returned = await invoice(
    w,
    'salesInvoice',
    0,
    { customer, isReturn: true, returnAgainst: owed, postingDate: `${YEAR}-06-05` },
    { items: [{ values: { itemCode: w.item, qty: -1, rate: 400_000 } }] },
  );
  const receipt = await payment(w, {
    paymentType: 'receive',
    amount: 1_000_000,
    party: customer,
    values: { postingDate: `${YEAR}-06-10` },
  });
  return { customer, owed, returned, receipt };
}

test('the frozen date stops the note of a return, not the receipt: the job ends partially reconciled, with the guard written to its log', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const stocked = await stock(w, 'Ngày khoá');
  const id = await process(w, stocked.customer);
  expect((await company(w, { accountsFrozenTillDate: TODAY })).status).toBe(200);
  try {
    expect(await auto.run(id)).toBe('partiallyReconciled');
  } finally {
    expect((await company(w, { accountsFrozenTillDate: null })).status).toBe(200);
  }
  // The receipt was allocated (1M of the 2M), the return was not (its note is dated today, in the frozen days).
  expect(await outstanding(app, stocked.owed)).toBe(1_000_000);
  const document = await doc(app, id);
  expect(document.reconciliationStatus).toBe('partiallyReconciled');
  expect(String(document.errorLog)).toContain(
    'not authorized to add or update entries dated on or before',
  );
  const log = await connectionOf(app)
    .query.selectFrom('processPaymentReconciliationLogs')
    .selectAll()
    .where('processPr', '=', id)
    .executeTakeFirstOrThrow<Row>();
  const failed = (
    await linesOf(app, 'processPaymentReconciliationLogAllocations', String(log.id))
  ).filter((item) => !item.reconciled);
  expect(failed.map((item) => Number(item.attempts))).toEqual([3]);
  // Three tries, then the pair is left: lifting the freeze does not make the job retry it (as the document says, it is `partiallyReconciled`).
  expect(await outstanding(app, stocked.owed)).toBe(1_000_000);
});

test('a closed period stops the note of a return the same way, and the plain receipt of the closed days still reconciles', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const stocked = await stock(w, 'Kỳ đóng');
  const id = await process(w, stocked.customer);
  // Every day of the year up to today is closed for journal entries (a period starts with every type closed).
  const period = await call(
    w.admin,
    '/documents/accountingPeriod/records',
    send({
      values: {
        name: `[e2e] đóng đến nay ${Date.now()}`,
        startDate: `${YEAR}-01-01`,
        endDate: TODAY,
      },
    }),
  );
  expect(period.status).toBe(201);
  expect(await auto.run(id)).toBe('partiallyReconciled');
  expect(await outstanding(app, stocked.owed)).toBe(1_000_000);
  expect(String((await doc(app, id)).errorLog)).toContain(
    'within the closed Accounting Period',
  );
  const removed = await call(
    w.admin,
    `/documents/accountingPeriod/records/${period.body.data.id}`,
    send(undefined, 'DELETE'),
  );
  expect(removed.status).toBeLessThan(300);
});

test('the schedule is registered on the jobs executor, and its job does nothing while Auto Reconciliation is off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const executor = app.container
    .resolve(jobExecutorServiceToken)
    .getScheduleExecutor(ACCOUNTING_SCHEDULES.repost);
  const registered = await executor.getJob(ACCOUNTING_SCHEDULES.autoReconcile);
  expect(registered).toBeDefined();
  expect(registered?.jobName).toBe('autoReconcile');
  const job = autoReconcileScheduleJob(() =>
    app.container.resolve(autoReconcileServiceToken),
  );
  expect(job.options).toEqual({ every: 60_000 });
  const context = {
    jobId: 'test',
    scheduledAt: new Date(),
    runAt: new Date(),
    signal: new AbortController().signal,
  };
  const customer = await create(w.admin, 'customer', { name: '[e2e] Lịch' });
  const owed = await invoice(w, 'salesInvoice', 3_000_000, {
    customer,
    postingDate: `${YEAR}-06-01`,
  });
  await payment(w, {
    paymentType: 'receive',
    amount: 1_000_000,
    party: customer,
    values: { postingDate: `${YEAR}-06-10` },
  });
  // Every minute is a minute of the trigger, so the job below would start the document if the setting let it.
  await setting(w, { autoReconcilePayments: false, autoReconciliationJobTrigger: 1 });
  const id = await process(w, customer);
  await job.execute(context);
  expect((await doc(app, id)).reconciliationStatus).toBe('queued');
  expect(await outstanding(app, owed)).toBe(3_000_000);
  // On: the same job starts it (the run is carried by the sweep, so wait for the document to leave the queue).
  await setting(w, { autoReconcilePayments: true });
  await job.execute(context);
  await expect
    .poll(async () => (await doc(app, id)).reconciliationStatus, { timeout: 20_000 })
    .toBe('completed');
  expect(await outstanding(app, owed)).toBe(2_000_000);
  await setting(w, { autoReconciliationJobTrigger: 15 });
});
