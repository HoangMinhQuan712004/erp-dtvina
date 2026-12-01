// @vitest-environment node
import { expect } from 'vitest';

import {
  TODAY,
  YEAR,
  anonymous,
  call,
  connectionOf,
  create,
  glOf,
  invoice,
  linesOf,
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
 * B13, dunning (gd2-nhac-no-lap-lai-bao-cao.md 1; ERPNext dunning.py): the overdue instalments of an invoice, the interest and the
 * fee, no ledger rows, the receipt that collects it with a negative deduction, the status that follows, the permissions.
 */
const FEE = 100_000;
const RATE = 12;
const days = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

async function dunningType(w: World, extra: Row = {}): Promise<string> {
  return create(
    w.admin,
    'dunningType',
    {
      name: `Nhắc nợ ${Math.random().toString(36).slice(2, 7)}`,
      dunningFee: FEE,
      rateOfInterest: RATE,
      isDefault: true,
      incomeAccount: w.income,
      ...extra,
    },
    {
      lines: {
        dunningLetterText: [
          {
            values: {
              language: 'language-en',
              isDefaultLanguage: true,
              bodyText: 'Dear {{customerName}}, you owe {{totalOutstanding}}.\n{{overduePayments}}',
              closingText: 'Regards',
            },
          },
        ],
      },
    },
  );
}

async function overdueInvoice(w: World, total = 100_000_000) {
  return invoice(
    w,
    'salesInvoice',
    total,
    { paymentTermsTemplate: w.half },
  );
}

/** The values and rows `create_dunning` makes for an invoice, saved as a dunning. */
async function draftDunning(w: World, invoiceId: string) {
  const made = await call(
    w.admin,
    `/accounting/dunnings/fromInvoice?salesInvoice=${invoiceId}`,
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const saved = await call(
    w.admin,
    '/documents/dunning/records',
    send({
      values: made.body.data.values,
      lines: {
        overduePayments: made.body.data.lines.overduePayments.map(
          (values: Row) => ({ values }),
        ),
      },
    }),
  );
  return { made, saved };
}

test('overdue instalments, interest and fee are worked out, and nothing reaches the ledger', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const type = await dunningType(w);
  const id = await overdueInvoice(w);
  const { made, saved } = await draftDunning(w, id);
  expect(made.body.data.values.dunningType).toBe(type);
  expect(made.body.data.lines.overduePayments).toHaveLength(2);
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const dunning = await row(app, 'dunnings', saved.body.data.id);
  const rows = await linesOf(app, 'overduePayments', saved.body.data.id);
  expect(rows).toHaveLength(2);
  let interest = 0;
  for (const item of rows) {
    const overdue = days(String(item.dueDate).slice(0, 10), TODAY);
    expect(Number(item.overdueDays)).toBe(overdue);
    expect(Number(item.outstanding)).toBe(50_000_000);
    const expected = Math.round((50_000_000 * RATE) / 100 / 365 * overdue);
    expect(Number(item.interest)).toBeCloseTo(expected, 0);
    expect(Number(item.dunningLevel)).toBe(1);
    interest += Number(item.interest);
  }
  expect(Number(dunning.totalInterest)).toBe(interest);
  expect(Number(dunning.totalOutstanding)).toBe(100_000_000);
  expect(Number(dunning.dunningAmount)).toBe(interest + FEE);
  expect(Number(dunning.grandTotal)).toBe(100_000_000 + interest + FEE);
  expect(dunning.dunningStatus).toBe('draft');
  expect(String(dunning.bodyText)).toContain('[e2e] Khách A');
  // Approve: unresolved, and no ledger row (dunning.py posts nothing).
  const approved = await step(w, 'dunning', saved.body.data.id, 'submit');
  expect({ status: approved.status, error: approved.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  expect((await row(app, 'dunnings', saved.body.data.id)).dunningStatus).toBe(
    'unresolved',
  );
  expect(await glOf(app, saved.body.data.id)).toHaveLength(0);
});

test('a receipt that collects the interest and fee resolves the dunning; cancelling it opens the dunning again', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await dunningType(w);
  const id = await overdueInvoice(w);
  const { saved } = await draftDunning(w, id);
  const dunningId = saved.body.data.id as string;
  expect((await step(w, 'dunning', dunningId, 'submit')).status).toBe(200);
  const dunning = await row(app, 'dunnings', dunningId);
  const entry = await call(w.admin, `/accounting/dunnings/${dunningId}/paymentEntry`);
  expect(entry.status).toBe(200);
  expect(entry.body.data.lines.deductions).toHaveLength(1);
  expect(entry.body.data.lines.deductions[0].amount).toBe(
    -Number(dunning.dunningAmount),
  );
  const made = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        ...entry.body.data.values,
        postingDate: TODAY,
        paidTo: w.acc['111'],
        paidAmount: 100_000_000 + Number(dunning.dunningAmount),
      },
      lines: {
        references: entry.body.data.lines.references.map((values: Row) => ({
          values,
        })),
        deductions: entry.body.data.lines.deductions.map((values: Row) => ({
          values,
        })),
      },
    }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect((await step(w, 'paymentEntry', made.body.data.id, 'submit')).status).toBe(
    200,
  );
  expect((await row(app, 'dunnings', dunningId)).dunningStatus).toBe('resolved');
  expect(Number((await row(app, 'salesInvoices', id)).outstandingAmount)).toBe(0);
  // The interest and fee reached the ledger through the deduction: the income account has a credit of that amount.
  const gl = await glOf(app, made.body.data.id);
  const income = gl.find((item) => item.account === dunning.incomeAccount);
  expect(Number(income?.credit)).toBe(Number(dunning.dunningAmount));
  // Cancelling the receipt: the invoice and the notice are owed again.
  expect(
    (await step(w, 'paymentEntry', made.body.data.id, 'cancel')).status,
  ).toBe(200);
  expect((await row(app, 'dunnings', dunningId)).dunningStatus).toBe('unresolved');
  // A cancelled dunning is cancelled.
  expect((await step(w, 'dunning', dunningId, 'cancel')).status).toBe(200);
  expect((await row(app, 'dunnings', dunningId)).dunningStatus).toBe('cancelled');
});

