// @vitest-environment node
import { expect } from 'vitest';

import {
  YEAR,
  amount,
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
  type Row,
  type World,
} from './accounting-fx-world.js';

/** Reproduction first (docs/design/ngoai-te-dac-ta.md): a dollar debt on a payable account kept in dong. */
async function purchase(
  w: World,
  supplier: string,
  day: string,
  price: number,
) {
  const made = await call(
    w.admin,
    '/documents/purchaseInvoice/records',
    send({
      values: {
        postingDate: day,
        supplier,
        currency: 'USD',
        creditTo: w.acc['21'],
      },
      lines: { items: [{ values: { itemCode: w.item, qty: 1, rate: price } }] },
    }),
  );
  expect([made.status, made.body.error]).toEqual([201, undefined]);
  const done = await step(
    w.admin,
    'purchaseInvoice',
    made.body.data!.id,
    'submit',
  );
  expect([done.status, done.body.error]).toEqual([200, undefined]);
  return made.body.data!.id;
}

test('a dollar purchase on a payable account in dong: debt, revaluation, payment', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const supplier = await create(w.admin, 'supplier', { name: 'NCC đô' });
  await saveRate(w, `${YEAR}-01-05`, 25_000);
  await saveRate(w, `${YEAR}-01-31`, 25_400);
  const invoice = await purchase(w, supplier, `${YEAR}-01-06`, 1000);
  const gl = await glOf(app, invoice);
  const party = gl.find((line) => line.account === w.acc['21'])!;
  const seen: Record<string, unknown> = {
    currency: party.accountCurrency,
    inCurrency: amount(party.creditInAccountCurrency),
    outstanding: amount(
      (await rowOf(app, 'purchaseInvoices', invoice)).outstandingAmount,
    ),
  };
  const entries = await call(
    w.admin,
    `/accounting/exchangeRateRevaluation/entries?postingDate=${YEAR}-01-31`,
  );
  seen.revalued =
    entries.body.error?.reason ??
    (entries.body.data as unknown as Row[]).find(
      (row) => row.party === supplier,
    )?.gainLoss;
  const paid = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'pay',
        postingDate: `${YEAR}-02-10`,
        partyType: 'supplier',
        party: supplier,
        paidFrom: w.acc['111'],
        paidTo: w.acc['21'],
        paidAmount: 26_000_000,
        targetExchangeRate: 26_000,
      },
      lines: {
        references: [
          {
            values: {
              referenceDoctype: 'purchaseInvoice',
              referenceName: invoice,
              allocatedAmount: 1000,
            },
          },
        ],
      },
    }),
  );
  seen.payment = paid.body.error?.reason ?? paid.status;
  expect(seen).toEqual({
    currency: 'USD',
    inCurrency: 1000,
    outstanding: 1000,
    revalued: -400_000,
    payment: 201,
  });
});

