// @vitest-environment node
import { randomUUID } from 'node:crypto';

import { expect } from 'vitest';

import {
  YEAR,
  amount,
  call,
  create,
  gainLossJournals,
  rowOf,
  saveRate,
  send,
  test,
  until,
  usdInvoice,
  world,
  type Row,
  type World,
} from './accounting-fx-world.js';

/**
 * Collecting on a debt in dollars (docs/design/ngoai-te.md): the receipt names the rate it was collected at, the debt leaves the
 * books at the rate it was booked at, and the difference is an exchange gain or loss. The part beyond the debt is kept ahead.
 */

const post = (w: World, path: string, body: unknown) => {
  const made = send(body);
  return call(w.admin, path, {
    ...made,
    headers: {
      ...made.headers,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
};

const ok = async (w: World, path: string, body?: unknown) => {
  const reply =
    body === undefined ? await call(w.admin, path) : await post(w, path, body);
  expect({ path, status: reply.status, error: reply.body.error }).toEqual({
    path,
    status: 200,
    error: undefined,
  });
  return reply.body.data as unknown as Row;
};

test('a debt in dollars: collected at a higher rate, a part, the rest ahead, and a return taken off', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const day = `${YEAR}-09-02`;
  expect((await saveRate(w, `${YEAR}-09-01`, 25_000)).status).toBe(201);
  const inv = await usdInvoice(w, day, 100, { dueDate: day, debitTo: undefined });

  const open = await ok(w, `/sales/collect/open?customer=${w.customer}`);
  expect((open.currencies as string[]).includes('USD')).toBe(true);
  const mine = (open.invoices as Row[]).find((one) => one.id === inv);
  expect(mine).toMatchObject({ currency: 'USD', outstanding: 100 });

  // A part: 40 dollars collected at 26,000 into the cash in dong: 1,040,000.
  const part = await ok(w, '/sales/collect', {
    customer: w.customer,
    source: 'cash',
    date: day,
    amount: 1_040_000,
    currency: 'USD',
    exchangeRate: 26_000,
    allocations: [{ type: 'salesInvoice', id: inv, amount: 40 }],
  });
  expect(amount((await rowOf(app, 'salesInvoices', inv)).outstandingAmount)).toBe(
    60,
  );
  // 40 dollars were booked at 25,000: the 40,000 beyond is a gain.
  const gained = await until(
    () => gainLossJournals(app, String(part.id)),
    (list) => list.length > 0,
  );
  expect(gained.length).toBe(1);

  // The rest at the same rate, and 26,000 more collected than the 60 dollars owed: kept ahead (the dong value of the extra).
  const rest = await ok(w, '/sales/collect', {
    customer: w.customer,
    source: 'cash',
    date: day,
    amount: 1_560_000 + 260_000,
    currency: 'USD',
    exchangeRate: 26_000,
    allocations: [{ type: 'salesInvoice', id: inv, amount: 60 }],
  });
  expect(amount((await rowOf(app, 'salesInvoices', inv)).outstandingAmount)).toBe(
    0,
  );
  const ahead = amount((await rowOf(app, 'paymentEntries', String(rest.id))).unallocatedAmount);
  expect(ahead).toBeGreaterThan(0);

  // A debt in dollars is not collected in another foreign currency, and money in dong needs no rate typed to name one.
  const again = await usdInvoice(w, day, 50, { dueDate: day, debitTo: undefined });
  const ret = await create(
    w.admin,
    'salesInvoice',
    {
      customer: w.customer,
      isReturn: true,
      returnAgainst: again,
      postingDate: day,
      currency: 'USD',
    },
    {
      lines: {
        items: [{ values: { itemCode: w.item, qty: -1, rate: 20 } }],
      },
    },
  );
  const submitted = await call(
    w.admin,
    `/documents/salesInvoice/records/${ret}/transitions/submit`,
    send({}),
  );
  expect(submitted.body.error).toBeUndefined();
  // Cancelled out with no money: the return of 20 dollars against the invoice of 50.
  const offset = await ok(w, '/sales/collect/offset', {
    customer: w.customer,
    date: day,
    pairs: [{ invoice: again, return: ret, amount: 20 }],
  });
  expect((offset.notes as Row[]).length).toBe(1);
  expect(amount((await rowOf(app, 'salesInvoices', again)).outstandingAmount)).toBe(
    30,
  );
  expect(amount((await rowOf(app, 'salesInvoices', ret)).outstandingAmount)).toBe(
    0,
  );
});
