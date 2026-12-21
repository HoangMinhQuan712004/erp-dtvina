// @vitest-environment node
import { createAppTest } from '@nocobase/app-testing/server';
import type { Application } from '@nocobase/app-server/application';
import type { DatabaseConnection } from '@nocobase/db';
import { expect } from 'vitest';

import { DocumentChain } from '../../server/documents/chain.js';
import {
  documentRegistryToken,
  docKey,
} from '../../server/documents/registry.js';
import {
  afterJobCardStep,
  fillJobCard,
  totalsOf,
  workstationMinutes,
} from '../../server/manufacturing/job-card.js';
import { processEngineToken } from '../../server/process/engine.js';
import { createStandaloneServer } from '../../server/standalone.js';
import { connectionOf, type Row } from './accounting-fx-world.js';
import {
  ID,
  insert,
  orderOf,
  reasonOf,
  worldFor,
} from './manufacturing-material-world.js';
import { plant, type Plant } from './manufacturing-job-card-world.js';

/**
 * Sản xuất đợt 4, the job card (docs/design/san-xuat-fields/dot-4-phieu-cong-doan.md) checked against ERPNext `job_card.py`
 * (`validate_time_logs`, `set_process_loss`, `validate_job_card_qty`, `validate_sequence_id`, `validate_input_from_previous_operations`,
 * `validate_later_operations`, `update_work_order`) and `work_order/services/operations.py` (`update_operation_status`,
 * `calculate_operating_cost`).
 *
 * The card's type is the shell of the application until it is joined to it (`job-card-register.ts`), so this test makes the rows of a
 * card itself, runs what a save runs (`fillJobCard`) and what the approval runs (`afterJobCardStep`, the chain, the engine's `settle`).
 */
const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
  },
});

const worldOf = worldFor('vn_tt99_2025');

const at = (hour: number, minute = 0) =>
  new Date(Date.UTC(2026, 11, 20, hour, minute));

const cardOf = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('jobCards')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>() as Promise<Row>;

const opRow = (app: Application, id: string) =>
  connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>() as Promise<Row>;

interface Log {
  readonly employeeName?: string;
  readonly from: Date;
  readonly to: Date;
  readonly completedQty: number;
}

/** A card as a save leaves it: `fillJobCard` fills and checks, then the head and the time logs are written as a draft. */
async function saveCard(
  app: Application,
  p: Plant,
  at_: number,
  head: Row,
  logs: readonly Log[],
  id: string | null = null,
): Promise<string> {
  const rows: Row[] = logs.map((log) => ({
    // One person per order: the tests share the application, and a person working twice at once is refused across orders.
    employeeName: log.employeeName
      ? `${log.employeeName} ${p.order.slice(0, 6)}`
      : null,
    fromTime: log.from,
    toTime: log.to,
    completedQty: log.completedQty,
  }));
  const chain = new DocumentChain(app.container.resolve(documentRegistryToken));
  return connectionOf(app).transaction(async (tx) => {
    const merged: Row = {
      workOrderId: p.order,
      workOrderOperationId: p.rows[at_],
      ...head,
    };
    const values: Row = {};
    await fillJobCard(tx, id, merged, rows, values);
    const cardId = id ?? ID();
    if (id) {
      await tx.query
        .updateTable('jobCards')
        .set({ ...head, ...values })
        .where('id', '=', id)
        .execute();
      await tx.query
        .deleteFrom('jobCardTimeLogs')
        .where('documentId', '=', id)
        .execute();
    } else {
      await insert(tx, 'jobCards', {
        id: cardId,
        status: 'draft',
        postingDate: '2026-12-20',
        createdAt: new Date(),
        updatedAt: new Date(),
        ...merged,
        ...values,
      });
    }
    let sort = 0;
    for (const row of rows) {
      sort += 1;
      await insert(tx, 'jobCardTimeLogs', { documentId: cardId, sort, ...row });
    }
    if (!id) {
      await chain.register(tx, {
        type: 'jobCard',
        recordId: cardId,
        number: null,
        status: 'draft',
        unitId: null,
        ownerId: null,
        createdById: null,
      });
      await chain.link(tx, docKey('jobCard', cardId), [
        { key: docKey('workOrder', p.order) },
      ]);
    }
    return cardId;
  });
}

const stepOf = async (
  app: Application,
  id: string,
  status: 'approved' | 'cancelled',
  run: (tx: DatabaseConnection) => Promise<void>,
) =>
  connectionOf(app).transaction(async (tx) => {
    const card = (await tx.query
      .selectFrom('jobCards')
      .select(['workOrderId'])
      .where('id', '=', id)
      .executeTakeFirst<Row>())!;
    await tx.query
      .updateTable('jobCards')
      .set({ status })
      .where('id', '=', id)
      .execute();
    await new DocumentChain(app.container.resolve(documentRegistryToken)).touch(
      tx,
      docKey('jobCard', id),
      { status },
    );
    await run(tx);
    await app.container
      .resolve(processEngineToken)
      .settle(tx, [docKey('workOrder', String(card.workOrderId))], {
        type: 'jobCard',
        id,
        number: null,
      });
  });

