import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../../../accounting/company-today.js';
import { AccountingError } from '../../../accounting/errors.js';
import type {
  DocumentCaller,
  DocumentService,
} from '../../../documents/service.js';
import { DocumentError } from '../../../documents/values.js';
import { JOB_CARD } from '../../../manufacturing/job-card-types.js';
import {
  operationRowOf,
  previousRows,
  timeMs,
  upstreamLoss,
} from '../../../manufacturing/job-card.js';
import {
  lockOrder,
  numberOf,
  ORDER_OPEN,
  readOrder,
  roundTo,
  rowsOf,
  text,
  type Row,
} from '../../../manufacturing/material-common.js';
import { sliceOfRow } from '../../../manufacturing/work-order-products.js';
import { WORK_ORDER } from '../../../manufacturing/work-order-types.js';
import { asServer } from '../goods/hidden.js';
import { enoughFor, nothingIssued } from './material.js';

/** What was made at one operation of a work order. */
export interface OutputRow {
  /** The row of the order's operations. */
  readonly operationRowId: string;
  readonly qty: number;
  /** A person or a team, as written; the application has no list of staff. */
  readonly employeeName: string | null;
  readonly fromTime: string;
  readonly toTime: string;
}

const over = (a: number, b: number): boolean => roundTo(a - b, 6) > 0;

/** Says at which row of the sheet a refusal of the core stands. */
async function atRow<T>(index: number, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof AccountingError)
      throw new AccountingError(
        error.reason as never,
        error.message,
        `rows.${index}.qty`,
        error.metadata,
      );
    throw error;
  }
}

/**
 * "Ghi sản lượng" of a work order (docs/superpowers/specs/2026-12-28-dtvina-design.md, 3.3): a person says what was made at each
 * operation, and the server writes and approves the job cards nobody sees here, all of them or none. The right asked for is the
 * one on the order (`routes.ts`). The draft card the order's approval made is used first; once it is gone each output has a card
 * of its own.
 */
export async function writeOutput(
  tx: DatabaseConnection,
  documents: () => DocumentService,
  caller: Pick<DocumentCaller, 'userId'>,
  orderId: string,
  rows: readonly OutputRow[],
): Promise<{ readonly written: number }> {
  // Two people writing at once: the second waits here and counts what the first made.
  await lockOrder(tx, orderId);
  const order = await readOrder(tx, orderId);
  if (!ORDER_OPEN.includes(text(order.head.status) ?? ''))
    throw new AccountingError(
      'ACCOUNTING_DTV_OUTPUT_CLOSED',
      'Output is written on a work order that is in work only.',
    );
  const place = new Map(
    order.operations.map((row, index) => [String(row.id), index]),
  );
  // An operation after another counts what the other has made in this same sheet.
  const wanted = rows
    .map((row, index) => ({ ...row, index }))
    .sort(
      (a, b) =>
        (place.get(a.operationRowId) ?? 0) - (place.get(b.operationRowId) ?? 0),
    );
  return asServer(tx, documents, JOB_CARD, caller.userId, async (server) => {
    for (const row of wanted)
      await atRow(row.index, () =>
        writeOne(tx, documents(), server, orderId, row),
      );
    return { written: wanted.length };
  });
}

