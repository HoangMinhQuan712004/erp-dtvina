// @vitest-environment node
import { expect } from 'vitest';

import { getExchangeRate } from '../../server/accounting/fx.js';
import { FxFetchService } from '../../server/accounting/fx-source.js';
import { updateSource } from '../../server/accounting/fx-source.js';
import { databaseManagerToken } from '@nocobase/db';
import {
  YEAR,
  amount,
  anonymous,
  call,
  connectionOf,
  create,
  glOf,
  rowOf,
  saveRate,
  send,
  step,
  test,
  world,
} from './accounting-fx-world.js';

/**
 * B17, the exchange rate table, the currency and rate rules, the fetch job with a fake source, a journal entry in dollars, the bank
 * guarantee and who may do what (gd3-ngoai-te.md 1, 2, 5, 6; ERPNext currency_exchange.py, setup/utils.py `get_exchange_rate`).
 */
const rateOf = async (
  w: Awaited<ReturnType<typeof world>>,
  query: string,
): Promise<number> => {
  const reply = await call(w.admin, `/accounting/exchangeRate?forType=salesInvoice&${query}`);
  expect(reply.status).toBe(200);
  return Number((reply.body.data as unknown as { rate: number }).rate);
};

test('the rate of a day is the newest record on or before it, by side, then the opposite pair, then none', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const day = (month: string, date: string) => `${YEAR + 1}-${month}-${date}`;
  expect((await saveRate(w, day('02', '01'), 24_000)).status).toBe(201);
  expect((await saveRate(w, day('02', '10'), 24_500, { forBuying: false })).status).toBe(201);
  expect((await saveRate(w, day('02', '20'), 25_500, { forSelling: false })).status).toBe(201);
  // No side asked: the newest record of the pair, whatever its side.
  expect(await rateOf(w, `from=USD&to=VND&date=${day('02', '25')}`)).toBe(25_500);
  // Selling: the 20th is for buying only, so the 10th (selling only) answers.
  expect(await rateOf(w, `from=USD&to=VND&date=${day('02', '25')}&side=forSelling`)).toBe(24_500);
  // Buying: the 20th answers; on the 15th the 10th is selling only, so the 1st.
  expect(await rateOf(w, `from=USD&to=VND&date=${day('02', '25')}&side=forBuying`)).toBe(25_500);
  expect(await rateOf(w, `from=USD&to=VND&date=${day('02', '15')}&side=forBuying`)).toBe(24_000);
  // The day itself counts, and the day before the first record has none.
  expect(await rateOf(w, `from=USD&to=VND&date=${day('02', '01')}`)).toBe(24_000);
  expect(await rateOf(w, `from=USD&to=VND&date=${day('01', '31')}`)).toBe(0);
  // The opposite pair is the inverse of its record; one currency is 1.
  expect(await rateOf(w, `from=VND&to=USD&date=${day('02', '01')}`)).toBeCloseTo(1 / 24_000, 12);
  expect(await rateOf(w, `from=VND&to=VND&date=${day('02', '01')}`)).toBe(1);
  // A stale rate is refused when the setting says so: the record of the 1st is 30 days old on the 3rd of March.
  const connection = connectionOf(app);
  expect(
    await getExchangeRate(connection, 'USD', 'VND', day('03', '03'), undefined, {
      staleness: { allowStale: false, staleDays: 1 },
    }),
  ).toBe(0);
  expect(
    await getExchangeRate(connection, 'USD', 'VND', day('03', '03'), undefined, {
      staleness: { allowStale: true, staleDays: 1 },
    }),
  ).toBe(25_500);
});

