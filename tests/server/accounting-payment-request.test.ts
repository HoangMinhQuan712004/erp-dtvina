// @vitest-environment node
import { expect } from 'vitest';

import {
  TODAY,
  anonymous,
  call,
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
 * B13, payment request (gd2-nhac-no-lap-lai-bao-cao.md 2; ERPNext payment_request.py): made from an invoice or from its payment
 * schedule, approved (status Requested or Initiated), turned into a payment entry that names it, paid (status and outstanding follow
 * the entry's approval and cancellation), never asking for more than the invoice owes, and posting nothing itself.
 */
const fromInvoice = (w: World, referenceName: string, extra = '', kind = 'salesInvoice') =>
  call(
    w.admin,
    `/accounting/paymentRequests/fromInvoice?referenceDoctype=${kind}&referenceName=${referenceName}${extra}`,
  );

async function saveRequest(w: World, made: Row, values: Row = {}) {
  return call(
    w.admin,
    '/documents/paymentRequest/records',
    send({
      values: { ...made.body.data.values, ...values },
      lines: {
        paymentReference: made.body.data.lines.paymentReference.map(
          (line: Row) => ({ values: line }),
        ),
      },
    }),
  );
}

async function approvedRequest(w: World, referenceName: string, extra = '', kind = 'salesInvoice') {
  const made = await fromInvoice(w, referenceName, extra, kind);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const saved = await saveRequest(w, made);
  expect({ status: saved.status, error: saved.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const done = await step(w, 'paymentRequest', saved.body.data.id, 'submit');
  expect({ status: done.status, error: done.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  return saved.body.data.id as string;
}

async function entryOf(w: World, requestId: string, extra: Row = {}, allocate?: number) {
  const made = await call(w.admin, `/accounting/paymentRequests/${requestId}/paymentEntry`);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 200,
    error: undefined,
  });
  const references = (made.body.data.lines.references as Row[]).map((line) =>
    allocate === undefined ? line : { ...line, allocatedAmount: allocate },
  );
  return call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        ...made.body.data.values,
        postingDate: TODAY,
        paidTo: w.acc['111'],
        ...extra,
      },
      lines: { references: references.map((values) => ({ values })) },
    }),
  );
}

test('a request for the whole invoice: made, saved, approved as Requested, and nothing reaches the ledger', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 10_000_000);
  const made = await fromInvoice(w, id);
  expect(made.body.data.values).toMatchObject({
    paymentRequestType: 'inward',
    grandTotal: 10_000_000,
    referenceName: id,
    partyType: 'customer',
    party: w.customer,
  });
  expect(made.body.data.draft).toBeNull();
  const saved = await saveRequest(w, made);
  expect(saved.status).toBe(201);
  const draft = await row(app, 'paymentRequests', saved.body.data.id);
  expect(draft.paymentRequestStatus).toBe('draft');
  expect(draft.outstandingAmount).toBeNull();
  // A draft of the invoice is offered again instead of a second one.
  expect((await fromInvoice(w, id)).body.data.draft).toBe(saved.body.data.id);
  expect((await step(w, 'paymentRequest', saved.body.data.id, 'submit')).status).toBe(200);
  const approved = await row(app, 'paymentRequests', saved.body.data.id);
  expect(approved.paymentRequestStatus).toBe('requested');
  expect(Number(approved.outstandingAmount)).toBe(10_000_000);
  expect(await glOf(app, saved.body.data.id)).toHaveLength(0);
  // What the invoice owes is all requested now.
  const second = await fromInvoice(w, id);
  expect(second.status).toBe(400);
  expect(reasonOf(second)).toBe('ACCOUNTING_PAYREQ_ALREADY_REQUESTED');
});

test('a request for a purchase invoice is outward and starts as Initiated', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'purchaseInvoice', 3_000_000);
  const request = await approvedRequest(w, id, '', 'purchaseInvoice');
  const stored = await row(app, 'paymentRequests', request);
  expect(stored.paymentRequestType).toBe('outward');
  expect(stored.paymentRequestStatus).toBe('initiated');
  expect(stored.partyType).toBe('supplier');
});

