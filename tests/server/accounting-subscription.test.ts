// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { afterEach, expect, vi } from 'vitest';

import { addDays } from '../../server/accounting/date-math.js';
import { readCompany } from '../../server/accounting/company.js';
import { subscriptionServiceToken } from '../../server/accounting/subscription-service.js';
import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  create,
  knexOf,
  payment,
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
 * B14: the subscription (ERPNext `subscription.py`, `subscription_plan.py`), through the document routes, the service and the
 * invoices it makes, on the real database. Dates the job works on are passed in, so no test depends on the day it runs. The periods
 * are in `YEAR`, where the world has a fiscal year.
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

type App = Parameters<typeof world>[0];
const day = (month: number, date: number): string =>
  `${YEAR}-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;
const iso = (value: unknown): string => String(value).slice(0, 10);

/** A monthly plan at a fixed price (1 000 000), in the company currency. */
async function plan(app: App, w: World, values: Row = {}): Promise<string> {
  const company = await readCompany(connectionOf(app));
  return create(w.admin, 'subscriptionPlan', {
    name: `[e2e] Gói ${Math.random().toString(36).slice(2, 7)}`,
    currency: company.defaultCurrency,
    item: w.item,
    priceDetermination: 'fixedRate',
    cost: 1_000_000,
    billingInterval: 'month',
    billingIntervalCount: 1,
    ...values,
  });
}

/**
 * The save bills a subscription at once (`after_insert`), by today's real date. Most tests here work the sweep by dates they pass in, so
 * the save-time billing is switched off for them; the tests of the save itself pass `billOnSave`.
 */
async function subscribe(
  app: App,
  w: World,
  plans: { plan: string; qty?: number }[],
  values: Row = {},
  billOnSave = false,
): Promise<string> {
  if (!billOnSave) vi.spyOn(service(app), 'afterInsert').mockResolvedValue();
  return create(
    w.admin,
    'subscription',
    { partyType: 'customer', party: w.customer, startDate: day(3, 1), ...values },
    { lines: { plans: plans.map((item) => ({ values: { plan: item.plan, qty: item.qty ?? 1 } })) } },
  );
}
const invoicesOf = (app: App, id: string) =>
  connectionOf(app)
    .query.selectFrom('salesInvoices')
    .selectAll()
    .where('subscription', '=', id)
    .orderBy('fromDate')
    .execute<Row>();
const service = (app: App) => app.container.resolve(subscriptionServiceToken);

// ---- Plans and the save of a subscription -----------------------------------------------------------------------------

test('a plan refuses an interval count below 1 and a price list plan with no price list', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const company = await readCompany(connectionOf(app));
  const base = { name: '[e2e] Gói sai', currency: company.defaultCurrency, item: w.item, priceDetermination: 'fixedRate', cost: 1, billingInterval: 'month' };
  const zero = await call(w.admin, '/documents/subscriptionPlan/records', send({ values: { ...base, billingIntervalCount: 0 } }));
  expect(zero.status).toBe(400);
  const noList = await call(w.admin, '/documents/subscriptionPlan/records', send({ values: { ...base, billingIntervalCount: 1, priceDetermination: 'basedOnPriceList' } }));
  expect(reasonOf(noList)).toBe('ACCOUNTING_SUBPLAN_PRICE');
});

test('a subscription starts on its first period, active, with nothing billed yet', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  const stored = await row(app, 'subscriptions', id);
  expect(iso(stored.nextBillingPeriodStart)).toBe(day(3, 1));
  expect(iso(stored.nextBillingPeriodEnd)).toBe(day(3, 31));
  expect(stored.subscriptionStatus).toBe('active');
  expect(await invoicesOf(app, id)).toHaveLength(0);
});

test('the save refuses what ERPNext refuses', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const monthly = await plan(app, w);
  const yearly = await plan(app, w, { billingInterval: 'year' });
  const attempt = async (values: Row, plans = [monthly]) =>
    reasonOf(
      await call(
        w.admin,
        '/documents/subscription/records',
        send({ values: { partyType: 'customer', party: w.customer, startDate: day(3, 1), ...values }, lines: { plans: plans.map((item) => ({ values: { plan: item, qty: 1 } })) } }),
      ),
    );
  expect(await attempt({ trialPeriodStart: day(3, 1), trialPeriodEnd: day(2, 1) })).toBe('ACCOUNTING_SUB_TRIAL_ORDER');
  expect(await attempt({ trialPeriodStart: day(3, 1) })).toBe('ACCOUNTING_SUB_TRIAL_END_REQUIRED');
  expect(await attempt({ trialPeriodStart: day(3, 5), trialPeriodEnd: day(3, 9) })).toBe('ACCOUNTING_SUB_TRIAL_AFTER_START');
  expect(await attempt({}, [monthly, yearly])).toBe('ACCOUNTING_SUB_BILLING_CYCLE');
  expect(await attempt({}, [monthly, monthly])).toBe('ACCOUNTING_SUB_PLAN_REPEATED');
  expect(await attempt({ endDate: day(3, 31) })).toBe('ACCOUNTING_SUB_END_DATE');
  expect(await attempt({ followCalendarMonths: true })).toBe('ACCOUNTING_SUB_CALENDAR_END');
  expect(await attempt({ followCalendarMonths: true, endDate: `${YEAR + 2}-12-31` }, [yearly])).toBe('ACCOUNTING_SUB_CALENDAR_MONTH');
  expect(await attempt({ party: 'nope' })).toBe('ACCOUNTING_SUB_PARTY');
  const foreign = await plan(app, w, { currency: 'USD' });
  expect(await attempt({}, [monthly, foreign])).toBe('ACCOUNTING_SUB_CURRENCY');
});

// ---- Billing ----------------------------------------------------------------------------------------------------------

test('a postponed subscription bills at the end of its period, and the next period follows', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { daysUntilDue: 10 });
  // Nothing before the period ends.
  expect(await service(app).processOne(id, null, day(3, 30))).toEqual({ invoicesMade: 0 });
  expect(await service(app).processOne(id, null, day(3, 31))).toEqual({ invoicesMade: 1 });
  const [bill] = await invoicesOf(app, id);
  expect(iso(bill!.fromDate)).toBe(day(3, 1));
  expect(iso(bill!.toDate)).toBe(day(3, 31));
  expect(iso(bill!.postingDate)).toBe(day(3, 31));
  expect(iso(bill!.dueDate)).toBe(day(4, 10));
  expect(Number(bill!.grandTotal)).toBe(1_000_000);
  expect(bill!.status).toBe('approved');
  const stored = await row(app, 'subscriptions', id);
  expect(iso(stored.nextBillingPeriodStart)).toBe(day(4, 1));
  expect(iso(stored.nextBillingPeriodEnd)).toBe(day(4, 30));
  expect(iso(stored.currentInvoiceStart)).toBe(day(3, 1));
  // The same day again bills nothing: the period is already billed.
  expect(await service(app).processOne(id, null, day(3, 31))).toEqual({ invoicesMade: 0 });
  expect(await invoicesOf(app, id)).toHaveLength(1);
});

test('a prepaid subscription bills at the start of the period, in full', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { generateInvoiceAt: 'beginningOfPeriod', startDate: day(5, 15) });
  expect(await service(app).processOne(id, null, day(5, 15))).toEqual({ invoicesMade: 1 });
  const [bill] = await invoicesOf(app, id);
  expect(iso(bill!.postingDate)).toBe(day(5, 15));
  expect(iso(bill!.toDate)).toBe(day(6, 14));
  expect(Number(bill!.grandTotal)).toBe(1_000_000);
});

test('a subscription with a price list plan, a quantity and a second plan sums its lines', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const list = await create(w.admin, 'priceList', { name: `[e2e] Bảng giá ${Math.random().toString(36).slice(2, 6)}`, selling: true }, { lines: { items: [{ values: { item: w.item, price: 200_000 } }] } });
  const priced = await plan(app, w, { priceDetermination: 'basedOnPriceList', priceList: list, cost: undefined });
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }, { plan: priced, qty: 2 }]);
  await service(app).processOne(id, null, day(3, 31));
  const [bill] = await invoicesOf(app, id);
  const items = await connectionOf(app).query.selectFrom('salesInvoiceItems').selectAll().where('documentId', '=', bill!.id).orderBy('sort').execute<Row>();
  expect(items.map((item) => [Number(item.qty), Number(item.rate)])).toEqual([[1, 1_000_000], [2, 200_000]]);
  expect(Number(bill!.grandTotal)).toBe(1_400_000);
});

test('the trial: the first period starts after it, and an invoice made while it lasts is free', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], {
    trialPeriodStart: day(3, 1),
    trialPeriodEnd: day(3, 14),
    generateInvoiceAt: 'daysBefore',
    numberOfDays: 5,
  });
  const stored = await row(app, 'subscriptions', id);
  expect(iso(stored.nextBillingPeriodStart)).toBe(day(3, 15));
  // The invoice is due five days before the period, 10 March, while the trial runs to 14 March: billed at a 100 % discount.
  expect(await service(app).processOne(id, null, day(3, 12))).toEqual({ invoicesMade: 1 });
  const [bill] = await invoicesOf(app, id);
  expect(iso(bill!.postingDate)).toBe(day(3, 10));
  expect(Number(bill!.grandTotal)).toBe(0);
});

test('the discount of the subscription is on every invoice', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { additionalDiscountPercentage: 10, applyAdditionalDiscount: 'grandTotal' });
  await service(app).processOne(id, null, day(3, 31));
  const [bill] = await invoicesOf(app, id);
  expect(Number(bill!.grandTotal)).toBe(900_000);
});

test('the invoice copies the tax template of the subscription', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const taxes = await connectionOf(app).query.selectFrom('salesTaxesAndChargesTemplates').select(['id']).limit(1).execute<Row>();
  if (!taxes.length) return;
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { salesTaxTemplate: taxes[0]!.id });
  await service(app).processOne(id, null, day(3, 31));
  const [bill] = await invoicesOf(app, id);
  expect(bill!.taxesAndCharges).toBe(taxes[0]!.id);
});

test('an unpaid invoice stops new ones, then the grace period, then unpaid, then cancelled when the setting says so', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  // The status reads the real day (as ERPNext's does), so this one works on days counted back from today: the first period ended
  // about 15 days ago and its invoice is made now.
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { startDate: addDays(TODAY, -45), daysUntilDue: 30 });
  expect(await service(app).processOne(id, null, TODAY)).toMatchObject({ invoicesMade: 1 });
  const [bill] = await invoicesOf(app, id);
  // Not yet due: still active, with an invoice outstanding.
  expect((await row(app, 'subscriptions', id)).subscriptionStatus).toBe('active');
  const dueOn = async (due: string) => {
    await connectionOf(app).query.updateTable('salesInvoices').set({ dueDate: due }).where('id', '=', bill!.id).execute();
    await service(app).processOne(id, null, TODAY);
    return (await row(app, 'subscriptions', id)).subscriptionStatus;
  };
  // Due yesterday, a grace period of one day: in grace. Two days ago: unpaid.
  expect(await dueOn(addDays(TODAY, -1))).toBe('gracePeriod');
  expect(await dueOn(addDays(TODAY, -2))).toBe('unpaid');
  // Nothing more is billed while that invoice is not paid.
  expect(await invoicesOf(app, id)).toHaveLength(1);
  // With the setting on, past the grace period it is cancelled, on today's date.
  await connectionOf(app).query.updateTable('accountSettings').set({ subscriptionCancelAfterGrace: true }).where('id', '=', 'main').execute();
  try {
    await connectionOf(app).query.updateTable('subscriptions').set({ subscriptionStatus: 'active' }).where('id', '=', id).execute();
    await service(app).processOne(id, null, TODAY);
    const stored = await row(app, 'subscriptions', id);
    expect(stored.subscriptionStatus).toBe('cancelled');
    expect(iso(stored.cancelationDate)).toBe(TODAY);
  } finally {
    await connectionOf(app).query.updateTable('accountSettings').set({ subscriptionCancelAfterGrace: false }).where('id', '=', 'main').execute();
  }
});

test('paying the invoice brings the status back to active, and the next period bills', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { startDate: addDays(TODAY, -45) });
  await service(app).processOne(id, null, TODAY);
  const [bill] = await invoicesOf(app, id);
  await connectionOf(app).query.updateTable('salesInvoices').set({ dueDate: addDays(TODAY, -3) }).where('id', '=', bill!.id).execute();
  await service(app).processOne(id, null, TODAY);
  expect((await row(app, 'subscriptions', id)).subscriptionStatus).toBe('unpaid');
  // The payment's approval reads the invoice again, and the invoice reads its subscription again.
  // The invoice is of a period long past, so its factor is above 1 (F32): the payment is the invoice's own total.
  const owed = Number(bill!.grandTotal);
  await payment(w, { paymentType: 'receive', amount: owed, values: { postingDate: TODAY }, refs: [{ referenceDoctype: 'salesInvoice', referenceName: bill!.id, allocatedAmount: owed }] });
  expect((await row(app, 'salesInvoices', bill!.id)).paymentStatus).toBe('paid');
  expect((await row(app, 'subscriptions', id)).subscriptionStatus).toBe('active');
});

test('the end date: the last invoice is made, the subscription completes once it is paid', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { endDate: day(4, 30) });
  const pay = async (bill: Row) =>
    payment(w, { paymentType: 'receive', amount: 1_000_000, refs: [{ referenceDoctype: 'salesInvoice', referenceName: bill.id, allocatedAmount: 1_000_000 }] });
  await service(app).processOne(id, null, day(3, 31));
  // The first invoice is not paid: the last period waits.
  expect(await service(app).processOne(id, null, day(4, 30))).toEqual({ invoicesMade: 0 });
  await pay((await invoicesOf(app, id))[0]!);
  expect(await service(app).processOne(id, null, day(4, 30))).toEqual({ invoicesMade: 1 });
  const bills = await invoicesOf(app, id);
  expect(bills).toHaveLength(2);
  expect(iso(bills[1]!.toDate)).toBe(day(4, 30));
  await pay(bills[1]!);
  await service(app).processOne(id, null, day(5, 2));
  expect((await row(app, 'subscriptions', id)).subscriptionStatus).toBe('completed');
  expect(await invoicesOf(app, id)).toHaveLength(2);
});

test('a subscription that is behind catches up every elapsed period, one invoice for each, once each is paid', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { generateNewInvoicesPastDueDate: true });
  // A job that was off for three months: March, April and May are billed together.
  expect(await service(app).processOne(id, null, day(5, 31))).toEqual({ invoicesMade: 3 });
  expect((await invoicesOf(app, id)).map((bill) => iso(bill.fromDate))).toEqual([day(3, 1), day(4, 1), day(5, 1)]);
});

test('the plans and the start date are fixed once an invoice is made', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const other = await plan(app, w);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  await service(app).processOne(id, null, day(3, 31));
  const changed = await call(w.admin, `/documents/subscription/records/${id}`, send({ values: { startDate: day(2, 1) } }, 'PATCH'));
  expect(reasonOf(changed)).toBe('ACCOUNTING_SUB_LOCKED');
  const swapped = await call(w.admin, `/documents/subscription/records/${id}`, send({ values: {}, lines: { plans: [{ values: { plan: other, qty: 1 } }] } }, 'PATCH'));
  expect(reasonOf(swapped)).toBe('ACCOUNTING_SUB_LOCKED');
});

test('what the job writes cannot be written by the save', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  await call(w.admin, `/documents/subscription/records/${id}`, send({ values: { subscriptionStatus: 'completed', nextBillingPeriodStart: day(1, 1) } }, 'PATCH'));
  const stored = await row(app, 'subscriptions', id);
  expect(stored.subscriptionStatus).toBe('active');
  expect(iso(stored.nextBillingPeriodStart)).toBe(day(3, 1));
});

// ---- Cancel, restart, force fetch -------------------------------------------------------------------------------------

test('cancel makes one invoice for the part of the period up to the day, and stops the rest', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  await service(app).cancel(id, day(3, 16));
  const stored = await row(app, 'subscriptions', id);
  expect(stored.subscriptionStatus).toBe('cancelled');
  expect(iso(stored.cancelationDate)).toBe(day(3, 16));
  const [bill] = await invoicesOf(app, id);
  expect(iso(bill!.fromDate)).toBe(day(3, 1));
  expect(iso(bill!.toDate)).toBe(day(3, 16));
  // 16 of 31 days: the factor is the share of the period gone.
  expect(Number(bill!.grandTotal)).toBeCloseTo((1_000_000 * 16) / 31, 0);
  // Dated as any invoice of the period (the end of it here), not on the day of the cancel (`_invoice_posting_date`).
  expect(iso(bill!.postingDate)).toBe(day(3, 31));
  await expect(service(app).cancel(id, day(3, 17))).rejects.toMatchObject({ reason: 'ACCOUNTING_SUB_ALREADY_CANCELLED' });
  // A cancelled subscription is not billed again.
  expect(await service(app).processOne(id, null, day(3, 31))).toEqual({ invoicesMade: 0 });
});

test('the factor of the period is not cut at its end: billing a period long past gives more than the plan price (subscription.py:1003)', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  // The period of March is billed on 5 April: 36 days gone of its 31.
  const other = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  const knex = await knexOf(app);
  await knex('subscriptions').where({ id: other }).update({ generate_new_invoices_past_due_date: true });
  expect(await service(app).processOne(other, null, day(4, 5))).toEqual({ invoicesMade: 1 });
  const [bill] = await invoicesOf(app, other);
  expect(Number(bill!.grandTotal)).toBeCloseTo((1_000_000 * 36) / 31, 0);
});

test('the save makes the first invoice at once, as after_insert does; a start in the future makes none', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const now = await subscribe(app, w, [{ plan: await plan(app, w) }], { startDate: TODAY, generateInvoiceAt: 'beginningOfPeriod' }, true);
  expect(await invoicesOf(app, now)).toHaveLength(1);
  const later = await subscribe(app, w, [{ plan: await plan(app, w) }], { startDate: addDays(TODAY, 20), generateInvoiceAt: 'beginningOfPeriod' }, true);
  expect(await invoicesOf(app, later)).toHaveLength(0);
});

test('restart: a cancelled subscription is active again and counts its period from the date', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { generateInvoiceAt: 'beginningOfPeriod' });
  await expect(service(app).restart(id, null, day(3, 5))).rejects.toMatchObject({ reason: 'ACCOUNTING_SUB_NOT_CANCELLED' });
  await service(app).cancel(id, day(3, 5));
  await service(app).restart(id, day(4, 1), day(4, 1));
  const stored = await row(app, 'subscriptions', id);
  expect(stored.subscriptionStatus).toBe('active');
  expect(stored.cancelationDate).toBeNull();
  expect(iso(stored.nextBillingPeriodStart)).toBe(day(4, 1));
  expect(iso(stored.nextBillingPeriodEnd)).toBe(day(4, 30));
});

test('force fetch processes the period as of its billing date; a period not begun is refused', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  await expect(service(app).forceFetch(id, day(2, 20))).rejects.toMatchObject({ reason: 'ACCOUNTING_SUB_FUTURE' });
  await service(app).forceFetch(id, day(3, 10));
  const [bill] = await invoicesOf(app, id);
  expect(iso(bill!.postingDate)).toBe(day(3, 31));
});

// ---- Several processes ------------------------------------------------------------------------------------------------

test('two processes working on one subscription bill its period once', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  const outcomes = await Promise.all([1, 2, 3].map(() => service(app).processOne(id, null, day(3, 31))));
  expect(await invoicesOf(app, id)).toHaveLength(1);
  const made = outcomes.reduce((sum, outcome) => sum + (outcome === 'busy' ? 0 : outcome.invoicesMade), 0);
  expect(made).toBe(1);
  // The lease is given back.
  expect((await row(app, 'subscriptions', id)).processToken).toBeNull();
});

test('a lease of a process that died is taken over after its time', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  const knex = await knexOf(app);
  await knex('subscriptions').where({ id }).update({ process_token: 'dead', process_claimed_at: new Date() });
  expect(await service(app).processOne(id, null, day(3, 31))).toBe('busy');
  await knex('subscriptions').where({ id }).update({ process_claimed_at: new Date(Date.now() - 3_600_000) });
  expect(await service(app).processOne(id, null, day(3, 31))).toEqual({ invoicesMade: 1 });
});

test('the job counts a subscription that fails without stopping the others', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const good = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  const bad = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  await connectionOf(app).query.updateTable('subscriptions').set({ ownerId: null }).where('id', '=', bad).execute();
  const result = await service(app).processAll(day(3, 31));
  expect(result.failed).toBeGreaterThanOrEqual(1);
  expect((await invoicesOf(app, good)).length).toBe(1);
  expect(await invoicesOf(app, bad)).toHaveLength(0);
});

// ---- Process Subscription (process_subscription.py) -------------------------------------------------------------------

test('approving a Process Subscription runs the subscriptions as of its posting date, the named one only when it names one', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const one = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  const two = await subscribe(app, w, [{ plan: await plan(app, w) }]);
  // posting_date is required.
  const missing = await call(w.admin, '/documents/processSubscription/records', send({ values: { postingDate: null } }));
  expect(missing.status).toBeGreaterThanOrEqual(400);
  const named = await create(w.admin, 'processSubscription', { postingDate: day(3, 31), subscription: one });
  const submit = (id: string) =>
    call(w.admin, `/documents/processSubscription/records/${id}/transitions/submit`, send({}));
  expect((await submit(named)).status).toBe(200);
  await vi.waitFor(async () => expect(await invoicesOf(app, one)).toHaveLength(1));
  expect(await invoicesOf(app, two)).toHaveLength(0);
  // Without a subscription, every one that is not cancelled.
  const all = await create(w.admin, 'processSubscription', { postingDate: day(3, 31) });
  expect((await submit(all)).status).toBe(200);
  await vi.waitFor(async () => expect(await invoicesOf(app, two)).toHaveLength(1));
  // Running the day again makes no second invoice for a period.
  expect(await invoicesOf(app, one)).toHaveLength(1);
});

test('the daily job makes a Process Subscription dated today and approves it, as create_subscription_process does', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { startDate: addDays(TODAY, -40) });
  const owner = String((await connectionOf(app).query.selectFrom('user').select(['id']).orderBy('createdAt').executeTakeFirstOrThrow<Row>()).id);
  await connectionOf(app).query.updateTable('companies').set({ updatedById: owner }).allowAllRows().execute();
  await service(app).createDailyProcess(TODAY);
  await vi.waitFor(async () => expect((await invoicesOf(app, id)).length).toBeGreaterThan(0));
  const made = await connectionOf(app).query.selectFrom('processSubscriptions').select(['status', 'postingDate']).where('postingDate', '=', TODAY).execute<Row>();
  expect(made.map((row) => [row.status, iso(row.postingDate)])).toEqual([['approved', TODAY]]);
});

// ---- The payment request ----------------------------------------------------------------------------------------------

test('a payment request for the invoice of a subscription names its plans', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const planId = await plan(app, w);
  const id = await subscribe(app, w, [{ plan: planId, qty: 3 }]);
  await service(app).processOne(id, null, day(3, 31));
  const [bill] = await invoicesOf(app, id);
  const made = await call(w.admin, `/accounting/paymentRequests/fromInvoice?referenceDoctype=salesInvoice&referenceName=${bill!.id}`);
  expect(made.status).toBe(200);
  expect(made.body.data.values.isSubscription).toBe(true);
  expect(made.body.data.lines.subscriptionPlans).toEqual([{ plan: planId, qty: 3 }]);
  const saved = await call(
    w.admin,
    '/documents/paymentRequest/records',
    send({
      values: made.body.data.values,
      lines: {
        paymentReference: made.body.data.lines.paymentReference.map((line: Row) => ({ values: line })),
        subscriptionPlans: made.body.data.lines.subscriptionPlans.map((line: Row) => ({ values: line })),
      },
    }),
  );
  expect(saved.status).toBe(201);
  const stored = await connectionOf(app).query.selectFrom('paymentRequestSubscriptionPlans').selectAll().where('documentId', '=', saved.body.data.id).execute<Row>();
  expect(stored.map((line) => [line.plan, Number(line.qty)])).toEqual([[planId, 3]]);
});

// ---- Settings and routes ----------------------------------------------------------------------------------------------

// The rounding method is read through `GET /accounting/settings` but written in System Settings: a form that sends the fields back leaves it out.
const accountsFields = (data: Record<string, unknown> | undefined) => {
  const { roundingMethod: _method, ...rest } = data ?? {};
  return rest;
};

test('the subscription settings are saved with the accounts settings', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const current = await call(w.admin, '/accounting/settings');
  expect(current.body.data).toMatchObject({ subscriptionGracePeriod: 1, subscriptionCancelAfterGrace: false, subscriptionProrate: true });
  const good = await call(w.admin, '/accounting/settings', send({ ...accountsFields(current.body.data), subscriptionGracePeriod: 5, subscriptionProrate: false }, 'PUT'));
  expect(good.status).toBe(200);
  expect(good.body.data).toMatchObject({ subscriptionGracePeriod: 5, subscriptionProrate: false });
  await call(w.admin, '/accounting/settings', send(accountsFields(current.body.data), 'PUT'));
});

test('the subscription routes: cancel, restart, force fetch, process and the invoices; each is guarded', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await subscribe(app, w, [{ plan: await plan(app, w) }], { startDate: addDays(TODAY, -40) });
  const guarded: [string, 'GET' | 'POST'][] = [
    [`/accounting/subscriptions/${id}/cancel`, 'POST'],
    [`/accounting/subscriptions/${id}/restart`, 'POST'],
    [`/accounting/subscriptions/${id}/forceFetch`, 'POST'],
    [`/accounting/subscriptions/${id}/process`, 'POST'],
    [`/accounting/subscriptions/${id}/invoices`, 'GET'],
  ];
  for (const [url, method] of guarded) {
    expect((await anonymous(testApp, url)).status).toBe(401);
    expect((await call(w.stranger, url, method === 'POST' ? send({}) : undefined)).status).toBe(403);
  }
  expect((await call(w.admin, `/accounting/subscriptions/nope/cancel`, send(undefined))).status).toBe(404);
  const restart = await call(w.admin, `/accounting/subscriptions/${id}/restart`, send({}));
  expect(reasonOf(restart)).toBe('ACCOUNTING_SUB_NOT_CANCELLED');
  const processed = await call(w.admin, `/accounting/subscriptions/${id}/process`, send(undefined));
  expect(processed.status).toBe(200);
  expect(processed.body.data).toMatchObject({ busy: false });
  // The run log and "Run all" are gone: ERPNext runs the subscriptions by approving a Process Subscription.
  expect((await call(w.admin, '/accounting/subscriptions/runs')).status).toBe(404);
  const listed = await call(w.admin, `/accounting/subscriptions/${id}/invoices`);
  expect(listed.status).toBe(200);
  expect(listed.body.data.length).toBe(processed.body.data.invoicesMade);
  const cancelled = await call(w.admin, `/accounting/subscriptions/${id}/cancel`, send(undefined));
  expect(cancelled.status).toBe(200);
  expect((await call(w.admin, `/accounting/subscriptions/${id}/cancel`, send(undefined))).body.error?.reason).toBe('ACCOUNTING_SUB_ALREADY_CANCELLED');
  void step;
});