test('Resolve waives the interest; a second dunning raises the level', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await dunningType(w);
  const id = await overdueInvoice(w);
  const first = (await draftDunning(w, id)).saved.body.data.id as string;
  expect((await step(w, 'dunning', first, 'submit')).status).toBe(200);
  const resolved = await call(
    w.admin,
    `/accounting/dunnings/${first}/resolve`,
    send(undefined),
  );
  expect(resolved.status).toBe(200);
  expect((await row(app, 'dunnings', first)).dunningStatus).toBe('resolved');
  const again = await call(
    w.admin,
    `/accounting/dunnings/${first}/resolve`,
    send(undefined),
  );
  expect(again.status).toBe(400);
  expect(reasonOf(again)).toBe('ACCOUNTING_DUNNING_NOT_UNRESOLVED');
  const second = (await draftDunning(w, id)).saved.body.data.id as string;
  const levels = await linesOf(app, 'overduePayments', second);
  expect(levels.map((item) => Number(item.dunningLevel))).toEqual([2, 2]);
});

test('an invoice with nothing overdue, or one that is not approved, makes no dunning', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await dunningType(w);
  const fresh = await invoice(w, 'salesInvoice', 1_000_000, {
    postingDate: TODAY,
  });
  const none = await call(
    w.admin,
    `/accounting/dunnings/fromInvoice?salesInvoice=${fresh}`,
  );
  expect(none.status).toBe(400);
  expect(reasonOf(none)).toBe('ACCOUNTING_DUNNING_NO_OVERDUE');
  const draftInvoice = await call(
    w.admin,
    '/documents/salesInvoice/records',
    send({
      values: { postingDate: `${YEAR}-06-15`, customer: w.customer },
      lines: { items: [{ values: { itemCode: w.item, qty: 1, rate: 5 } }] },
    }),
  );
  const unapproved = await call(
    w.admin,
    `/accounting/dunnings/fromInvoice?salesInvoice=${draftInvoice.body.data.id}`,
  );
  expect(unapproved.status).toBe(400);
  expect(reasonOf(unapproved)).toBe('ACCOUNTING_DUNNING_INVOICE');
});

