// @vitest-environment node
import { expect, vi } from 'vitest';

import { autoReconcileServiceToken } from '../../server/accounting/auto-reconcile.js';
import {
  allocateEntries,
  reconciliationServiceToken,
} from '../../server/accounting/reconciliation.js';
import {
  YEAR,
  anonymous,
  call,
  connectionOf,
  create,
  invoice,
  knexOf,
  linesOf,
  payment,
  reasonOf,
  row,
  send,
  step,
  test,
  world,
  type Row,
  type World,
} from './accounting-b13-world.js';

/**
 * B13, automatic reconciliation (gd2-so-ky-chieu.md 7; ERPNext process_payment_reconciliation.py): a document that names a party,
 * approved and queued; a job that pairs its payments and invoices oldest first and reconciles a payment's pairs at a time through
 * the manual tool's own service; pause and resume; a dead process's document carried on by another; one process at a time; the
 * manual button blocked while a job runs; the queue's rule of one document for each party.
 */
const setting = async (w: World, values: Row) =>
  expect(
    (await call(w.admin, '/accounting/settings', send(values, 'PUT'))).status,
  ).toBe(200);

async function party(w: World, name: string): Promise<string> {
  return create(w.admin, 'customer', { name: `[e2e] ${name}` });
}

/** A process for a party, approved (queued). */
async function process(w: World, customer: string, extra: Row = {}): Promise<string> {
  const made = await call(
    w.admin,
    '/documents/processPaymentReconciliation/records',
    send({
      values: {
        partyType: 'customer',
        party: customer,
        receivablePayableAccount: w.acc['113'],
        ...extra,
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await step(w, 'processPaymentReconciliation', made.body.data.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return made.body.data.id;
}

/** Invoices 4M and 5M (the older first) and receipts of 6M and 1M for one customer. */
async function stock(w: World, customer: string) {
  const first = await invoice(w, 'salesInvoice', 4_000_000, { customer, postingDate: `${YEAR}-06-01` });
  const second = await invoice(w, 'salesInvoice', 5_000_000, { customer, postingDate: `${YEAR}-06-10` });
  const big = await payment(w, { paymentType: 'receive', amount: 6_000_000, party: customer, values: { postingDate: `${YEAR}-06-12` } });
  const small = await payment(w, { paymentType: 'receive', amount: 1_000_000, party: customer, values: { postingDate: `${YEAR}-06-13` } });
  return { first, second, big, small };
}
const outstanding = async (app: Parameters<typeof knexOf>[0], id: string) =>
  Number((await row(app, 'salesInvoices', id)).outstandingAmount);
const doc = (app: Parameters<typeof knexOf>[0], id: string) =>
  row(app, 'processPaymentReconciliations', id);
const logOf = async (app: Parameters<typeof knexOf>[0], id: string) =>
  (await connectionOf(app)
    .query.selectFrom('processPaymentReconciliationLogs')
    .selectAll()
    .where('processPr', '=', id)
    .executeTakeFirstOrThrow()) as Row;

test('the job pairs oldest first, reconciles a payment at a time, and ends where the manual tool ends', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const reconciliation = app.container.resolve(reconciliationServiceToken);
  const spy = vi.spyOn(reconciliation, 'reconcile');
  // The manual way, for another customer with the same stock.
  const manualCustomer = await party(w, 'Thủ công');
  const manual = await stock(w, manualCustomer);
  const entries = await call(
    w.admin,
    `/accounting/reconciliation/entries?${new URLSearchParams({ partyType: 'customer', party: manualCustomer, receivablePayableAccount: w.acc['113'] })}`,
  );
  expect(entries.status).toBe(200);
  const pairs = allocateEntries(entries.body.data.payments, entries.body.data.invoices);
  expect(
    (
      await call(
        w.admin,
        '/accounting/reconciliation/reconcile',
        send({
          partyType: 'customer',
          party: manualCustomer,
          receivablePayableAccount: w.acc['113'],
          allocations: pairs,
        }),
      )
    ).status,
  ).toBe(200);
  spy.mockClear();
  // The automatic way.
  const customer = await party(w, 'Tự động');
  const stocked = await stock(w, customer);
  const id = await process(w, customer);
  expect((await doc(app, id)).reconciliationStatus).toBe('queued');
  expect(await auto.run(id)).toBe('completed');
  expect(await outstanding(app, stocked.first)).toBe(await outstanding(app, manual.first));
  expect(await outstanding(app, stocked.second)).toBe(await outstanding(app, manual.second));
  // 7M of receipts against 9M of invoices: the older one is cleared, 2M of the newer is left.
  expect(await outstanding(app, stocked.first)).toBe(0);
  expect(await outstanding(app, stocked.second)).toBe(2_000_000);
  // Three pairs (6M: 4M and 2M; 1M: 1M of the second), two payments: two batches.
  const log = await logOf(app, id);
  expect(log.status).toBe('reconciled');
  expect(Number(log.totalAllocations)).toBe(3);
  expect(Number(log.reconciledEntries)).toBe(3);
  expect(spy).toHaveBeenCalledTimes(2);
  const allocations = await linesOf(app, 'processPaymentReconciliationLogAllocations', String(log.id));
  expect(allocations.map((item) => Number(item.allocatedAmount))).toEqual([4_000_000, 2_000_000, 1_000_000]);
  expect(allocations.every((item) => item.reconciled)).toBe(true);
  expect((await doc(app, id)).reconciliationStatus).toBe('completed');
  spy.mockRestore();
});

test('a party with nothing to pair is completed with no allocations', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const customer = await party(w, 'Trống');
  const id = await process(w, customer);
  expect(await app.container.resolve(autoReconcileServiceToken).run(id)).toBe('completed');
  const log = await logOf(app, id);
  expect(Number(log.totalAllocations)).toBe(0);
  expect(log.allocated).toBeTruthy();
});

test('pause stops after the batch it is on, and resume carries on', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const customer = await party(w, 'Tạm dừng');
  const stocked = await stock(w, customer);
  const id = await process(w, customer);
  const reconciliation = app.container.resolve(reconciliationServiceToken);
  const original = reconciliation.reconcile.bind(reconciliation);
  const spy = vi.spyOn(reconciliation, 'reconcile').mockImplementationOnce(async (...args) => {
    const result = await original(...args);
    await auto.pause(id);
    return result;
  });
  expect(await auto.run(id)).toBe('paused');
  let log = await logOf(app, id);
  expect(log.status).toBe('paused');
  expect(Number(log.reconciledEntries)).toBe(2);
  expect(Number(log.totalAllocations)).toBe(3);
  expect(await outstanding(app, stocked.second)).toBe(3_000_000);
  // Resume through the route.
  const resumed = await call(w.admin, `/accounting/processPaymentReconciliations/${id}/start`, send(undefined));
  expect({ status: resumed.status, error: resumed.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect(resumed.body.data.status).toBe('completed');
  log = await logOf(app, id);
  expect(Number(log.reconciledEntries)).toBe(3);
  expect(await outstanding(app, stocked.second)).toBe(2_000_000);
  const progress = await call(w.admin, `/accounting/processPaymentReconciliations/${id}/progress`);
  expect(progress.body.data).toMatchObject({ status: 'completed', processed: 3, total: 3 });
  spy.mockRestore();
});

test('a document its process left running is carried on by another process once the lease is over', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const customer = await party(w, 'Chết tiến trình');
  const stocked = await stock(w, customer);
  const id = await process(w, customer);
  const reconciliation = app.container.resolve(reconciliationServiceToken);
  const original = reconciliation.reconcile.bind(reconciliation);
  // The first batch is applied; then "the process dies": the second never happens.
  const spy = vi.spyOn(reconciliation, 'reconcile').mockImplementationOnce(async (...args) => {
    const result = await original(...args);
    spy.mockImplementation(() => Promise.reject(new Error('process died')));
    return result;
  });
  await auto.run(id);
  spy.mockRestore();
  // Whatever the dead process did, its lease still names it and is fresh: another process does not touch the document.
  const knex = await knexOf(app);
  await knex('process_payment_reconciliations').where('id', id).update({
    reconciliation_status: 'running',
    run_token: 'dead-process',
    run_claimed_at: new Date(),
  });
  await knex('process_payment_reconciliation_log_allocations').update({ attempts: 0, last_error: null });
  const calls = vi.spyOn(reconciliation, 'reconcile');
  expect(await auto.run(id)).toBe('running');
  expect(calls).not.toHaveBeenCalled();
  await auto.sweep();
  expect(calls).not.toHaveBeenCalled();
  // The lease runs out: the sweep carries the document on from the batches not yet reconciled.
  await knex('process_payment_reconciliations').where('id', id).update({
    run_claimed_at: new Date(Date.now() - 3 * 3600_000),
  });
  await auto.sweep();
  expect((await doc(app, id)).reconciliationStatus).toBe('completed');
  expect(await outstanding(app, stocked.first)).toBe(0);
  expect(await outstanding(app, stocked.second)).toBe(2_000_000);
  calls.mockRestore();
});

test('two processes at once: the document is worked on once', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const reconciliation = app.container.resolve(reconciliationServiceToken);
  const customer = await party(w, 'Hai tiến trình');
  const stocked = await stock(w, customer);
  const id = await process(w, customer);
  const spy = vi.spyOn(reconciliation, 'reconcile');
  const results = await Promise.all([auto.run(id), auto.run(id), auto.run(id)]);
  expect(results.every((status) => ['completed', 'running'].includes(status))).toBe(true);
  expect(spy).toHaveBeenCalledTimes(2);
  expect((await doc(app, id)).reconciliationStatus).toBe('completed');
  expect(await outstanding(app, stocked.second)).toBe(2_000_000);
  const logs = await connectionOf(app)
    .query.selectFrom('processPaymentReconciliationLogs')
    .select(['id'])
    .where('processPr', '=', id)
    .execute();
  expect(logs).toHaveLength(1);
  spy.mockRestore();
});

test('a batch that fails is tried again, then left; the process ends partially reconciled with the error written', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const reconciliation = app.container.resolve(reconciliationServiceToken);
  const customer = await party(w, 'Lỗi một lô');
  const stocked = await stock(w, customer);
  const id = await process(w, customer);
  const original = reconciliation.reconcile.bind(reconciliation);
  const spy = vi.spyOn(reconciliation, 'reconcile').mockImplementation(async (...args) => {
    // The big payment's pairs are the ones that fail.
    if (args[1].allocations.some((item) => item.referenceName === stocked.big))
      throw new Error('a period is closed');
    return original(...args);
  });
  expect(await auto.run(id)).toBe('partiallyReconciled');
  const log = await logOf(app, id);
  expect(log.status).toBe('partiallyReconciled');
  expect(Number(log.reconciledEntries)).toBe(1);
  expect(String((await doc(app, id)).errorLog)).toContain('a period is closed');
  const failed = (await linesOf(app, 'processPaymentReconciliationLogAllocations', String(log.id))).filter((item) => !item.reconciled);
  expect(failed.map((item) => Number(item.attempts))).toEqual([3, 3]);
  // 3 tries of the failing batch and 1 of the other.
  expect(spy).toHaveBeenCalledTimes(4);
  spy.mockRestore();
  // Nothing reconciled at all: failed.
  const other = await party(w, 'Lỗi hết');
  await stock(w, other);
  const second = await process(w, other);
  const all = vi.spyOn(reconciliation, 'reconcile').mockRejectedValue(new Error('refused'));
  expect(await auto.run(second)).toBe('failed');
  all.mockRestore();
});

test('Auto Reconciliation off: nothing starts and nothing is queued by the schedule', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: false });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const customer = await party(w, 'Tắt');
  await stock(w, customer);
  const id = await process(w, customer);
  const refused = await call(w.admin, `/accounting/processPaymentReconciliations/${id}/start`, send(undefined));
  expect(refused.status).toBe(400);
  expect(reasonOf(refused)).toBe('ACCOUNTING_AUTORECON_DISABLED');
  await auto.sweep(new Date(2026, 0, 1, 10, 0));
  expect((await doc(app, id)).reconciliationStatus).toBe('queued');
  await setting(w, { autoReconcilePayments: true });
});

