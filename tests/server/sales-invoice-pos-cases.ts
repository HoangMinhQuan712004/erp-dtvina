import type { Knex } from 'knex';
import { expect } from 'vitest';

import { connectionOf, create } from './accounting-fx-world.js';
import { approve, entries, type buildWorld, type World } from './purchasing-cases.js';
import { cancel, customerOf, stocked, today } from './sales-invoice-cases.js';

/** The body of the "Thu tiền luôn" test, run once under each chart (a chart is loaded once for a test database). */
type App = Parameters<typeof buildWorld>[0];

export async function cashAccount(app: App, numbers = ['1111', '111']): Promise<string> {
  const knex = await connectionOf(app).client<Knex>();
  for (const number of numbers) {
    const row = (await knex('accounts')
      .where({ account_number: number, is_group: false })
      .first('id')) as { id: string } | undefined;
    if (row) return row.id;
  }
  throw new Error('The chart has no cash account.');
}

async function invoiceWith(
  w: World,
  app: App,
  head: Record<string, unknown>,
  qty = 4,
): Promise<string> {
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  return create(
    w.admin,
    'salesInvoice',
    { customer, postingDate: today, dueDate: today, ...head },
    {
      lines: {
        items: [{ values: { itemCode: item, qty, rate: 100_000 } }],
        taxes: [],
      },
    },
  );
}

const outstandingOf = async (app: App, id: string) => {
  const knex = await connectionOf(app).client<Knex>();
  const row = (await knex('sales_invoices')
    .where({ id })
    .first('outstanding_amount', 'payment_status', 'paid_amount')) as {
    outstanding_amount: string | number;
    payment_status: string;
    paid_amount: string | number | null;
  };
  return {
    outstanding: Number(row.outstanding_amount),
    status: row.payment_status,
    paid: Number(row.paid_amount ?? 0),
  };
};


export async function posCase(w: World, app: App): Promise<void> {
    const cash = await cashAccount(app);

    // Paid in full: the amount defaults to what the invoice owes.
    const full = await invoiceWith(w, app, {
      isPos: true,
      cashBankAccount: cash,
    });
    await approve(w, 'salesInvoice', full);
    expect(await outstandingOf(app, full)).toEqual({
      outstanding: 0,
      status: 'paid',
      paid: 400_000,
    });
    const lines = await entries(app, full);
    expect(lines.filter((line) => /^111\d* D 400000$/u.test(line))).toHaveLength(
      1,
    );
    // The goods leg owes the 400,000 and the payment leg takes it back.
    expect(lines.filter((line) => line === "131 D 400000")).toHaveLength(1);
    expect(lines.filter((line) => line === "131 C 400000")).toHaveLength(1);

    // Paid in part.
    const part = await invoiceWith(w, app, {
      isPos: true,
      cashBankAccount: cash,
      paidAmount: 150_000,
    });
    await approve(w, 'salesInvoice', part);
    expect(await outstandingOf(app, part)).toEqual({
      outstanding: 250_000,
      status: 'partlyPaid',
      paid: 150_000,
    });
    expect(
      (await entries(app, part)).filter((line) =>
        /^111\d* D 150000$/u.test(line),
      ),
    ).toHaveLength(1);

    // A cancel reverses the payment with the rest.
    expect((await cancel(w, 'salesInvoice', full)).status).toBe(200);
    expect(await entries(app, full)).toEqual([]);

    // Not paid at once: no payment row, whatever was typed in the other boxes.
    const plain = await invoiceWith(w, app, {
      isPos: false,
      cashBankAccount: cash,
      paidAmount: 100_000,
    });
    await approve(w, 'salesInvoice', plain);
    expect(await outstandingOf(app, plain)).toEqual({
      outstanding: 400_000,
      status: 'unpaid',
      paid: 0,
    });
}
