/**
 * What a person writes once for a work order of several items (storage/ui-workflow/qt-bo-o/giao-tao-lenh.md, part C): the output
 * of one operation for every item still to do there, and the finished goods of several items brought in. The papers behind are
 * the ordinary ones, one job card and one finished goods entry for each item; all of a write or none.
 */
import type { DatabaseConnection } from '@nocobase/db';

import { AccountingError } from '../accounting/errors.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { pendingLossQty } from './finished-goods.js';
import { JOB_CARD } from './job-card-types.js';
import {
  lockOrder,
  numberOf,
  readOrder,
  roundTo,
  rowsOf,
  text,
  type Order,
  type Row,
} from './material-common.js';
import { MANUFACTURE_ENTRY } from './material-types.js';
import { sliceFor } from './work-order-products.js';
import { WORK_ORDER } from './work-order-types.js';

export interface OutputRow {
  readonly productId: string;
  readonly good: number;
  readonly lost: number;
}

const goodsOf = (order: Order, productId: string, index: number): Order => {
  const found = sliceFor(order, productId);
  if (!found)
    throw new AccountingError(
      'ACCOUNTING_MFG_WO_PRODUCT',
      'This finished good is not one of the work order.',
      `rows.${index}.productId`,
    );
  return found;
};

/** Says at which row of the sheet a refusal of one card or paper stands. */
const atRow = async <T>(index: number, work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AccountingError)
      throw new AccountingError(
        error.reason as never,
        error.message,
        `rows.${index}.good`,
        error.metadata,
      );
    throw error;
  }
};

const logValues = (log: Row): Row => ({
  employeeName: text(log.employeeName),
  fromTime: log.fromTime ?? null,
  toTime: log.toTime ?? null,
  completedQty: numberOf(log.completedQty),
});

const timeOf = (value: unknown): number =>
  new Date(value as string | number | Date).getTime();

/** A run with nothing written on it yet: begun on the operation, running or paused. */
const unwritten = (log: Row): boolean =>
  Boolean(log.fromTime) && !numberOf(log.completedQty);

/** The draft cards of the operation at `sequence`, one for each item that has one. */
async function cardsAt(
  tx: DatabaseConnection,
  order: Order,
  sequence: number,
): Promise<Row[]> {
  const rows = order.operations.filter(
    (row) => numberOf(row.sequence) === sequence,
  );
  if (!rows.length) return [];
  return tx.query
    .selectFrom('jobCards')
    .select([
      'id',
      'status',
      'isPaused',
      'workOrderOperationId',
      'totalCompletedQty',
      'processLossQty',
      'forQuantity',
    ])
    .where(
      'workOrderOperationId',
      'in',
      rows.map((row) => String(row.id)),
    )
    .where('status', '=', 'draft')
    .execute<Row>();
}

export interface SharedRun {
  readonly sequence: number;
  readonly state: 'running' | 'paused';
}

/** The operations of the order with a run begun on them and not yet written. */
export async function sharedRuns(
  db: DatabaseConnection,
  orderId: string,
): Promise<SharedRun[]> {
  const rows = await db.query
    .selectFrom('jobCardTimeLogs as l')
    .innerJoin('jobCards as c', 'c.id', 'l.documentId')
    .innerJoin('workOrderOperations as o', 'o.id', 'c.workOrderOperationId')
    .select(['o.sequence', 'l.toTime', 'l.completedQty', 'c.isPaused'])
    .where('o.documentId', '=', orderId)
    .where('c.status', '=', 'draft')
    .where('l.fromTime', 'is not', null)
    .execute<Row>();
  const found = new Map<number, SharedRun['state']>();
  for (const row of rows) {
    const sequence = numberOf(row.sequence);
    if (!row.toTime) found.set(sequence, 'running');
    else if (row.isPaused && !numberOf(row.completedQty) && !found.has(sequence))
      found.set(sequence, 'paused');
  }
  return [...found].map(([sequence, state]) => ({ sequence, state }));
}

/**
 * "Bắt đầu", "Tạm dừng" and "Tiếp tục" on an operation all the items share: one run, held on the card of one item until the
 * output is written and shared out. A second press of the same button changes nothing.
 */