test('the schedule starts the queued documents: the newest of one party, at the minutes of the cron', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true, autoReconciliationJobTrigger: 15 });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const customer = await party(w, 'Hàng chờ');
  const stocked = await stock(w, customer);
  const older = await process(w, customer);
  const newer = await process(w, customer);
  // Minute 7 is not a minute of 0/15: nothing is started.
  await auto.sweep(new Date(2026, 0, 1, 10, 7));
  expect((await doc(app, older)).reconciliationStatus).toBe('queued');
  expect((await doc(app, newer)).reconciliationStatus).toBe('queued');
  // Minute 30 is: one document for the filters, the newest.
  await auto.sweep(new Date(2026, 0, 1, 10, 30));
  const states = [
    (await doc(app, older)).reconciliationStatus,
    (await doc(app, newer)).reconciliationStatus,
  ];
  expect(states).toEqual(['queued', 'completed']);
  expect(await outstanding(app, stocked.second)).toBe(2_000_000);
  // The older one now finds nothing to pair.
  expect(await auto.run(older)).toBe('completed');
});

test('the manual button is blocked while a job runs for the same party, only when Auto Reconciliation is on', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const customer = await party(w, 'Chặn tay');
  await stock(w, customer);
  const id = await process(w, customer);
  const body = {
    partyType: 'customer',
    party: customer,
    receivablePayableAccount: w.acc['113'],
    allocations: [
      { referenceType: 'paymentEntry', referenceName: 'x', invoiceType: 'salesInvoice', invoiceNumber: 'y', allocatedAmount: 1 },
    ],
  };
  // Queued is not running: the manual tool answers on its own terms (the pair is not real).
  const open = await call(w.admin, '/accounting/reconciliation/reconcile', send(body));
  expect(reasonOf(open)).not.toBe('ACCOUNTING_AUTORECON_FILTER_RUNNING');
  await auto.pause(id);
  await (await knexOf(app))('process_payment_reconciliations').where('id', id).update({ reconciliation_status: 'running' });
  const blocked = await call(w.admin, '/accounting/reconciliation/reconcile', send(body));
  expect(blocked.status).toBe(400);
  expect(reasonOf(blocked)).toBe('ACCOUNTING_AUTORECON_FILTER_RUNNING');
  await setting(w, { autoReconcilePayments: false });
  const free = await call(w.admin, '/accounting/reconciliation/reconcile', send(body));
  expect(reasonOf(free)).not.toBe('ACCOUNTING_AUTORECON_FILTER_RUNNING');
  await setting(w, { autoReconcilePayments: true });
  await (await knexOf(app))('process_payment_reconciliations').where('id', id).update({ reconciliation_status: 'paused' });
  const paused = await call(w.admin, '/accounting/reconciliation/reconcile', send(body));
  expect(reasonOf(paused)).toBe('ACCOUNTING_AUTORECON_FILTER_RUNNING');
});