/** What the approval does: the status first (the other cards count it as made), then the step after it and the engine. */
const approveCard = (app: Application, id: string) =>
  stepOf(app, id, 'approved', (tx) =>
    afterJobCardStep(tx, { id, cancelling: false }),
  );
const cancelCard = (app: Application, id: string) =>
  stepOf(app, id, 'cancelled', (tx) =>
    afterJobCardStep(tx, { id, cancelling: true }),
  );

const reason = (app: Application, run: () => Promise<unknown>) => {
  void app;
  return reasonOf(run);
};

test('the minutes a card keeps its workstation busy: logs that overlap count once, a log with minutes and no times adds them', () => {
  const log = (a: Date, b: Date) => ({ fromTime: a, toTime: b });
  // Two people from 8:00 to 9:00 and one from 8:30 to 10:00: 120 minutes, not 150.
  expect(
    workstationMinutes([
      log(at(8), at(9)),
      log(at(8), at(9)),
      log(at(8, 30), at(10)),
    ]),
  ).toBe(120);
  // A gap is not counted; a log with minutes only adds them.
  expect(
    workstationMinutes([
      log(at(8), at(9)),
      log(at(10), at(10, 30)),
      { timeInMins: 15 },
    ]),
  ).toBe(105);
  // The loss (`set_process_loss`): nothing made nor lost yet is no loss; once something is made the rest not left for another card is lost.
  const logs = [{ completedQty: 15 }];
  expect(totalsOf({ forQuantity: 20 }, []).loss).toBe(0);
  expect(totalsOf({ forQuantity: 20 }, logs).loss).toBe(5);
  expect(totalsOf({ forQuantity: 20, pendingQty: 3 }, logs).loss).toBe(2);
  expect(totalsOf({ forQuantity: 15 }, logs).loss).toBe(0);
});

test('save: the card takes its operation, workstation, sequence and quantity from the order, the logs their minutes, and the loss follows', async ({
  app,
  testApp,
}) => {
  const p = await plant(app, await worldOf(app, testApp));
  const id = await saveCard(app, p, 0, {}, [
    { employeeName: 'An', from: at(8), to: at(9), completedQty: 10 },
    { employeeName: 'Binh', from: at(8, 30), to: at(9, 30), completedQty: 6 },
  ]);
  const card = await cardOf(app, id);
  const order = await connectionOf(app)
    .query.selectFrom('workOrderOperations')
    .selectAll()
    .where('id', '=', p.rows[0])
    .executeTakeFirst<Row>();
  expect([
    card.operationId,
    card.workstationId,
    Number(card.sequence),
    Number(card.forQuantity),
    Number(card.hourRate),
    Number(card.timeRequired),
  ]).toEqual([order!.operationId, order!.workstationId, 1, 20, 60000, 60]);
  // 8:00 to 9:30 is 90 minutes (the two overlap), 16 made of 20, the other 4 lost.
  expect(Number(card.totalTimeInMins)).toBe(90);
  expect(Number(card.totalCompletedQty)).toBe(16);
  expect(Number(card.processLossQty)).toBe(4);
  expect(card.workStatus).toBe('inProgress');
  const logs = await connectionOf(app)
    .query.selectFrom('jobCardTimeLogs')
    .select(['timeInMins'])
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  expect(logs.map((log) => Number(log.timeInMins))).toEqual([60, 60]);
});