test('a request by payment schedule asks for the sum of its rows, and a row is asked once', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 100_000_000, { paymentTermsTemplate: w.half });
  const schedule = await linesOf(app, 'salesInvoicePaymentSchedule', id);
  expect(schedule).toHaveLength(2);
  const made = await fromInvoice(w, id, `&schedules=${schedule[0].id}`);
  expect(made.body.data.values.grandTotal).toBe(50_000_000);
  expect(made.body.data.lines.paymentReference).toHaveLength(1);
  expect(made.body.data.lines.paymentReference[0]).toMatchObject({
    paymentSchedule: schedule[0].id,
    amount: 50_000_000,
  });
  const saved = await saveRequest(w, made);
  expect(saved.status).toBe(201);
  expect(await linesOf(app, 'paymentReferences', saved.body.data.id)).toHaveLength(1);
  // The same row again: refused.
  const again = await fromInvoice(w, id, `&schedules=${schedule[0].id}`);
  expect(again.status).toBe(400);
  expect(reasonOf(again)).toBe('ACCOUNTING_PAYREQ_SCHEDULE_REQUESTED');
  // Both rows: the first is taken, so the whole is refused; the second alone is allowed.
  const both = await fromInvoice(w, id, `&schedules=${schedule[0].id},${schedule[1].id}`);
  expect(reasonOf(both)).toBe('ACCOUNTING_PAYREQ_SCHEDULE_REQUESTED');
  const other = await fromInvoice(w, id, `&schedules=${schedule[1].id}`);
  expect(other.status).toBe(200);
  expect(other.body.data.values.grandTotal).toBe(50_000_000);
  // A row of another invoice, and a total that is not the sum of the rows.
  const stranger = await invoice(w, 'salesInvoice', 1_000_000, { paymentTermsTemplate: w.half });
  const foreign = await fromInvoice(w, stranger, `&schedules=${schedule[1].id}`);
  expect(reasonOf(foreign)).toBe('ACCOUNTING_PAYREQ_SCHEDULE_OF_OTHER');
  const wrongTotal = await saveRequest(w, other, { grandTotal: 49_000_000 });
  expect(wrongTotal.status).toBe(400);
  expect(reasonOf(wrongTotal)).toBe('ACCOUNTING_PAYREQ_REFERENCE_TOTAL');
});

test('requests together never ask more than the invoice owes', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 10_000_000);
  const made = await fromInvoice(w, id);
  const tooMuch = await saveRequest(w, made, { grandTotal: 10_000_001 });
  expect(tooMuch.status).toBe(400);
  expect(reasonOf(tooMuch)).toBe('ACCOUNTING_PAYREQ_AMOUNT_TOO_HIGH');
  const zero = await saveRequest(w, made, { grandTotal: 0 });
  expect(reasonOf(zero)).toBe('ACCOUNTING_PAYREQ_AMOUNT_ZERO');
  // Half now, the rest later: the second asks for what is left.
  const half = await saveRequest(w, made, { grandTotal: 4_000_000 });
  expect(half.status).toBe(201);
  expect((await step(w, 'paymentRequest', half.body.data.id, 'submit')).status).toBe(200);
  const rest = await fromInvoice(w, id);
  expect(rest.body.data.values.grandTotal).toBe(6_000_000);
  const over = await saveRequest(w, made, { grandTotal: 6_000_001 });
  expect(reasonOf(over)).toBe('ACCOUNTING_PAYREQ_AMOUNT_TOO_HIGH');
});