test('cancelling: refused while running, otherwise the document and its log are cancelled', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const auto = app.container.resolve(autoReconcileServiceToken);
  const customer = await party(w, 'Huỷ');
  await stock(w, customer);
  const id = await process(w, customer);
  await (await knexOf(app))('process_payment_reconciliations').where('id', id).update({ reconciliation_status: 'running' });
  const refused = await step(w, 'processPaymentReconciliation', id, 'cancel');
  expect(refused.status).toBe(400);
  expect(reasonOf(refused)).toBe('ACCOUNTING_AUTORECON_RUNNING');
  await (await knexOf(app))('process_payment_reconciliations').where('id', id).update({ reconciliation_status: 'queued' });
  expect(await auto.pause(id)).toBe('paused');
  expect((await step(w, 'processPaymentReconciliation', id, 'cancel')).status).toBe(200);
  expect((await doc(app, id)).reconciliationStatus).toBe('cancelled');
  const again = await call(w.admin, `/accounting/processPaymentReconciliations/${id}/start`, send(undefined));
  expect(reasonOf(again)).toBe('ACCOUNTING_AUTORECON_NOT_APPROVED');
});

test('the form is checked: the party, the accounts and the dates', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const customer = await party(w, 'Kiểm');
  const save = (values: Row) =>
    call(
      w.admin,
      '/documents/processPaymentReconciliation/records',
      send({ values: { partyType: 'customer', party: customer, receivablePayableAccount: w.acc['113'], ...values } }),
    );
  expect(reasonOf(await save({ party: 'nope' }))).toBe('ACCOUNTING_AUTORECON_PARTY');
  expect(reasonOf(await save({ receivablePayableAccount: w.acc['111'] }))).toBe('ACCOUNTING_AUTORECON_ACCOUNT');
  expect(reasonOf(await save({ bankCashAccount: w.acc['113'] }))).toBe('ACCOUNTING_AUTORECON_BANK_ACCOUNT');
  expect(reasonOf(await save({ fromInvoiceDate: '2026-02-01', toInvoiceDate: '2026-01-01' }))).toBe('ACCOUNTING_AUTORECON_DATES');
  const settings = await call(w.admin, '/accounting/settings', send({ autoReconciliationJobTrigger: 0 }, 'PUT'));
  expect(settings.status).toBe(400);
  const queue = await call(w.admin, '/accounting/settings', send({ reconciliationQueueSize: 4 }, 'PUT'));
  expect(queue.status).toBe(400);
});

