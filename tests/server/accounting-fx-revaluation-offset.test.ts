// @vitest-environment node
import { expect } from 'vitest';

import {
  YEAR,
  amount,
  call,
  create,
  glOf,
  saveRate,
  send,
  step,
  test,
  usdInvoice,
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

test('a gain and a loss of the same size still make the journal, so that each debt gets its new book rate', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const end = `${YEAR}-03-31`;
  const supplier = await create(w.admin, 'supplier', { name: 'NCC bù trừ' });
  await saveRate(w, `${YEAR}-03-01`, 25_000);
  await saveRate(w, end, 26_000);
  // 100 USD owed to us and 100 USD we owe: +100 000 and −100 000, nil in total.
  await usdInvoice(w, `${YEAR}-03-02`, 100);
  await purchase(w, supplier, `${YEAR}-03-02`, 100);
  const entries = await call(
    w.admin,
    `/accounting/exchangeRateRevaluation/entries?postingDate=${end}`,
  );
  const rows = entries.body.data as unknown as Row[];
  expect(rows.map((row) => amount(row.gainLoss)).sort((a, b) => a - b)).toEqual(
    [-100_000, 100_000],
  );
  const doc = await call(
    w.admin,
    '/documents/exchangeRateRevaluation/records',
    send({
      values: { postingDate: end },
      lines: { accounts: rows.map((row) => ({ values: row })) },
    }),
  );
  const id = doc.body.data!.id;
  expect(
    (await step(w.admin, 'exchangeRateRevaluation', id, 'submit')).status,
  ).toBe(200);
  const made = await call(
    w.admin,
    `/accounting/exchangeRateRevaluation/${id}/journals`,
    send({}),
  );
  const journal = (made.body.data as unknown as { revaluation: string | null })
    .revaluation;
  expect(journal).toBeTruthy();
  expect(
    (await step(w.admin, 'journalEntry', String(journal), 'submit')).status,
  ).toBe(200);
  const gl = await glOf(app, String(journal));
  const moved = (account: string) =>
    gl
      .filter((line) => line.account === account)
      .reduce((sum, line) => sum + amount(line.debit) - amount(line.credit), 0);
  expect(moved(w.receivable)).toBe(100_000);
  expect(moved(w.acc['21'])).toBe(-100_000);
});