test('a dunning row cannot ask for more than the instalment owes, or name an invoice of another customer', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await dunningType(w);
  const id = await overdueInvoice(w);
  const made = await call(
    w.admin,
    `/accounting/dunnings/fromInvoice?salesInvoice=${id}`,
  );
  const lines = made.body.data.lines.overduePayments as Row[];
  const tooMuch = await call(
    w.admin,
    '/documents/dunning/records',
    send({
      values: made.body.data.values,
      lines: { overduePayments: [{ values: { ...lines[0], outstanding: 60_000_000 } }] },
    }),
  );
  expect(tooMuch.status).toBe(400);
  expect(reasonOf(tooMuch)).toBe('ACCOUNTING_DUNNING_OUTSTANDING');
  const other = await create(w.admin, 'customer', { name: '[e2e] Khách khác' });
  const wrong = await call(
    w.admin,
    '/documents/dunning/records',
    send({
      values: { ...made.body.data.values, customer: other },
      lines: { overduePayments: lines.map((values) => ({ values })) },
    }),
  );
  expect(wrong.status).toBe(400);
  expect(reasonOf(wrong)).toBe('ACCOUNTING_DUNNING_INVOICE_MISMATCH');
});

test('a deduction that names a dunning must be negative, in a receipt, against its income account', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  await dunningType(w);
  const id = await overdueInvoice(w);
  const dunningId = (await draftDunning(w, id)).saved.body.data.id as string;
  // Not approved yet.
  const early = await call(w.admin, `/accounting/dunnings/${dunningId}/paymentEntry`);
  expect(early.status).toBe(400);
  expect(reasonOf(early)).toBe('ACCOUNTING_DUNNING_DEDUCTION_NOT_APPROVED');
  expect((await step(w, 'dunning', dunningId, 'submit')).status).toBe(200);
  const dunning = await row(app, 'dunnings', dunningId);
  const positive = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: TODAY,
        partyType: 'customer',
        party: w.customer,
        paidTo: w.acc['111'],
        paidAmount: 1_000,
      },
      lines: {
        deductions: [
          {
            values: {
              account: dunning.incomeAccount,
              amount: 500,
              dunning: dunningId,
            },
          },
        ],
      },
    }),
  );
  expect(positive.status).toBe(400);
  expect(reasonOf(positive)).toBe('ACCOUNTING_DUNNING_DEDUCTION_NOT_NEGATIVE');
});

test('who may do what: no sign-in is 401, no role is 403', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  await dunningType(w);
  const id = await overdueInvoice(w);
  for (const [method, url] of [
    ['GET', `/accounting/dunnings/fromInvoice?salesInvoice=${id}`],
    ['GET', '/accounting/dunnings/x/paymentEntry'],
    ['POST', '/accounting/dunnings/x/resolve'],
  ] as const) {
    const response = await anonymous(testApp, url);
    expect(response.status).toBe(401);
    const denied = await call(w.stranger, url, method === 'POST' ? send(undefined) : undefined);
    expect(denied.status).toBe(403);
    expect(reasonOf(denied)).toBe('ACTION_DENIED');
  }
  // A dunning type or a dunning cannot be saved without the permission either.
  const saved = await call(
    w.stranger,
    '/documents/dunning/records',
    send({ values: { customer: w.customer } }),
  );
  expect(saved.status).toBe(403);
  void connectionOf;
});