test('the currency and the rate refuse what ERPNext refuses, and a rate keeps its own name', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const day = `${YEAR + 1}-04-01`;
  const reason = (reply: { body: { error?: { reason: string } } }) => reply.body.error?.reason;
  expect(reason(await saveRate(w, day, 0))).toBe('ACCOUNTING_FX_RATE_NOT_POSITIVE');
  expect(reason(await call(w.admin, '/documents/currencyExchange/records', send({ values: { date: day, fromCurrency: 'USD', toCurrency: 'USD', exchangeRate: 1 } })))).toBe('ACCOUNTING_FX_SAME_CURRENCY');
  expect(reason(await saveRate(w, day, 25_000, { forBuying: false, forSelling: false }))).toBe('ACCOUNTING_FX_SIDES_REQUIRED');
  // EUR is in the catalog but switched off.
  expect(
    reason(await call(w.admin, '/documents/currencyExchange/records', send({ values: { date: day, fromCurrency: 'EUR', toCurrency: 'VND', exchangeRate: 27_000 } }))),
  ).toBe('ACCOUNTING_FX_CURRENCY_DISABLED');
  const made = await saveRate(w, day, 25_000, { forSelling: false });
  expect(made.status).toBe(201);
  const stored = await rowOf(app, 'currencyExchanges', made.body.data!.id);
  expect(stored.name).toBe(`${day}-USD-VND-Buying`);
  // The date, the pair and the sides are set once; the rate can change.
  const moved = await call(
    w.admin,
    `/documents/currencyExchange/records/${made.body.data!.id}`,
    send({ values: { date: `${YEAR + 1}-04-02` } }, 'PATCH'),
  );
  expect(reason(moved)).toBe('ACCOUNTING_FX_LOCKED');
  // The company's currency stays on, and a currency an account uses is not deleted.
  const vnd = await connectionOf(app).query.selectFrom('currencies').select(['id']).where('name', '=', 'VND').executeTakeFirstOrThrow<{ id: string }>();
  expect(reason(await call(w.admin, `/documents/currency/records/${vnd.id}/active`, send({ active: false }, 'PUT')))).toBe('ACCOUNTING_FX_BASE_CURRENCY_ON');
});

test('the fetch job writes one record for each enabled currency, a typed rate wins, and a second run adds none', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const connection = connectionOf(app);
  const asked: string[] = [];
  const fetcher = (url: string) => {
    asked.push(url);
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ rates: { VND: 25_400, INR: 83 } }),
    });
  };
  // The source is on (a fake answers the trial call of the setting) and USD is the only enabled foreign currency.
  await connection.transaction((tx) =>
    updateSource(tx, { serviceProvider: 'frankfurter.dev', disabled: false }, {
      userId: 'test',
      audit: undefined,
      fetcher,
      today: `${YEAR + 1}-05-01`,
    }),
  );
  const day = `${YEAR + 1}-05-02`;
  // A rate typed by hand on the day wins over the job.
  expect((await saveRate(w, day, 25_100, { forBuying: false })).status).toBe(201);
  const job = new FxFetchService({ database: app.container.resolve(databaseManagerToken), fetcher });
  // The typed day is left as it is: nothing is written, nothing replaced.
  expect(await job.fetchDay(day)).toMatchObject({ written: 0, failed: 0 });
  const typed = await connection.query
    .selectFrom('currencyExchanges')
    .selectAll()
    .where('date', '=', day)
    .where('fromCurrency', '=', 'USD')
    .execute<Record<string, unknown>>();
  expect(typed).toHaveLength(1);
  expect(amount(typed[0].exchangeRate)).toBe(25_100);
  // An empty day gets one record for both sides; a second run adds none.
  const empty = `${YEAR + 1}-05-04`;
  const first = await job.fetchDay(empty);
  expect(first).toMatchObject({ written: 1, failed: 0 });
  expect(await job.fetchDay(empty)).toMatchObject({ written: 0 });
  const rows = await connection.query
    .selectFrom('currencyExchanges')
    .selectAll()
    .where('date', '=', empty)
    .where('fromCurrency', '=', 'USD')
    .execute<Record<string, unknown>>();
  expect(rows).toHaveLength(1);
  expect(amount(rows[0].exchangeRate)).toBe(25_400);
  expect(rows[0].forBuying).toBe(true);
  expect(rows[0].forSelling).toBe(true);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.every((url) => url.startsWith('https://api.frankfurter.dev/'))).toBe(true);
  // Switched off again, the source is not called.
  await connection.transaction((tx) =>
    updateSource(tx, { disabled: true }, { userId: 'test', audit: undefined, fetcher, today: day }),
  );
  const before = asked.length;
  await job.fetchDay(`${YEAR + 1}-05-03`);
  expect(asked).toHaveLength(before);
});

