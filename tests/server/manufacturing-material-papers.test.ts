// @vitest-environment node

import { createAppTest } from '@nocobase/app-testing/server';
import { expect } from 'vitest';

import { consumptionVoucher } from '../../server/manufacturing/consumption.js';
import {
  defaultEntryRows,
  entryVoucher,
} from '../../server/manufacturing/finished-goods.js';
import {
  pendingTransferRows,
  returnableRows,
  transferVoucher,
} from '../../server/manufacturing/material-issue.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, type Row } from './accounting-fx-world.js';
import {
  approvePaper,
  binQty,
  cancelPaper,
  insert,
  orderOf,
  orderRows,
  paper,
  reasonOf,
  shop,
  transferRows,
  worldFor,
} from './manufacturing-material-world.js';

/**
 * Sản xuất đợt 3 và 5 gộp: the three papers (docs/design/san-xuat-fields/dot-3-xuat-nvl.md, dot-5-nhap-thanh-pham.md) checked against
 * ERPNext `material_transfer.py` (`_validate_no_excess_transfer`, `validate_work_order_status_for_return`, `get_returnable_qty`),
 * `manufacturing.py` (`add_finished_goods`, `check_if_operations_completed`) and `work_order/services/status.py` (`_update_qty_for_purpose`).
 *
 * The papers' types are the three shells of the application until they are joined to it (`material-register.ts`), so this test makes the
 * rows of a paper itself and runs what the approval runs: the voucher the paper asks of the ledger, the ledger, and the step after it.
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worldOf = worldFor('vn_tt99_2025');

test('issue: a transfer moves the material to the workshop and the order counts it; more than needed is refused, the extra percentage lets some more through', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w, { extra: 10 });
  const [first, second] = s.materials as [string, string];

  // The rows the paper starts with: what the order still needs (4 and 6), from the order's source to the workshop.
  const pending = await connectionOf(app).transaction((tx) =>
    pendingTransferRows(tx, s.order),
  );
  expect(pending.map((row) => Number(row.qty))).toEqual([4, 6]);
  expect(pending.map((row) => row.targetWarehouseId)).toEqual([s.wip, s.wip]);

  const id = await paper(
    app,
    'transfer',
    { workOrderId: s.order },
    transferRows(s, [4, 6]),
  );
  await approvePaper(app, 'transfer', id);
  expect(await binQty(app, first, s.source)).toBe(96);
  expect(await binQty(app, first, s.wip)).toBe(4);
  expect(await binQty(app, second, s.wip)).toBe(6);
  const rows = await orderRows(app, s.order);
  expect(rows.map((row) => Number(row.transferredQty))).toEqual([4, 6]);
  expect(
    Number((await orderOf(app, s.order)).materialTransferredForManufacturing),
  ).toBe(20);
  // The rate and value of each row come from the ledger (the material cost 1,000).
  const done = await connectionOf(app)
    .query.selectFrom('manufactureTransferItems')
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  expect(done.map((row) => Number(row.amount))).toEqual([4000, 6000]);
  expect(Number(done[0]!.rate)).toBe(1000);

  // `_validate_no_excess_transfer`: 4 x 110% = 4.4 is the most of the first material; 0.5 more is too much, 0.4 is not.
  const tooMuch = await paper(app, 'transfer', { workOrderId: s.order }, [
    {
      itemId: first,
      qty: 0.5,
      stockQty: 0.5,
      sourceWarehouseId: s.source,
      targetWarehouseId: s.wip,
    },
  ]);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, tooMuch)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS');
  const fits = await paper(app, 'transfer', { workOrderId: s.order }, [
    {
      itemId: first,
      qty: 0.4,
      stockQty: 0.4,
      sourceWarehouseId: s.source,
      targetWarehouseId: s.wip,
    },
  ]);
  await approvePaper(app, 'transfer', fits);
  expect(Number((await orderRows(app, s.order))[0]!.transferredQty)).toBe(4.4);

  // One box of 20 for a row that needs 4: the stock quantity is what counts, so it is refused.
  const box = await paper(app, 'transfer', { workOrderId: s.order }, [
    {
      itemId: second,
      qty: 1,
      conversionFactor: 20,
      stockQty: 20,
      sourceWarehouseId: s.source,
      targetWarehouseId: s.wip,
    },
  ]);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, box)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS');

  // An item the order does not use, an empty paper and a quantity of zero are refused.
  const alien = await paper(app, 'transfer', { workOrderId: s.order }, [
    {
      itemId: s.item,
      qty: 1,
      stockQty: 1,
      sourceWarehouseId: s.source,
      targetWarehouseId: s.wip,
    },
  ]);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, alien)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_ITEM');
  const empty = await paper(app, 'transfer', { workOrderId: s.order }, []);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, empty)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_NO_ROWS');
  const none = await paper(app, 'transfer', { workOrderId: s.order }, [
    {
      itemId: first,
      qty: 0,
      stockQty: 0,
      sourceWarehouseId: s.source,
      targetWarehouseId: s.wip,
    },
  ]);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, none)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_QTY');
});

test('additional transfer: beyond the extra percentage of the order is refused as a whole', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w, { extra: 10 });
  const first = await paper(
    app,
    'transfer',
    { workOrderId: s.order },
    transferRows(s, [4, 6]),
  );
  await approvePaper(app, 'transfer', first);
  // The scarcest row decides how much of the order is covered: 4 and 6 cover 20 of 20. 10% more is 22: 4.4 and 6.6 cover it.
  const within = await paper(
    app,
    'transfer',
    { workOrderId: s.order, isAdditionalTransfer: true },
    transferRows(s, [0.4, 0.6]),
  );
  await approvePaper(app, 'transfer', within);
  const order = await orderOf(app, s.order);
  expect(Number(order.materialTransferredForManufacturing)).toBe(20);
  expect(Number(order.additionalTransferredQty)).toBe(2);
  // More than 22 of the 20: refused.
  const beyond = await paper(
    app,
    'transfer',
    { workOrderId: s.order, isAdditionalTransfer: true },
    transferRows(s, [0.4, 0.6]),
  );
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, beyond)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_ADDITIONAL_EXCESS');
});

test('finished goods: a part, then the rest with a loss; the order counts them, the cost is the material over the quantity that arrives; over the order is refused', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w);
  const [first, second] = s.materials as [string, string];
  await approvePaper(
    app,
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4, 6]),
    ),
  );

  // A part: 8 of 20; the rows by the bill are 1.6 and 2.4.
  const rows8 = await connectionOf(app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 8),
  );
  expect(rows8.map((row) => Number(row.qty))).toEqual([1.6, 2.4]);
  const entry = (made: number, loss: number, rows: Row[]) =>
    paper(
      app,
      'entry',
      {
        workOrderId: s.order,
        itemId: s.item,
        fromWarehouseId: s.wip,
        toWarehouseId: s.fg,
        fgCompletedQty: made,
        processLossQty: loss,
        fgQty: made - loss,
      },
      rows,
    );
  // The engine put the order to "Đang làm" at the first transfer (no hand on the status).
  expect((await orderOf(app, s.order)).status).toBe('active');
  const one = await entry(8, 0, rows8);
  await approvePaper(app, 'entry', one);
  expect((await orderOf(app, s.order)).status).toBe('active');
  expect(await binQty(app, s.item, s.fg)).toBe(8);
  expect(await binQty(app, first, s.wip)).toBeCloseTo(2.4, 6);
  expect(await binQty(app, second, s.wip)).toBeCloseTo(3.6, 6);
  let order = await orderOf(app, s.order);
  expect(Number(order.producedQty)).toBe(8);
  expect(
    (await orderRows(app, s.order)).map((row) => Number(row.consumedQty)),
  ).toEqual([1.6, 2.4]);
  const head1 = await connectionOf(app)
    .query.selectFrom('manufactureEntries')
    .selectAll()
    .where('id', '=', one)
    .executeTakeFirst<Row>();
  // (1.6 + 2.4) x 1,000 over 8 arriving.
  expect(Number(head1!.rate)).toBe(500);
  expect(Number(head1!.totalOutgoingValue)).toBe(4000);

  // The rest: 12 made, 2 lost in making them, 10 arrive; the row quantities are the person's (lowered to what was used).
  const rows12 = await connectionOf(app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 12),
  );
  expect(rows12.map((row) => Number(row.qty))).toEqual([2.4, 3.6]);
  // A loss that is not below the quantity made is refused.
  const lossy = await entry(12, 12, rows12);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => entryVoucher(tx, lossy)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_LOSS');
  const two = await entry(12, 2, rows12);
  await approvePaper(app, 'entry', two);
  // 18 arrived and 2 were lost: the order is made, and the engine completes it.
  expect((await orderOf(app, s.order)).status).toBe('completed');
  order = await orderOf(app, s.order);
  expect(Number(order.producedQty)).toBe(18);
  expect(Number(order.processLossQty)).toBe(2);
  expect(await binQty(app, s.item, s.fg)).toBe(18);
  // (2.4 + 3.6) x 1,000 over 10 arriving.
  const head2 = await connectionOf(app)
    .query.selectFrom('manufactureEntries')
    .selectAll()
    .where('id', '=', two)
    .executeTakeFirst<Row>();
  expect(Number(head2!.rate)).toBe(600);

  // The order is made (18 + 2 lost) and completed: a paper after it is refused for the state.
  const more = await entry(1, 0, [
    { itemId: first, qty: 0.2, stockQty: 0.2, sourceWarehouseId: s.wip },
  ]);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => entryVoucher(tx, more)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_WO_STATE');

  // Cancelling the second entry gives the order its quantities back, and the engine opens it again.
  await cancelPaper(app, 'entry', two);
  expect((await orderOf(app, s.order)).status).toBe('active');
  order = await orderOf(app, s.order);
  expect(Number(order.producedQty)).toBe(8);
  expect(Number(order.processLossQty)).toBe(0);
  expect(await binQty(app, s.item, s.fg)).toBe(8);
});

test('finished goods: a unit that takes whole numbers is filled rounded up', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w);
  await approvePaper(
    app,
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4, 6]),
    ),
  );
  const units = (await orderRows(app, s.order)).map((row) =>
    String(row.stockUomId),
  );
  await connectionOf(app)
    .query.updateTable('uoms')
    .set({ wholeNumber: true })
    .where('id', 'in', units)
    .execute();
  // 8 of 20 asks 1.6 and 2.4 of them.
  const rows = await connectionOf(app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 8),
  );
  expect(rows.map((row) => Number(row.qty))).toEqual([2, 3]);
  // The world is shared by the tests of this file.
  await connectionOf(app)
    .query.updateTable('uoms')
    .set({ wholeNumber: false })
    .where('id', 'in', units)
    .execute();
});

test('finished goods: an order that is not open, an empty entry and a loss that is not below the quantity are refused; an order with operations waits for them', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w);
  await approvePaper(
    app,
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4, 6]),
    ),
  );
  const head = {
    workOrderId: s.order,
    itemId: s.item,
    fromWarehouseId: s.wip,
    toWarehouseId: s.fg,
  };
  const rows = await connectionOf(app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 10),
  );
  const lossy = await paper(
    app,
    'entry',
    { ...head, fgCompletedQty: 10, processLossQty: 10 },
    rows,
  );
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => entryVoucher(tx, lossy)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_LOSS');
  const empty = await paper(app, 'entry', { ...head, fgCompletedQty: 10 }, []);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => entryVoucher(tx, empty)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_NO_ROWS');
  // An order with an operation not done for the quantity.
  await connectionOf(app).transaction(async (tx) => {
    await tx.query
      .updateTable('workOrders')
      .set({ withOperations: true })
      .where('id', '=', s.order)
      .execute();
    await insert(tx, 'workOrderOperations', {
      documentId: s.order,
      sort: 1,
      completedQty: 4,
      processLossQty: 0,
      status: 'inProgress',
    });
  });
  const early = await paper(
    app,
    'entry',
    { ...head, fgCompletedQty: 10 },
    rows,
  );
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => entryVoucher(tx, early)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE');
  // One lost at the first operation and 9 made by both: the whole 10 are handled, the second never had the lost one.
  await connectionOf(app).transaction(async (tx) => {
    await tx.query
      .updateTable('workOrderOperations')
      .set({ sequence: 1, completedQty: 9, processLossQty: 1 })
      .where('documentId', '=', s.order)
      .execute();
    await insert(tx, 'workOrderOperations', {
      documentId: s.order,
      sort: 2,
      sequence: 2,
      completedQty: 9,
      processLossQty: 0,
      status: 'completed',
    });
  });
  await connectionOf(app).transaction((tx) => entryVoucher(tx, early));
  await connectionOf(app).transaction(async (tx) => {
    await tx.query
      .deleteFrom('workOrderOperations')
      .where('documentId', '=', s.order)
      .where('sort', '=', 2)
      .execute();
    await tx.query
      .updateTable('workOrderOperations')
      .set({ processLossQty: 0 })
      .where('documentId', '=', s.order)
      .execute();
  });
  // The operation made 10: it goes through.
  await connectionOf(app).transaction((tx) =>
    tx.query
      .updateTable('workOrderOperations')
      .set({ completedQty: 10, status: 'completed' })
      .where('documentId', '=', s.order)
      .execute(),
  );
  await approvePaper(app, 'entry', early);
  expect(Number((await orderOf(app, s.order)).producedQty)).toBe(10);
  // A finished order takes no more.
  await connectionOf(app).transaction((tx) =>
    tx.query
      .updateTable('workOrders')
      .set({ status: 'completed' })
      .where('id', '=', s.order)
      .execute(),
  );
  const late = await paper(app, 'entry', { ...head, fgCompletedQty: 1 }, rows);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => entryVoucher(tx, late)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_WO_STATE');
});

test('return: only after the order is finished, up to what the workshop still holds; the material goes back to where it came from', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w, { extra: 10 });
  const [first] = s.materials as [string, string];
  // 4.4 and 6.6 go to the workshop (the extra percentage), the entries use 4 and 6.
  await approvePaper(
    app,
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4.4, 6.6]),
    ),
  );
  const back = (qty: number) =>
    paper(app, 'transfer', { workOrderId: s.order, isReturn: true }, [
      {
        itemId: first,
        qty,
        stockQty: qty,
        sourceWarehouseId: s.wip,
        targetWarehouseId: s.source,
      },
    ]);
  // The order is still in progress: no return (material_transfer.py:345).
  const early = await back(0.4);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, early)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_RETURN_STATE');
  // The entry that makes the order is what completes it: the engine does, nothing sets the status by hand.
  const rows = await connectionOf(app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 20),
  );
  await approvePaper(
    app,
    'entry',
    await paper(
      app,
      'entry',
      {
        workOrderId: s.order,
        itemId: s.item,
        fromWarehouseId: s.wip,
        toWarehouseId: s.fg,
        fgCompletedQty: 20,
        processLossQty: 0,
      },
      rows,
    ),
  );
  expect((await orderOf(app, s.order)).status).toBe('completed');
  // What is left: 0.4 of the first material and 0.6 of the second.
  const left = await connectionOf(app).transaction((tx) =>
    returnableRows(tx, s.order),
  );
  expect(left.map((row) => Number(row.qty))).toEqual([0.4, 0.6]);
  const over = await back(0.5);
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => transferVoucher(tx, over)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_RETURN_EXCESS');
  const sourceBefore = await binQty(app, first, s.source);
  const ok = await back(0.4);
  await approvePaper(app, 'transfer', ok);
  expect(await binQty(app, first, s.source)).toBeCloseTo(sourceBefore + 0.4, 6);
  expect(await binQty(app, first, s.wip)).toBeCloseTo(0, 6);
  expect(Number((await orderRows(app, s.order))[0]!.returnedQty)).toBe(0.4);
});

test('consumption: needs the setting; the order counts what was used and the entry takes its value into the cost of what it makes', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const off = await shop(app, w);
  const refused = await paper(
    app,
    'consumption',
    { workOrderId: off.order, fromWarehouseId: off.wip },
    [
      {
        itemId: off.materials[0],
        qty: 1,
        stockQty: 1,
        sourceWarehouseId: off.wip,
      },
    ],
  );
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => consumptionVoucher(tx, refused)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_CONSUMPTION_OFF');

  const s = await shop(app, w, { consumption: true });
  const [first] = s.materials as [string, string];
  await approvePaper(
    app,
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4, 6]),
    ),
  );
  const taken = async (qty: number) =>
    (
      await connectionOf(app).transaction((tx) =>
        defaultEntryRows(tx, s.order, qty),
      )
    ).map((row) => Number(row.qty));
  // The setting on and no paper yet: the entry takes what it takes with the setting off.
  expect(await taken(20)).toEqual([4, 6]);
  const used = await paper(
    app,
    'consumption',
    { workOrderId: s.order, fromWarehouseId: s.wip },
    [{ itemId: first, qty: 1, stockQty: 1, sourceWarehouseId: s.wip }],
  );
  await approvePaper(app, 'consumption', used);
  // 1 of the first material is on the paper: the whole order now takes 3 of it, half of the order its share of the
  // 3 left, and the material on no paper is untouched.
  expect(await taken(20)).toEqual([3, 6]);
  expect(await taken(10)).toEqual([1.5, 3]);
  expect(await binQty(app, first, s.wip)).toBe(3);
  expect(Number((await orderRows(app, s.order))[0]!.consumedQty)).toBe(1);
  // More than the workshop holds of it is refused (4 in, 1 used: 3 left).
  const toomuch = await paper(
    app,
    'consumption',
    { workOrderId: s.order, fromWarehouseId: s.wip },
    [{ itemId: first, qty: 3.5, stockQty: 3.5, sourceWarehouseId: s.wip }],
  );
  expect(
    await reasonOf(() =>
      connectionOf(app).transaction((tx) => consumptionVoucher(tx, toomuch)),
    ),
  ).toBe('ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS');
  // The entry of 10: 1.5 and 3 of the materials (value 4,500; the paper took 1 of the first) and the 1,000 the paper holds.
  const rows = await connectionOf(app).transaction((tx) =>
    defaultEntryRows(tx, s.order, 10),
  );
  const entry = await paper(
    app,
    'entry',
    {
      workOrderId: s.order,
      itemId: s.item,
      fromWarehouseId: s.wip,
      toWarehouseId: s.fg,
      fgCompletedQty: 10,
      processLossQty: 0,
    },
    rows,
  );
  await approvePaper(app, 'entry', entry);
  const head = await connectionOf(app)
    .query.selectFrom('manufactureEntries')
    .selectAll()
    .where('id', '=', entry)
    .executeTakeFirst<Row>();
  expect(Number(head!.consumptionValue)).toBe(1000);
  expect(Number(head!.rate)).toBe(550);
});

test('status: the engine puts the order to "Đang làm" at the first paper below it and back to "Chưa bắt đầu" when that paper is cancelled; "Hoàn thành" only when the entries cover the quantity (and again "Đang làm" when one is cancelled)', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w);
  // An approved order that nothing is below: "Chưa bắt đầu" (ERPNext "Not Started").
  expect((await orderOf(app, s.order)).status).toBe('approved');

  // A draft paper below it does not count (the order type's `draftsBelowDoNotCount`): saving it moves nothing.
  const first = await paper(
    app,
    'transfer',
    { workOrderId: s.order },
    transferRows(s, [4, 6]),
  );
  expect((await orderOf(app, s.order)).status).toBe('approved');

  // The first transfer approved: "Đang làm".
  await approvePaper(app, 'transfer', first);
  expect((await orderOf(app, s.order)).status).toBe('active');

  // Cancelling it, with nothing else below: back to "Chưa bắt đầu".
  await cancelPaper(app, 'transfer', first);
  expect((await orderOf(app, s.order)).status).toBe('approved');

  // Transfer again, then an entry of half: still "Đang làm"; the entry of the other half completes the order.
  await approvePaper(
    app,
    'transfer',
    await paper(
      app,
      'transfer',
      { workOrderId: s.order },
      transferRows(s, [4, 6]),
    ),
  );
  const entry = async (made: number) =>
    paper(
      app,
      'entry',
      {
        workOrderId: s.order,
        itemId: s.item,
        fromWarehouseId: s.wip,
        toWarehouseId: s.fg,
        fgCompletedQty: made,
        processLossQty: 0,
      },
      await connectionOf(app).transaction((tx) =>
        defaultEntryRows(tx, s.order, made),
      ),
    );
  await approvePaper(app, 'entry', await entry(10));
  expect((await orderOf(app, s.order)).status).toBe('active');
  const last = await entry(10);
  await approvePaper(app, 'entry', last);
  expect((await orderOf(app, s.order)).status).toBe('completed');
  expect(Number((await orderOf(app, s.order)).producedQty)).toBe(20);

  // Cancelling the last entry opens the order again.
  await cancelPaper(app, 'entry', last);
  expect((await orderOf(app, s.order)).status).toBe('active');
  expect(Number((await orderOf(app, s.order)).producedQty)).toBe(10);
});

// qt-mold re-check, item 7: a draft written before the material went out kept the time of its creation, so the ledger took its
// rows at a moment the workshop held nothing yet ("Lô không đủ hàng để xuất ở kho này").
test('posting moment: a draft takes the moment it is approved (ERPNext validate_posting_time); a day moved on purpose stays', async ({
  app,
  testApp,
}) => {
  const w = await worldOf(app, testApp);
  const s = await shop(app, w, { consumption: true });
  const [first] = s.materials as [string, string];
  const draft = (head: Row) =>
    paper(
      app,
      'consumption',
      {
        workOrderId: s.order,
        fromWarehouseId: s.wip,
        postingTime: '00:00:01',
        ...head,
      },
      [{ itemId: first, qty: 1, stockQty: 1, sourceWarehouseId: s.wip }],
    );
  const loaded = async (id: string) =>
    connectionOf(app).transaction((tx) => consumptionVoucher(tx, id));

  // Created today with the day it was made: the approval moves it to now, and the paper keeps what the ledger got.
  const fresh = await draft({});
  await approvePaper(
    app,
    'transfer',
    await paper(app, 'transfer', { workOrderId: s.order }, transferRows(s, [4, 6])),
  );
  const voucher = await loaded(fresh);
  expect(voucher.postingTime).not.toBe('00:00:01');
  const stored = await connectionOf(app).transaction((tx) =>
    tx.query
      .selectFrom('manufactureConsumptions')
      .select(['postingTime'])
      .where('id', '=', fresh)
      .executeTakeFirst<Row>(),
  );
  expect(stored!.postingTime).toBe(voucher.postingTime);

  // Made on another day than the one it is dated: that day was chosen, so its time stays.
  const dated = await draft({ createdAt: new Date('2020-01-01T00:00:00') });
  expect((await loaded(dated)).postingTime).toBe('00:00:01');
});