async function writeOne(
  tx: DatabaseConnection,
  documents: DocumentService,
  server: DocumentCaller,
  orderId: string,
  output: OutputRow,
): Promise<void> {
  const rowId = output.operationRowId;
  const order = sliceOfRow(await readOrder(tx, orderId), rowId);
  const operation = operationRowOf(order, rowId);
  const card = await tx.query
    .selectFrom('jobCards')
    .select(['id', 'forQuantity'])
    .where('workOrderOperationId', '=', rowId)
    .where('status', '=', 'draft')
    .orderBy('createdAt')
    .executeTakeFirst<Row>();
  // A run with a quantity already written on the card goes with it; one only begun gives way to the times written now.
  const kept = card
    ? (await rowsOf(tx, 'jobCardTimeLogs', String(card.id))).filter(
        (log) => numberOf(log.completedQty) > 0,
      )
    : [];
  const held = kept.reduce((all, log) => all + numberOf(log.completedQty), 0);
  const made = roundTo(held + output.qty, 9);
  const done =
    numberOf(operation.completedQty) + numberOf(operation.processLossQty);

  const left = roundTo(
    numberOf(order.head.qty) - upstreamLoss(order.operations, operation) - done,
    9,
  );
  if (over(made, left))
    throw new AccountingError(
      'ACCOUNTING_DTV_OUTPUT_LEFT',
      'More is written than the operation still has to make.',
      undefined,
      {
        operation: await nameOf(tx, operation),
        left: Math.max(roundTo(left - held, 6), 0),
      },
    );
  // The first operation, most often the programming of the machine, needs no material yet.
  if (order.operations[0]?.id !== operation.id) {
    const enough = await enoughFor(tx, order);
    if (over(done + made, enough)) {
      const none = nothingIssued(order);
      throw new AccountingError(
        none
          ? 'ACCOUNTING_DTV_OUTPUT_NO_MATERIAL'
          : 'ACCOUNTING_DTV_OUTPUT_MATERIAL',
        'More is written than the material issued to the work order is enough for.',
        undefined,
        { enough, total: numberOf(order.head.qty) },
      );
    }
  }
  const sequence =
    operation.sequence === null ? null : numberOf(operation.sequence);
  for (const before of previousRows(order, sequence)) {
    const handed = roundTo(numberOf(before.completedQty) - done, 9);
    if (over(made, handed))
      throw new AccountingError(
        'ACCOUNTING_DTV_OUTPUT_BEFORE',
        'More is written than the operation before has made.',
        undefined,
        {
          operation: await nameOf(tx, operation),
          before: await nameOf(tx, before),
          left: Math.max(roundTo(handed - held, 6), 0),
        },
      );
  }

  await assertFree(tx, output, text(card?.id));

  const forQuantity = Math.max(numberOf(card?.forQuantity), made);
  const values = {
    postingDate: companyToday(new Date(output.toTime)),
    forQuantity,
    // What this card leaves for the next output.
    pendingQty: roundTo(forQuantity - made, 9),
    ...(card ? { isPaused: false } : {}),
  };
  const lines = {
    timeLogs: [
      ...kept.map((log) => ({
        values: {
          employeeName: text(log.employeeName),
          fromTime: momentOf(log.fromTime),
          toTime: momentOf(log.toTime),
          completedQty: numberOf(log.completedQty),
        },
      })),
      {
        values: {
          employeeName: output.employeeName,
          fromTime: output.fromTime,
          toTime: output.toTime,
          completedQty: output.qty,
        },
      },
    ],
  };
  let id = text(card?.id);
  if (id) await documents.update(server, JOB_CARD, id, values, lines);
  else
    id = String(
      (
        await documents.create(server, JOB_CARD, {
          sources: [{ type: WORK_ORDER, id: orderId }],
          values: {
            ...values,
            workOrderId: orderId,
            workOrderOperationId: rowId,
          },
          lines,
        })
      ).id,
    );
  await documents.transition(server, JOB_CARD, id, 'submit');
  const now = await tx.query
    .selectFrom('jobCards')
    .select(['status'])
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  // An approval flow left on job cards would hold the output where nobody can see it.
  if (text(now?.status) !== 'approved')
    throw new DocumentError(
      'RULE_REJECTED',
      'The output cannot take effect: an approval flow is set on job cards, which the server writes by itself. An administrator must remove that flow.',
    );
}

/** The runs written under these names on cards that stand, of any order. */
async function runsOf(
  tx: DatabaseConnection,
  names: readonly string[],
): Promise<Row[]> {
  if (!names.length) return [];
  return tx.query
    .selectFrom('jobCardTimeLogs as l')
    .innerJoin('jobCards as c', 'c.id', 'l.documentId')
    .innerJoin('workOrders as o', 'o.id', 'c.workOrderId')
    .select(['l.employeeName', 'l.fromTime', 'l.toTime', 'c.id', 'o.number'])
    .where('l.employeeName', 'in', [...names])
    .where('c.status', '!=', 'cancelled')
    .execute<Row>();
}

/** When each of these people or teams was last written as working, for the times the sheet proposes. */
export async function lastEnds(
  connection: DatabaseConnection,
  names: readonly string[],
): Promise<Record<string, string>> {
  const last = new Map<string, number>();
  for (const run of await runsOf(connection, names)) {
    const to = timeMs(run.toTime);
    const name = String(run.employeeName);
    if (to !== null) last.set(name, Math.max(last.get(name) ?? 0, to));
  }
  return Object.fromEntries(
    [...last].map(([name, at]) => [name, new Date(at).toISOString()]),
  );
}

/** `07:30 30/12/2026` on the company's clock. */
const clockOf = (at: number): string => {
  const [day, time] = new Date(at + 7 * 3_600_000).toISOString().split('T');
  return `${time.slice(0, 5)} ${day.split('-').reverse().join('/')}`;
};

/**
 * The core refuses one name at two places at once, whatever the order (`assertNoOverlap`), without saying where. Asked first here,
 * by the same rule, so that the refusal names the order and the hours.
 */
async function assertFree(
  tx: DatabaseConnection,
  output: OutputRow,
  cardId: string | null,
): Promise<void> {
  const who = output.employeeName;
  if (!who) return;
  const from = Date.parse(output.fromTime);
  const to = Date.parse(output.toTime);
  for (const run of await runsOf(tx, [who])) {
    const start = timeMs(run.fromTime);
    const end = timeMs(run.toTime);
    if (start === null || end === null || run.id === cardId) continue;
    if (start < to && end > from)
      throw new AccountingError(
        'ACCOUNTING_DTV_OUTPUT_OVERLAP',
        `${who} is already written at work then.`,
        undefined,
        {
          who,
          order: text(run.number) ?? '',
          from: clockOf(start),
          to: clockOf(end),
        },
      );
  }
}

const momentOf = (value: unknown): string | null => {
  const at = timeMs(value);
  return at === null ? null : new Date(at).toISOString();
};

async function nameOf(tx: DatabaseConnection, operation: Row): Promise<string> {
  const row = await tx.query
    .selectFrom('operations')
    .select(['name'])
    .where('id', '=', text(operation.operationId) ?? '')
    .executeTakeFirst<Row>();
  return text(row?.name) ?? '';
}