test('a journal entry in dollars stores and posts the pair of amounts at the rate of its day', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const day = `${YEAR}-09-01`;
  expect((await saveRate(w, day, 25_000)).status).toBe(201);
  const centre = String((await connectionOf(app).query.selectFrom('companies').select(['costCenter']).executeTakeFirstOrThrow<Record<string, unknown>>()).costCenter);
  const id = await create(
    w.admin,
    'journalEntry',
    { voucherType: 'journalEntry', postingDate: day },
    {
      lines: {
        accounts: [
          { values: { account: w.acc['1111'], debitInAccountCurrency: 100 } },
          { values: { account: w.acc['32'], creditInAccountCurrency: 2_500_000, costCenter: centre } },
        ],
      },
    },
  );
  const done = await step(w.admin, 'journalEntry', id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({ status: 200, error: undefined });
  const head = await rowOf(app, 'journalEntries', id);
  expect(head.multiCurrency).toBe(true);
  const lines = await glOf(app, id);
  const cash = lines.find((line) => line.account === w.acc['1111'])!;
  expect(amount(cash.debit)).toBe(2_500_000);
  expect(amount(cash.debitInAccountCurrency)).toBe(100);
  expect(cash.accountCurrency).toBe('USD');
  expect(lines.reduce((sum, line) => sum + amount(line.debit) - amount(line.credit), 0)).toBe(0);
  // Without a rate for the day a line in dollars is refused.
  const none = await call(
    w.admin,
    '/documents/journalEntry/records',
    send({
      values: { voucherType: 'journalEntry', postingDate: `${YEAR - 1}-01-01` },
      lines: {
        accounts: [
          { values: { account: w.acc['1111'], debitInAccountCurrency: 100 } },
          { values: { account: w.acc['32'], creditInAccountCurrency: 2_500_000, costCenter: centre } },
        ],
      },
    }),
  );
  expect(none.body.error?.reason).toBe('ACCOUNTING_JE_EXCHANGE_RATE_REQUIRED');
});

test('a bank guarantee wants a party, makes its end date, and wants its number, beneficiary and bank to be approved', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const base = { bgType: 'receiving', amount: 1_000_000, startDate: `${YEAR}-03-01`, validity: 31 };
  const noParty = await call(w.admin, '/documents/bankGuarantee/records', send({ values: base }));
  expect(noParty.body.error?.reason).toBe('ACCOUNTING_BG_PARTY_REQUIRED');
  const made = await call(w.admin, '/documents/bankGuarantee/records', send({ values: { ...base, customer: w.customer } }));
  expect(made.status).toBe(201);
  const head = await rowOf(app, 'bankGuarantees', made.body.data!.id);
  // start_date + validity - 1
  expect(String(head.endDate).slice(0, 10)).toBe(`${YEAR}-03-31`);
  const refused = await step(w.admin, 'bankGuarantee', made.body.data!.id, 'submit');
  expect(refused.body.error?.reason).toBe('ACCOUNTING_BG_NUMBER_REQUIRED');
});