test('save: an end before the start, one person twice at once, a pending quantity too large and cards past the order are refused', async ({
  app,
  testApp,
}) => {
  const p = await plant(app, await worldOf(app, testApp));
  const check = (run: () => Promise<unknown>) => reason(app, run);
  expect(
    await check(() =>
      saveCard(app, p, 0, {}, [{ from: at(9), to: at(8), completedQty: 1 }]),
    ),
  ).toBe('ACCOUNTING_MFG_JOB_CARD_TIME');
  // The same person on two rows that overlap.
  expect(
    await check(() =>
      saveCard(app, p, 0, {}, [
        { employeeName: 'An', from: at(8), to: at(9), completedQty: 1 },
        { employeeName: 'An', from: at(8, 30), to: at(9, 30), completedQty: 1 },
      ]),
    ),
  ).toBe('ACCOUNTING_MFG_JOB_CARD_OVERLAP');
  // Another card, another operation: the person is still working.
  await saveCard(app, p, 0, { forQuantity: 10 }, [
    { employeeName: 'Chi', from: at(8), to: at(9), completedQty: 1 },
  ]);
  expect(
    await check(() =>
      saveCard(app, p, 0, { forQuantity: 5 }, [
        {
          employeeName: 'Chi',
          from: at(8, 30),
          to: at(9, 30),
          completedQty: 1,
        },
      ]),
    ),
  ).toBe('ACCOUNTING_MFG_JOB_CARD_OVERLAP');
  // 15 made of 20: at most 5 can be left for another card.
  expect(
    await check(() =>
      saveCard(app, p, 1, { pendingQty: 6 }, [
        { from: at(8), to: at(9), completedQty: 15 },
      ]),
    ),
  ).toBe('ACCOUNTING_MFG_JOB_CARD_PENDING');
  // The first card of the operation is for 10 (the order's 20: 10 left for others); 11 more passes the order.
  expect(await check(() => saveCard(app, p, 0, { forQuantity: 11 }, []))).toBe(
    'ACCOUNTING_MFG_JOB_CARD_QTY',
  );
  const fits = await saveCard(app, p, 0, { forQuantity: 10 }, []);
  expect(Number((await cardOf(app, fits)).forQuantity)).toBe(10);
  // A card with no quantity is for what is left (nothing now).
  const none = await saveCard(app, p, 0, {}, []);
  expect(Number((await cardOf(app, none)).forQuantity)).toBe(0);
});

test('approval: needs time logs, the quantities add up; the operation row and the order take the hours, the quantities and the cost; the order starts', async ({
  app,
  testApp,
}) => {
  const p = await plant(app, await worldOf(app, testApp));
  expect((await orderOf(app, p.order)).status).toBe('approved');

  const empty = await saveCard(app, p, 0, { forQuantity: 5 }, []);
  expect(await reason(app, () => approveCard(app, empty))).toBe(
    'ACCOUNTING_MFG_JOB_CARD_NO_TIME_LOGS',
  );
  // Made nothing and lost nothing: 0 + 0 + 0 is not the 20 the card is for.
  const nothing = await saveCard(app, p, 0, { forQuantity: 5 }, [
    { from: at(8), to: at(9), completedQty: 0 },
  ]);
  expect(await reason(app, () => approveCard(app, nothing))).toBe(
    'ACCOUNTING_MFG_JOB_CARD_NOT_ADDING_UP',
  );
  // A card on hold cannot be approved.
  const held = await saveCard(app, p, 0, { forQuantity: 5, isPaused: true }, [
    { from: at(8), to: at(9), completedQty: 5 },
  ]);
  expect(await reason(app, () => approveCard(app, held))).toBe(
    'ACCOUNTING_MFG_JOB_CARD_PAUSED',
  );
  // Those were drafts: the order still counts nothing.
  expect((await orderOf(app, p.order)).status).toBe('approved');
});

test('approval: the first operation, 18 made and 2 lost in 90 minutes', async ({
  app,
  testApp,
}) => {
  const p = await plant(app, await worldOf(app, testApp));
  const first = await saveCard(app, p, 0, {}, [
    { employeeName: 'An', from: at(8), to: at(9, 30), completedQty: 18 },
  ]);
  expect(Number((await cardOf(app, first)).processLossQty)).toBe(2);
  await approveCard(app, first);
  const row = await opRow(app, p.rows[0]!);
  expect([
    Number(row.completedQty),
    Number(row.processLossQty),
    Number(row.pendingQty),
    Number(row.actualOperationTime),
    row.status,
    // 90 minutes at 60,000 an hour.
    Number(row.actualOperatingCost),
  ]).toEqual([18, 2, 0, 90, 'completed', 90000]);
  const order = await orderOf(app, p.order);
  // The engine put the order to "Đang làm" at the first approved card; the order's cost is the actual cost of the operations (:78).
  expect(order.status).toBe('active');
  expect(Number(order.actualOperatingCost)).toBe(90000);
  expect(Number(order.totalOperatingCost)).toBe(90000);
  // The second operation has no card: its planned cost does not count once something is actual (`actual or planned`).
  expect(Number((await opRow(app, p.rows[1]!)).actualOperatingCost)).toBe(0);

  // Cancelling the only card: the order goes back to "Chưa bắt đầu", the row to nothing, the cost to the planned one.
  await cancelCard(app, first);
  const back = await opRow(app, p.rows[0]!);
  expect([Number(back.completedQty), back.status]).toEqual([0, 'pending']);
  const reset = await orderOf(app, p.order);
  expect(reset.status).toBe('approved');
  expect(Number(reset.actualOperatingCost)).toBe(0);
  expect(Number(reset.totalOperatingCost)).toBe(
    Number(reset.plannedOperatingCost),
  );
});