export async function runOperation(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  orderId: string,
  input: {
    readonly sequence: number;
    readonly action: 'start' | 'pause';
    readonly employeeName?: string | null;
  },
): Promise<{ state: SharedRun['state'] | null }> {
  return documents.join(tx, async () => {
    await documents.get(caller, WORK_ORDER, orderId);
    await lockOrder(tx, orderId);
    const order = await readOrder(tx, orderId);
    const cards = await cardsAt(tx, order, input.sequence);
    const logs = new Map<string, Row[]>();
    for (const card of cards)
      logs.set(
        String(card.id),
        await rowsOf(tx, 'jobCardTimeLogs', String(card.id)),
      );
    const running = cards.filter((card) =>
      logs.get(String(card.id))!.some((log) => log.fromTime && !log.toTime),
    );
    const now = new Date().toISOString();
    if (input.action === 'pause') {
      for (const card of running)
        await documents.update(
          caller,
          JOB_CARD,
          String(card.id),
          { isPaused: true },
          {
            timeLogs: logs.get(String(card.id))!.map((log) => ({
              values: {
                ...logValues(log),
                toTime: log.toTime ?? now,
              },
            })),
          },
        );
      return { state: running.length ? 'paused' : null };
    }
    if (running.length) return { state: 'running' };
    const held = cards.find((card) => card.isPaused) ?? cards[0];
    let id = held ? String(held.id) : '';
    if (!id) {
      const operation = order.operations.find(
        (row) =>
          numberOf(row.sequence) === input.sequence &&
          row.status !== 'completed',
      );
      if (!operation)
        throw new AccountingError(
          'ACCOUNTING_MFG_WO_PRODUCT',
          'This operation is finished.',
          'sequence',
        );
      const made = await documents.create(caller, JOB_CARD, {
        sources: [{ type: WORK_ORDER, id: orderId }],
        values: {
          workOrderId: orderId,
          workOrderOperationId: String(operation.id),
        },
      });
      id = String(made.id);
    }
    await documents.update(
      caller,
      JOB_CARD,
      id,
      { isPaused: false },
      {
        timeLogs: [
          ...(logs.get(id) ?? []).map((log) => ({ values: logValues(log) })),
          {
            values: {
              employeeName: input.employeeName ?? null,
              fromTime: now,
              toTime: null,
              completedQty: 0,
            },
          },
        ],
      },
    );
    return { state: 'running' };
  });
}

/**
 * The output of the operation at `sequence`, item by item. A run begun on the operation ("Bắt đầu") is shared out over the items
 * written, one after the other by their standard time for what was made, so no hour is counted twice; with no run begun the
 * runs have no length.
 */