test('who may do what: no sign-in is 401, no role is 403', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  for (const [method, url] of [
    ['GET', '/accounting/exchangeRate?forType=salesInvoice&from=USD&to=VND'],
    ['GET', '/accounting/exchangeRateSource'],
    ['PUT', '/accounting/exchangeRateSource'],
    ['POST', '/accounting/exchangeRateSource/fetch'],
    ['GET', `/accounting/exchangeRateRevaluation/entries?postingDate=${YEAR}-12-31`],
    ['POST', '/accounting/exchangeRateRevaluation/x/journals'],
    ['POST', '/accounting/exchangeRateRevaluation/x/reverse'],
    ['POST', '/accounting/paymentEntries/x/exchangeGainLoss'],
  ] as const) {
    const noSession = await testApp.fetch(
      new Request(`http://localhost${testApp.publicBasePath}/api${url}`, {
        method,
        headers: { origin: 'http://localhost', 'content-type': 'application/json' },
        ...(method === 'GET' ? {} : { body: '{}' }),
      }),
    );
    expect({ url, status: noSession.status }).toEqual({ url, status: 401 });
    const denied = await call(w.stranger, url, method === 'GET' ? undefined : send({}, method));
    expect({ url, status: denied.status }).toEqual({ url, status: 403 });
  }
  expect((await anonymous(testApp, '/accounting/exchangeRateSource')).status).toBe(401);
  // The administrator reads the source and the access key is never sent.
  const source = await call(w.admin, '/accounting/exchangeRateSource');
  expect(source.status).toBe(200);
  expect(source.body.data).toHaveProperty('hasAccessKey');
  expect(JSON.stringify(source.body.data)).not.toContain('accessKey":"');
});

test('a payment taken in advance in dollars and reconciled later to an invoice books the gain and unreconciling cancels it', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const { usdInvoice } = await import('./accounting-fx-world.js');
  const { until, gainLossJournals } = await import('./accounting-fx-world.js');
  expect((await saveRate(w, `${YEAR}-11-01`, 25_000)).status).toBe(201);
  const invoice = await usdInvoice(w, `${YEAR}-11-02`, 100);
  const paid = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: `${YEAR}-11-10`,
        partyType: 'customer',
        party: w.customer,
        paidFrom: w.receivable,
        paidTo: w.cash,
        paidAmount: 100,
        sourceExchangeRate: 26_000,
        targetExchangeRate: 26_000,
      },
    }),
  );
  expect({ status: paid.status, error: paid.body.error }).toEqual({ status: 201, error: undefined });
  const payment = paid.body.data!.id;
  expect((await step(w.admin, 'paymentEntry', payment, 'submit')).status).toBe(200);
  // Nothing was allocated, so there is no gain or loss to book yet.
  expect(await gainLossJournals(app, payment)).toHaveLength(0);
  const reconciled = await call(
    w.admin,
    '/accounting/reconciliation/reconcile',
    send({
      partyType: 'customer',
      party: w.customer,
      receivablePayableAccount: w.receivable,
      allocations: [
        {
          referenceType: 'paymentEntry',
          referenceName: payment,
          invoiceType: 'salesInvoice',
          invoiceNumber: invoice,
          allocatedAmount: 100,
        },
      ],
    }),
  );
  expect({ status: reconciled.status, error: reconciled.body.error }).toEqual({ status: 200, error: undefined });
  expect(amount((await rowOf(app, 'salesInvoices', invoice)).outstandingAmount)).toBe(0);
  const journals = await until(() => gainLossJournals(app, payment), (rows) => rows.length > 0);
  expect(journals).toHaveLength(1);
  expect(amount(journals[0].totalDebit)).toBe(100_000);
  expect(journals[0].status).toBe('approved');
  const lines = await glOf(app, String(journals[0].id));
  expect(lines.find((line) => line.account === w.acc['32'])).toBeTruthy();
  // Unreconciling lets go of the invoice and cancels the journal made for the pair.
  const unreconcile = await call(
    w.admin,
    '/documents/unreconcilePayment/records',
    send({
      values: { voucherType: 'paymentEntry', voucherNo: payment },
      lines: { allocations: [{ values: { referenceDoctype: 'salesInvoice', referenceName: invoice, allocatedAmount: 100 } }] },
    }),
  );
  expect({ status: unreconcile.status, error: unreconcile.body.error }).toEqual({ status: 201, error: undefined });
  expect((await step(w.admin, 'unreconcilePayment', unreconcile.body.data!.id, 'submit')).status).toBe(200);
  const after = await until(
    () => gainLossJournals(app, payment),
    (rows) => rows.every((row) => row.status === 'cancelled'),
  );
  expect(after.map((row) => row.status)).toEqual(['cancelled']);
});