test('who may do what: no sign-in is 401, no role is 403, and the log is read-only', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await setting(w, { autoReconcilePayments: true });
  const customer = await party(w, 'Quyền');
  await stock(w, customer);
  const id = await process(w, customer);
  for (const [method, url] of [
    ['POST', `/accounting/processPaymentReconciliations/${id}/start`],
    ['POST', `/accounting/processPaymentReconciliations/${id}/pause`],
    ['GET', `/accounting/processPaymentReconciliations/${id}/progress`],
    ['GET', `/accounting/processPaymentReconciliations/${id}/log`],
  ] as const) {
    expect((await anonymous(testApp, url)).status).toBe(401);
    const denied = await call(w.stranger, url, method === 'POST' ? send(undefined) : undefined);
    expect(denied.status).toBe(403);
    expect(reasonOf(denied)).toBe('ACTION_DENIED');
  }
  expect(
    (await call(w.stranger, '/documents/processPaymentReconciliation/records', send({ values: {} }))).status,
  ).toBe(403);
  const log = await call(w.admin, `/accounting/processPaymentReconciliations/${id}/log`);
  expect(log.status).toBe(200);
  expect(log.body.data.log).toBeNull();
  const paused = await call(w.admin, `/accounting/processPaymentReconciliations/${id}/pause`, send(undefined));
  expect(paused.body.data.status).toBe('paused');
});