export async function reportOutput(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  orderId: string,
  input: { readonly sequence: number; readonly rows: readonly OutputRow[] },
): Promise<{ written: number }> {
  return documents.join(tx, async () => {
    await documents.get(caller, WORK_ORDER, orderId);
    await lockOrder(tx, orderId);
    const order = await readOrder(tx, orderId);
    const wanted = input.rows
      .map((row, index) => ({ ...row, index }))
      .filter((row) => row.good + row.lost > 0);
    const rows = wanted.map((entry) => {
      const slice = goodsOf(order, entry.productId, entry.index);
      const operation = slice.operations.find(
        (row) => numberOf(row.sequence) === input.sequence,
      );
      if (!operation)
        throw new AccountingError(
          'ACCOUNTING_MFG_WO_PRODUCT',
          'This item does not go through the operation.',
          `rows.${entry.index}.productId`,
        );
      const qty = numberOf(slice.head.qty);
      return {
        ...entry,
        operation,
        // The standard minutes of what was made.
        weight: qty ? (numberOf(operation.timeInMins) / qty) * entry.good : 0,
      };
    });
    if (!rows.length) return { written: 0 };

    // The runs begun on the operation and not yet written, pauses left out: what is shared out, taken off their cards.
    const cards = await cardsAt(tx, order, input.sequence);
    const now = Date.now();
    const spans: [number, number][] = [];
    const open = new Map<string, Row[]>();
    for (const card of cards) {
      const logs = await rowsOf(tx, 'jobCardTimeLogs', String(card.id));
      const begun = logs.filter(unwritten);
      for (const log of begun)
        spans.push([
          timeOf(log.fromTime),
          log.toTime ? timeOf(log.toTime) : now,
        ]);
      const kept = logs.filter((log) => !begun.includes(log));
      open.set(String(card.id), kept);
      if (begun.length)
        await documents.update(
          caller,
          JOB_CARD,
          String(card.id),
          { isPaused: false },
          { timeLogs: kept.map((log) => ({ values: logValues(log) })) },
        );
    }
    spans.sort((a, b) => a[0] - b[0]);
    const total = rows.reduce((all, row) => all + row.weight, 0);
    const length = spans.reduce((all, [from, to]) => all + (to - from), 0);
    let span = 0;
    let at = spans[0]?.[0] ?? now;
    /** The next `wanted` milliseconds of the runs, in pieces where a pause falls inside them. */
    const take = (wanted: number, last: boolean): [number, number][] => {
      const pieces: [number, number][] = [];
      let left = wanted;
      while (span < spans.length) {
        const end = spans[span][1];
        if (!last && at + left < end) {
          if (left > 0) pieces.push([at, at + left]);
          at += left;
          break;
        }
        if (end > at) pieces.push([at, end]);
        left -= end - at;
        span += 1;
        at = spans[span]?.[0] ?? end;
      }
      return pieces.length ? pieces : [[at, at]];
    };

    for (const [place, row] of rows.entries()) {
      const rowId = String(row.operation.id);
      const share = total ? row.weight / total : 1 / rows.length;
      const pieces = take(Math.round(length * share), place === rows.length - 1);
      await atRow(row.index, async () => {
        let card = cards.find((item) => item.workOrderOperationId === rowId);
        if (!card) {
          const made = await documents.create(caller, JOB_CARD, {
            sources: [{ type: WORK_ORDER, id: orderId }],
            values: { workOrderId: orderId, workOrderOperationId: rowId },
          });
          card = (await tx.query
            .selectFrom('jobCards')
            .select([
              'id',
              'totalCompletedQty',
              'processLossQty',
              'forQuantity',
            ])
            .where('id', '=', String(made.id))
            .executeTakeFirst<Row>())!;
        }
        const id = String(card.id);
        const made = roundTo(numberOf(card.totalCompletedQty) + row.good, 9);
        const before = numberOf(card.processLossQty);
        const lost = roundTo(before + row.lost, 9);
        const pending = Math.max(
          roundTo(numberOf(card.forQuantity) - made - lost, 9),
          0,
        );
        await documents.update(
          caller,
          JOB_CARD,
          id,
          {
            isPaused: false,
            pendingQty: pending,
            ...(lost > before ? { processLossQty: lost } : {}),
          },
          {
            timeLogs: [
              ...(open.get(id) ?? []).map((log) => ({
                values: logValues(log),
              })),
              ...pieces.map(([from, to], piece) => ({
                values: {
                  employeeName: null,
                  fromTime: new Date(from).toISOString(),
                  toTime: new Date(to).toISOString(),
                  completedQty: piece === pieces.length - 1 ? row.good : 0,
                },
              })),
            ],
          },
        );
        // Confirmed at once, so the next operation can work on what was made.
        await documents.transition(caller, JOB_CARD, id, 'submit');
      });
    }
    return { written: rows.length };
  });
}

class DryRun extends Error {}

/**
 * Whether `receiveGoods` would go through: written for real and rolled back, so a short material or any other refusal
 * is said before the button is pressed.
 */
export async function checkReceive(
  connection: DatabaseConnection,
  ...args: Parameters<typeof receiveGoods> extends [unknown, ...infer Rest]
    ? Rest
    : never
): Promise<void> {
  try {
    await connection.transaction(async (tx) => {
      await receiveGoods(tx, ...args);
      throw new DryRun();
    });
  } catch (error) {
    if (!(error instanceof DryRun)) throw error;
  }
}

/** The finished goods of several items brought in at once: one confirmed entry for each. */
export async function receiveGoods(
  tx: DatabaseConnection,
  documents: DocumentService,
  caller: DocumentCaller,
  orderId: string,
  rows: readonly { readonly productId: string; readonly qty: number }[],
): Promise<{ id: string; number: string | null }[]> {
  return documents.join(tx, async () => {
    await documents.get(caller, WORK_ORDER, orderId);
    await lockOrder(tx, orderId);
    const made: { id: string; number: string | null }[] = [];
    for (const [index, row] of rows.entries()) {
      if (!(row.qty > 0)) continue;
      const slice = goodsOf(
        await readOrder(tx, orderId),
        row.productId,
        index,
      );
      // `qty` is what reaches the warehouse; the loss of the operations not yet booked goes on the same entry.
      const loss = pendingLossQty(slice);
      await atRow(index, async () => {
        const paper = await documents.create(caller, MANUFACTURE_ENTRY, {
          sources: [{ type: WORK_ORDER, id: orderId }],
          values: {
            workOrderId: orderId,
            workOrderProductId: row.productId,
            fgCompletedQty: roundTo(row.qty + loss, 9),
            processLossQty: loss,
          },
        });
        await documents.transition(
          caller,
          MANUFACTURE_ENTRY,
          String(paper.id),
          'submit',
        );
        made.push({ id: String(paper.id), number: text(paper.number) });
      });
    }
    return made;
  });
}