test('the payment entry made from a request names it; its approval and cancellation move the request', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 10_000_000);
  const request = await approvedRequest(w, id);
  const number = String((await row(app, 'paymentRequests', request)).number);
  // The entry the request makes.
  const drafted = await call(w.admin, `/accounting/paymentRequests/${request}/paymentEntry`);
  expect(drafted.body.data.values.paymentType).toBe('receive');
  expect(drafted.body.data.values.remarks).toBe(
    `Payment Entry against salesInvoice ${String((await row(app, 'salesInvoices', id)).number)} via Payment Request ${number}`,
  );
  expect(drafted.body.data.lines.references[0]).toMatchObject({
    referenceName: id,
    paymentRequest: request,
    allocatedAmount: 10_000_000,
  });
  // More than the request has to be paid: refused.
  const over = await entryOf(w, request, {}, 10_000_001);
  expect(over.status).toBe(400);
  // Four million first: partly paid.
  const part = await entryOf(w, request, { paidAmount: 4_000_000, receivedAmount: 4_000_000 }, 4_000_000);
  expect({ status: part.status, error: part.body.error }).toEqual({ status: 201, error: undefined });
  expect((await step(w, 'paymentEntry', part.body.data.id, 'submit')).status).toBe(200);
  let stored = await row(app, 'paymentRequests', request);
  expect(stored.paymentRequestStatus).toBe('partiallyPaid');
  expect(Number(stored.outstandingAmount)).toBe(6_000_000);
  // Then the rest: paid.
  const rest = await call(w.admin, `/accounting/paymentRequests/${request}/paymentEntry`);
  expect(rest.body.data.lines.references[0].allocatedAmount).toBe(6_000_000);
  const last = await entryOf(w, request, { paidAmount: 6_000_000, receivedAmount: 6_000_000 });
  expect(last.status).toBe(201);
  expect((await step(w, 'paymentEntry', last.body.data.id, 'submit')).status).toBe(200);
  stored = await row(app, 'paymentRequests', request);
  expect(stored.paymentRequestStatus).toBe('paid');
  expect(Number(stored.outstandingAmount)).toBe(0);
  // A paid request with a live payment entry cannot be cancelled.
  const refused = await step(w, 'paymentRequest', request, 'cancel');
  expect(refused.status).toBe(400);
  expect(reasonOf(refused)).toBe('ACCOUNTING_PAYREQ_ENTRY_EXISTS');
  // Cancelling the last entry gives the request its money back.
  expect((await step(w, 'paymentEntry', last.body.data.id, 'cancel')).status).toBe(200);
  stored = await row(app, 'paymentRequests', request);
  expect(stored.paymentRequestStatus).toBe('partiallyPaid');
  expect(Number(stored.outstandingAmount)).toBe(6_000_000);
  expect((await step(w, 'paymentEntry', part.body.data.id, 'cancel')).status).toBe(200);
  stored = await row(app, 'paymentRequests', request);
  expect(stored.paymentRequestStatus).toBe('requested');
  expect(Number(stored.outstandingAmount)).toBe(10_000_000);
  // Now it may be cancelled.
  expect((await step(w, 'paymentRequest', request, 'cancel')).status).toBe(200);
  expect((await row(app, 'paymentRequests', request)).paymentRequestStatus).toBe('cancelled');
  const none = await call(w.admin, `/accounting/paymentRequests/${request}/paymentEntry`);
  expect(reasonOf(none)).toBe('ACCOUNTING_PAYREQ_NOT_APPROVED');
});

test('a draft request cannot make a payment entry, and a party that is not the invoice\'s is refused', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 2_000_000);
  const saved = await saveRequest(w, await fromInvoice(w, id));
  const early = await call(w.admin, `/accounting/paymentRequests/${saved.body.data.id}/paymentEntry`);
  expect(reasonOf(early)).toBe('ACCOUNTING_PAYREQ_NOT_APPROVED');
  const wrongParty = await saveRequest(w, await fromInvoice(w, id), { party: w.supplier });
  expect(wrongParty.status).toBe(400);
  expect(reasonOf(wrongParty)).toBe('ACCOUNTING_PAYREQ_PARTY');
  const wrongType = await saveRequest(w, await fromInvoice(w, id), { partyType: 'supplier' });
  expect(reasonOf(wrongType)).toBe('ACCOUNTING_PAYREQ_PARTY_TYPE');
});

test('a payment entry row cannot name a request that does not exist', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 2_000_000);
  const made = await call(
    w.admin,
    '/documents/paymentEntry/records',
    send({
      values: {
        paymentType: 'receive',
        postingDate: TODAY,
        partyType: 'customer',
        party: w.customer,
        paidTo: w.acc['111'],
        paidAmount: 100,
      },
      lines: {
        references: [
          {
            values: {
              referenceDoctype: 'salesInvoice',
              referenceName: id,
              allocatedAmount: 100,
              paymentRequest: 'nope',
            },
          },
        ],
      },
    }),
  );
  expect(made.status).toBe(400);
  expect(reasonOf(made)).toBe('ACCOUNTING_PAYREQ_UNKNOWN');
});

