// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { createStandaloneServer } from '../../server/standalone.js';
import {
  anonymous,
  call,
  connectionOf,
  rowOf,
  send,
  step,
  type Row,
} from './accounting-fx-world.js';
import {
  approve,
  buildWorld,
  entries,
  periodic,
  stockRows,
  today,
  type World,
} from './purchasing-cases.js';
import {
  customerOf,
  deliveredNote,
  numberOfDoc,
  orderOf,
  returnNoteOf,
  stocked,
} from './sales-return-cases.js';

/**
 * Bán hàng dot 4 (docs/design/ban-hang-fields/dot-4-tra-hang.md 1, 3, 4, 5.1, 6), TT99: the delivery note that takes goods back. The
 * stock goes back at the cost it left at, Nợ 156 / Có 632 are the reverse of the delivery, the rows and the order count what came back.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

let built: Promise<World> | undefined;
const worldOf = (
  app: Parameters<typeof buildWorld>[0],
  testApp: Parameters<typeof buildWorld>[1],
) => (built ??= buildWorld(app, testApp, 'vn_tt99_2025'));

const orderLine = async (
  app: Parameters<typeof buildWorld>[0],
  id: string,
): Promise<Row> => rowOf(app, 'salesOrderItems', id);

test('the example of the spec: 3 of 10 come back, the stock and the books go back at cost, the rows and the order count them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 20);
  const from = await orderOf(app, w, customer, item, 10);
  const sent = await deliveredNote(app, w, customer, item, 10, from);
  expect(await entries(app, sent.note)).toEqual([
    '156 C 800000',
    '632 D 800000',
  ]);

  const made = await returnNoteOf(w, sent, 3);
  expect({ status: made.status, error: made.body.error }).toEqual({
    status: 201,
    error: undefined,
  });
  const id = String(made.body.data!.id);
  // The number is the one of the note it returns with a suffix; the second return takes the next one.
  const sourceNumber = await numberOfDoc(app, 'deliveryNotes', sent.note);
  expect(await numberOfDoc(app, 'deliveryNotes', id)).toBe(
    `${sourceNumber}-TH1`,
  );
  const draft = await rowOf(app, 'deliveryNotes', id);
  expect(draft.isReturn).toBeTruthy();
  expect(String(draft.returnReason)).toBe('Máy kêu to');
  expect(Number(draft.progressInvoiced)).toBe(100);
  expect(Number(draft.totalQty)).toBe(-3);
  expect(Number(draft.grandTotal)).toBe(-300_000);
  const row = (await connectionOf(app)
    .query.selectFrom('deliveryNoteItems')
    .selectAll()
    .where('documentId', '=', id)
    .executeTakeFirstOrThrow<Row>()) as Row;
  expect(Number(row.qty)).toBe(-3);
  expect(Number(row.stockQty)).toBe(-3);
  expect(Number(row.amount)).toBe(-300_000);
  expect(String(row.dnDetail)).toBe(sent.line);
  expect(String(row.soDetail)).toBe(from.line);

  await approve(w, 'deliveryNote', id);
  // Back at the cost they left at (80,000), not at the price (100,000).
  expect(await stockRows(app, id)).toEqual(['3 x 80000']);
  expect(await entries(app, id)).toEqual(['156 D 240000', '632 C 240000']);
  const after = await rowOf(app, 'deliveryNotes', id);
  expect(Number(after.costOfGoods)).toBe(240_000);
  expect(
    Number(
      (
        await connectionOf(app)
          .query.selectFrom('deliveryNoteItems')
          .select(['incomingRate'])
          .where('documentId', '=', id)
          .executeTakeFirstOrThrow<Row>()
      ).incomingRate,
    ),
  ).toBe(80_000);

  // "Đã trả" on the row and the share returned of the note; what is left to bill follows what came back.
  expect(
    Number((await rowOf(app, 'deliveryNoteItems', sent.line)).returnedQty),
  ).toBe(3);
  expect(
    Number((await rowOf(app, 'deliveryNotes', sent.note)).progressReturned),
  ).toBe(30);
  // The order: delivered 10 - 3 = 7, returned 3 (so that `qtyNet` = min(10, max(10 - 3, 7)) = 7).
  const line = await orderLine(app, from.line);
  expect(Number(line.deliveredQty)).toBe(7);
  expect(Number(line.returnedQty)).toBe(3);

  // A second return is the next number, and the last 7 are the most that can still come back.
  const second = await returnNoteOf(w, sent, 7);
  const secondId = String(second.body.data!.id);
  expect(await numberOfDoc(app, 'deliveryNotes', secondId)).toBe(
    `${sourceNumber}-TH2`,
  );
  await approve(w, 'deliveryNote', secondId);
  expect(
    Number((await rowOf(app, 'deliveryNotes', sent.note)).progressReturned),
  ).toBe(100);
  expect(Number((await orderLine(app, from.line)).deliveredQty)).toBe(0);
  // The source note with returns standing on it is not cancelled first.
  const refused = await step(w.admin, 'deliveryNote', sent.note, 'cancel');
  expect(refused.body.error?.reason).toBe('SALES_HAS_NEXT_DOC');

  // Cancelling a return takes the goods out again, and the counts go back.
  expect((await step(w.admin, 'deliveryNote', secondId, 'cancel')).status).toBe(
    200,
  );
  expect(await stockRows(app, secondId)).toEqual([]);
  expect(
    Number((await rowOf(app, 'deliveryNotes', sent.note)).progressReturned),
  ).toBe(30);
  expect(Number((await orderLine(app, from.line)).deliveredQty)).toBe(7);
});

test('a return does not go past what the note delivered less what came back, nor past its price, and needs a reason', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const sent = await deliveredNote(app, w, customer, item, 4);
  const over = await returnNoteOf(w, sent, 5);
  expect(over.status).toBe(400);
  expect(over.body.error?.reason).toBe('SALES_RETURN_QTY_EXCEEDS');
  expect(over.body.error?.metadata).toMatchObject({ remaining: 4 });

  const dear = await call(
    w.admin,
    '/documents/deliveryNote/records',
    send({
      values: {
        isReturn: true,
        returnAgainst: sent.note,
        returnReason: 'Sai quy cách',
        postingDate: today,
      },
      lines: {
        items: [{ values: { dnDetail: sent.line, qty: 1, rate: 100_001 } }],
        taxes: [],
      },
    }),
  );
  expect(dear.status).toBe(400);
  expect(dear.body.error?.reason).toBe('SALES_RETURN_RATE_EXCEEDS');

  const noReason = await returnNoteOf(w, sent, 1, { returnReason: '' });
  expect(noReason.status).toBe(400);
  expect(noReason.body.error?.reason).toBe('SALES_RETURN_REASON');

  // Two drafts that each fit alone: the second is told at approval, under the lock.
  const one = String((await returnNoteOf(w, sent, 3)).body.data!.id);
  const two = String((await returnNoteOf(w, sent, 3)).body.data!.id);
  await approve(w, 'deliveryNote', one);
  const refused = await step(w.admin, 'deliveryNote', two, 'submit');
  expect(refused.body.error?.reason).toBe('SALES_RETURN_QTY_EXCEEDS');
  expect(await stockRows(app, two)).toEqual([]);
});

test('a return of a cancelled note is 409, of a draft or of another return is refused', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const gone = await deliveredNote(app, w, customer, item, 2);
  expect(
    (await step(w.admin, 'deliveryNote', gone.note, 'cancel')).status,
  ).toBe(200);
  const cancelled = await returnNoteOf(w, gone, 1);
  expect(cancelled.status).toBe(409);
  expect(cancelled.body.error?.reason).toBe('SALES_RETURN_AGAINST_CANCELLED');

  const sent = await deliveredNote(app, w, customer, item, 2);
  const back = String((await returnNoteOf(w, sent, 1)).body.data!.id);
  await approve(w, 'deliveryNote', back);
  const again = await returnNoteOf(
    w,
    {
      note: back,
      line: String(
        (
          await connectionOf(app)
            .query.selectFrom('deliveryNoteItems')
            .select(['id'])
            .where('documentId', '=', back)
            .executeTakeFirstOrThrow<Row>()
        ).id,
      ),
    },
    1,
  );
  expect(again.status).toBe(400);
  expect(again.body.error?.reason).toBe('SALES_RETURN_SOURCE');
});

test('under periodic inventory the goods go back to the warehouse and no journal is written', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const customer = await customerOf(w);
  const item = await stocked(app, w, 10);
  const sent = await deliveredNote(app, w, customer, item, 4);
  await periodic(app, true);
  try {
    const id = String((await returnNoteOf(w, sent, 2)).body.data!.id);
    await approve(w, 'deliveryNote', id);
    expect(await stockRows(app, id)).toEqual(['2 x 80000']);
    expect(await entries(app, id)).toEqual([]);
  } finally {
    await periodic(app, false);
  }
});

test('the return of a note ties to a session (401)', async ({
  app,
  testApp,
}) => {
  await worldOf(app, testApp);
  expect(
    (await anonymous(testApp, '/documents/deliveryNote/records')).status,
  ).toBe(401);
});