test('a payment after a revaluation brings the debt to nil in both currencies; advances are not revalued', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const db = connectionOf(app);
  // The dollar receivable of the world (an account declared in dollars), so this case stands on the code as it was.
  await saveRate(w, `${YEAR}-03-01`, 25_000);
  await saveRate(w, `${YEAR}-03-31`, 25_400);
  const customer = await create(w.admin, 'customer', {
    name: 'Khách đánh giá lại',
  });
  const made = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: {
        postingDate: `${YEAR}-03-02`,
        customer,
        currency: 'USD',
        debitTo: w.receivable,
      },
      lines: { items: [{ values: { itemCode: w.item, qty: 1, rate: 1000 } }] },
    }),
  );
  const invoice = made.body.data!.id;
  await step(w.admin, 'salesInvoice', invoice, 'submit');
  const early = await create(w.admin, 'customer', { name: 'Khách trả trước' });
  const advance = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: `${YEAR}-03-03`,
        partyType: 'customer',
        party: early,
        paidFrom: w.receivable,
        paidTo: w.cash,
        paidAmount: 300,
        sourceExchangeRate: 25_000,
        targetExchangeRate: 25_000,
      },
    }),
  );
  await step(w.admin, 'paymentEntry', advance.body.data!.id, 'submit');
  const entries = await call(
    w.admin,
    `/accounting/exchangeRateRevaluation/entries?postingDate=${YEAR}-03-31`,
  );
  const rows = (entries.body.data as unknown as Row[]).filter((row) =>
    [customer, early].includes(String(row.party)),
  );
  expect.soft(rows.map((row) => row.party)).toEqual([customer]);
  const revaluationId = await revalue(
    app,
    w,
    `${YEAR}-03-31`,
    rows.filter((row) => row.party === customer),
  );
  const paid = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: `${YEAR}-04-10`,
        partyType: 'customer',
        party: customer,
        paidFrom: w.receivable,
        paidTo: w.cash,
        paidAmount: 1000,
        sourceExchangeRate: 26_000,
        targetExchangeRate: 26_000,
      },
      lines: {
        references: [
          {
            values: {
              referenceDoctype: 'salesInvoice',
              referenceName: invoice,
              allocatedAmount: 1000,
            },
          },
        ],
      },
    }),
  );
  await step(w.admin, 'paymentEntry', paid.body.data!.id, 'submit');
  const ledger = await db.query
    .selectFrom('glEntries')
    .selectAll()
    .where('party', '=', customer)
    .where('account', '=', w.receivable)
    .where('isCancelled', '=', false)
    .execute<Row>();
  expect({
    revaluationId: Boolean(revaluationId),
    dong: ledger.reduce(
      (sum, row) => sum + amount(row.debit) - amount(row.credit),
      0,
    ),
    dollars: ledger.reduce(
      (sum, row) =>
        sum +
        amount(row.debitInAccountCurrency) -
        amount(row.creditInAccountCurrency),
      0,
    ),
  }).toEqual({ revaluationId: true, dong: 0, dollars: 0 });
  // TT99 1.5.2: the revaluation goes straight to the financial income or expense account.
  const lines = await db.query
    .selectFrom('journalEntryAccounts')
    .selectAll()
    .where('referenceName', '=', revaluationId)
    .execute<Row>();
  expect.soft(lines.map((line) => line.account)).toEqual([w.acc['32']]);
});

async function revalue(
  app: Parameters<typeof glOf>[0],
  w: World,
  date: string,
  rows: Row[],
) {
  const unrealized =
    (
      await connectionOf(app)
        .query.selectFrom('accounts')
        .select(['id'])
        .where('accountNumber', '=', '4139')
        .executeTakeFirst<Row>()
    )?.id ??
    (await create(w.admin, 'account', {
      name: 'CL tỷ giá chưa thực hiện',
      accountNumber: '4139',
      parentAccount: w.acc['5'],
    }));
  await connectionOf(app)
    .query.updateTable('companies')
    .set({ unrealizedExchangeGainLossAccount: unrealized })
    .where('id', '=', 'main')
    .execute();
  const doc = await call(
    w.admin,
    '/documents/exchangeRateRevaluation/records',
    send({
      values: { postingDate: date },
      lines: { accounts: rows.map((row) => ({ values: row })) },
    }),
  );
  expect([doc.status, doc.body.error]).toEqual([201, undefined]);
  const id = doc.body.data!.id;
  expect(
    (await step(w.admin, 'exchangeRateRevaluation', id, 'submit')).status,
  ).toBe(200);
  const made = await call(
    w.admin,
    `/accounting/exchangeRateRevaluation/${id}/journals`,
    send({}),
  );
  expect([made.status, made.body.error]).toEqual([200, undefined]);
  for (const journal of Object.values(
    made.body.data as unknown as Record<string, string | null>,
  ))
    if (journal) {
      const done = await step(w.admin, 'journalEntry', journal, 'submit');
      expect([done.status, done.body.error]).toEqual([200, undefined]);
    }
  return id;
}