test('two cards of one operation: the row adds them; the pending quantity is left to the other card', async ({
  app,
  testApp,
}) => {
  const p = await plant(app, await worldOf(app, testApp));
  // 12 of 20 made and 8 left for another card: nothing lost.
  const one = await saveCard(app, p, 0, { forQuantity: 20, pendingQty: 8 }, [
    { from: at(8), to: at(9), completedQty: 12 },
  ]);
  expect(Number((await cardOf(app, one)).processLossQty)).toBe(0);
  await approveCard(app, one);
  let row = await opRow(app, p.rows[0]!);
  expect([
    Number(row.completedQty),
    Number(row.pendingQty),
    row.status,
  ]).toEqual([12, 8, 'inProgress']);
  // The 8 left take a card of their own (the quantities of the cards: 20 - 8 + 8 = 20, within the order).
  const two = await saveCard(app, p, 0, { forQuantity: 8 }, [
    { from: at(10), to: at(10, 30), completedQty: 7 },
  ]);
  expect(Number((await cardOf(app, two)).processLossQty)).toBe(1);
  await approveCard(app, two);
  row = await opRow(app, p.rows[0]!);
  expect([
    Number(row.completedQty),
    Number(row.processLossQty),
    Number(row.actualOperationTime),
    row.status,
  ]).toEqual([19, 1, 90, 'completed']);
});

test('the order of the operations: the second waits for the first, makes no more than it did, and the first cannot be cancelled under it', async ({
  app,
  testApp,
}) => {
  const p = await plant(app, await worldOf(app, testApp));
  // Nothing of the first operation yet: a time log on the second is refused (`validate_previous_operation`).
  expect(
    await reason(app, () =>
      saveCard(app, p, 1, {}, [{ from: at(8), to: at(9), completedQty: 5 }]),
    ),
  ).toBe('ACCOUNTING_MFG_JOB_CARD_PREVIOUS_NOT_DONE');
  // A draft with no log and no loss may be made at any time.
  const draft = await saveCard(app, p, 1, {}, []);
  expect(Number((await cardOf(app, draft)).forQuantity)).toBe(20);

  const first = await saveCard(app, p, 0, {}, [
    { from: at(8), to: at(9), completedQty: 15 },
  ]);
  await approveCard(app, first);
  // The first made 15 (and lost 5): the second cannot make 16.
  expect(
    await reason(app, () =>
      saveCard(
        app,
        p,
        1,
        {},
        [{ from: at(9), to: at(10), completedQty: 16 }],
        draft,
      ),
    ),
  ).toBe('ACCOUNTING_MFG_JOB_CARD_MORE_THAN_PREVIOUS');
  // 15 is the first operation's whole; its loss of 5 covers the gap of the second card's quantity (20 for 15 made and 5 lost).
  await saveCard(
    app,
    p,
    1,
    { forQuantity: 20 },
    [{ from: at(9), to: at(10), completedQty: 15 }],
    draft,
  );
  await approveCard(app, draft);
  const second = await cardOf(app, draft);
  // `validate_input_from_previous_operations`: the second's loss of 5 is taken off with 5 of its quantity (15 + 5 over the previous 15).
  expect([
    Number(second.forQuantity),
    Number(second.processLossQty),
    Number(second.totalCompletedQty),
  ]).toEqual([15, 0, 15]);
  expect((await opRow(app, p.rows[1]!)).status).toBe('completed');
  // The first cannot be cancelled while the second holds more than it would have (`validate_later_operations`).
  expect(await reason(app, () => cancelCard(app, first))).toBe(
    'ACCOUNTING_MFG_JOB_CARD_LATER_OPERATIONS',
  );
  await cancelCard(app, draft);
  await cancelCard(app, first);
  expect((await opRow(app, p.rows[0]!)).status).toBe('pending');
});

test('a card the finished goods already count cannot be cancelled; a stopped order takes no card', async ({
  app,
  testApp,
}) => {
  const p = await plant(app, await worldOf(app, testApp));
  const first = await saveCard(app, p, 0, {}, [
    { from: at(8), to: at(9), completedQty: 20 },
  ]);
  await approveCard(app, first);
  // 10 finished goods were made on the strength of it.
  await connectionOf(app).transaction((tx) =>
    tx.query
      .updateTable('workOrders')
      .set({ producedQty: 25 })
      .where('id', '=', p.order)
      .execute(),
  );
  expect(await reason(app, () => cancelCard(app, first))).toBe(
    'ACCOUNTING_MFG_JOB_CARD_HAS_ENTRIES',
  );
  await connectionOf(app).transaction((tx) =>
    tx.query
      .updateTable('workOrders')
      .set({ producedQty: 0, status: 'paused' })
      .where('id', '=', p.order)
      .execute(),
  );
  expect(
    await reason(app, () =>
      saveCard(app, p, 1, {}, [{ from: at(9), to: at(10), completedQty: 1 }]),
    ),
  ).toBe('ACCOUNTING_MFG_JOB_CARD_WO_CLOSED');
});