test('who may do what: no sign-in is 401, no role is 403', async ({ app, testApp }) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 1_000_000);
  for (const url of [
    `/accounting/paymentRequests/fromInvoice?referenceDoctype=salesInvoice&referenceName=${id}`,
    '/accounting/paymentRequests/x/paymentEntry',
  ]) {
    expect((await anonymous(testApp, url)).status).toBe(401);
    const denied = await call(w.stranger, url);
    expect(denied.status).toBe(403);
    expect(reasonOf(denied)).toBe('ACTION_DENIED');
  }
  const saved = await call(w.stranger, '/documents/paymentRequest/records', send({ values: {} }));
  expect(saved.status).toBe(403);
});

// add-e3: `get_available_payment_schedules`, `fetch_payment_schedule_in_payment_request` and `create_pr_in_draft_status`.
const availableOf = (w: World, id: string, kind = 'salesInvoice') =>
  call(
    w.admin,
    `/accounting/paymentRequests/availableSchedules?referenceDoctype=${kind}&referenceName=${id}`,
  );
const settingOf = async (w: World, values: Row) =>
  expect(
    (await call(w.admin, '/accounting/settings', send(values, 'PUT'))).status,
  ).toBe(200);

test('the invoice\'s free schedule rows are offered with the two settings, and a row asked for is no longer free', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 100_000_000, { paymentTermsTemplate: w.half });
  const schedule = await linesOf(app, 'salesInvoicePaymentSchedule', id);
  const free = await availableOf(w, id);
  expect(free.status).toBe(200);
  expect(free.body.data.items).toHaveLength(2);
  expect(free.body.data.items.map((item: Row) => item.id).sort()).toEqual(
    schedule.map((item) => item.id).sort(),
  );
  // ERPNext's defaults: ask which rows, and save the request as a draft at once.
  expect(free.body.data).toMatchObject({ askWhich: true, saveAsDraft: true });
  await settingOf(w, { fetchPaymentScheduleInPaymentRequest: false, createPrInDraftStatus: false });
  expect((await availableOf(w, id)).body.data).toMatchObject({
    askWhich: false,
    saveAsDraft: false,
  });
  await settingOf(w, { fetchPaymentScheduleInPaymentRequest: true, createPrInDraftStatus: true });
  const first = String(schedule[0].id);
  const made = await call(
    w.admin,
    '/accounting/paymentRequests/fromInvoice',
    send({ referenceDoctype: 'salesInvoice', referenceName: id, schedules: [first] }),
  );
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  expect(made.body.data.existing).toBe(false);
  const stored = await row(app, 'paymentRequests', made.body.data.id);
  expect(stored.paymentRequestStatus).toBe('draft');
  expect(Number(stored.grandTotal)).toBe(Number(schedule[0].paymentAmount));
  const left = await availableOf(w, id);
  expect(left.body.data.items.map((item: Row) => item.id)).toEqual([schedule[1].id]);
});

test('saving the request at once gives the draft that already exists instead of a second one', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 10_000_000);
  // An invoice with no payment terms still has its one row, the due date.
  expect((await availableOf(w, id)).body.data.items).toHaveLength(1);
  const first = await call(
    w.admin,
    '/accounting/paymentRequests/fromInvoice',
    send({ referenceDoctype: 'salesInvoice', referenceName: id }),
  );
  expect(first.status).toBe(201);
  const again = await call(w.admin, '/accounting/paymentRequests/fromInvoice', send({ referenceDoctype: 'salesInvoice', referenceName: id }));
  expect(again.status).toBe(201);
  expect(again.body.data).toMatchObject({ id: first.body.data.id, existing: true });
});

test('the schedule rows and the saving at once need the right to make a request: 401 and 403', async ({
  app,
  testApp,
}) => {
  const w = await world(app, testApp);
  const id = await invoice(w, 'salesInvoice', 1_000_000);
  const free = `/accounting/paymentRequests/availableSchedules?referenceDoctype=salesInvoice&referenceName=${id}`;
  expect((await anonymous(testApp, free)).status).toBe(401);
  const denied = await call(w.stranger, free);
  expect(denied.status).toBe(403);
  expect(reasonOf(denied)).toBe('ACTION_DENIED');
  const post = await call(
    w.stranger,
    '/accounting/paymentRequests/fromInvoice',
    send({ referenceDoctype: 'salesInvoice', referenceName: id }),
  );
  expect(post.status).toBe(403);
  expect(reasonOf(post)).toBe('ACTION_DENIED');
});
