import type { DatabaseConnection } from '@nocobase/db';

import { companyToday } from '../accounting/company-today.js';
import type { DocumentCaller, DocumentService } from '../documents/service.js';
import { jobCardError } from './job-card-errors.js';
import {
  descendantsOf,
  directPredecessors,
  graphLoss,
  isGraph,
} from './operation-graph.js';
import {
  numberOf,
  readOrder,
  roundTo,
  text,
  type Order,
  type Row,
} from './material-common.js';
import { sliceOfRow } from './work-order-products.js';
import { WORK_ORDER } from './work-order-types.js';
import { readManufacturingSettings } from './settings.js';

/**
 * The job card (Phiếu công đoạn; ERPNext Job Card, `job_card.py`, docs/design/san-xuat-fields/dot-4-phieu-cong-doan.md): what one operation
 * of a work order did: the hours worked (time logs) and the quantity made, up to the quantity the card is for. The server makes one draft
 * card for each operation row when the order is approved (`createJobCards`, ERPNext `create_job_card_from_wo`); the person fills the time
 * logs, and approving the card writes the operation row of the order: what was made and lost, the hours and the cost of the operation.
 *
 * Differences from ERPNext, all of them for what this build does not have: no semi-finished goods (`track_semi_finished_goods`), no
 * corrective cards, no sub-operations, no batch size of an operation (one card of the whole quantity; a person adds more through
 * `createJobCards` with a quantity), no workstation capacity or scheduling (a time log is the person's own, only a person working twice at
 * once is refused), no material rows on the card (the order moves the material). The person who worked is a name: the application has no
 * staff catalog.
 */

export const JOB_CARD = 'jobCard';
export const JOB_CARD_COLLECTION = 'jobCards';
export const TIME_LOGS_COLLECTION = 'jobCardTimeLogs';

/** The statuses of an order a card cannot be made or changed under (`CLOSED_WORK_ORDER_STATUSES`: Closed and Stopped). */
const ORDER_CLOSED: readonly string[] = ['closed', 'paused'];

/** Quantities compare to six decimals: the figures are stored to nine, a sum of them can differ in the last digits. */
const gt = (a: number, b: number): boolean => roundTo(a - b, 6) > 0;
const lt = (a: number, b: number): boolean => roundTo(b - a, 6) > 0;

/** A date and time as the database hands it back (a Date, a number of milliseconds or a text). */
export function timeMs(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  const parsed = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * The minutes a card kept its workstation busy (`get_workstation_minutes`, job_card.py:2669): the time logs with a start and an end are
 * merged where they overlap (two people working at once keep the workstation busy once); a log with minutes and no times adds them.
 */
export function workstationMinutes(logs: readonly Row[]): number {
  const intervals: [number, number][] = [];
  let minutes = 0;
  for (const log of logs) {
    const start = timeMs(log.fromTime);
    const end = timeMs(log.toTime);
    const own = numberOf(log.timeInMins);
    if (start !== null && (end !== null || own)) {
      intervals.push([start, end ?? start + own * 60000]);
    } else minutes += own;
  }
  intervals.sort((a, b) => a[0] - b[0]);
  let current: [number, number] | null = null;
  for (const [start, end] of intervals) {
    if (current && start <= current[1]) {
      current[1] = Math.max(current[1], end);
      continue;
    }
    if (current) minutes += (current[1] - current[0]) / 60000;
    current = [start, end];
  }
  if (current) minutes += (current[1] - current[0]) / 60000;
  return roundTo(minutes, 6);
}

export interface Totals {
  readonly completed: number;
  readonly loss: number;
  readonly minutes: number;
  readonly start: Date | null;
  readonly end: Date | null;
}

/**
 * What the time logs add up to, and the loss (`set_process_loss`, job_card.py:1364): once something is made or lost, what is neither
 * made nor left for another card (`pendingQty`) is lost: `for - completed - pending`.
 */
export function totalsOf(head: Row, logs: readonly Row[]): Totals {
  const completed = roundTo(
    logs.reduce((all, log) => all + numberOf(log.completedQty), 0),
    9,
  );
  const forQuantity = numberOf(head.forQuantity);
  const pending = numberOf(head.pendingQty);
  const shouldSet = completed > 0 || numberOf(head.processLossQty) > 0;
  const loss =
    shouldSet && forQuantity > completed
      ? Math.max(roundTo(forQuantity - completed - pending, 9), 0)
      : 0;
  const starts = logs
    .map((log) => timeMs(log.fromTime))
    .filter((v) => v !== null);
  const ends = logs.map((log) => timeMs(log.toTime)).filter((v) => v !== null);
  return {
    completed,
    loss,
    minutes: workstationMinutes(logs),
    start: starts.length ? new Date(Math.min(...starts)) : null,
    end: ends.length ? new Date(Math.max(...ends)) : null,
  };
}

/** The row of the order's operations a card is for. */
export function operationRowOf(order: Order, rowId: string | null): Row {
  const row = order.operations.find((item) => text(item.id) === rowId);
  if (!row)
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_OPERATION',
      'The operation row of the work order this card is for does not exist.',
      'workOrderOperationId',
    );
  return row;
}

/** What the approved cards of one operation row hold (`get_current_operation_data`, job_card.py:1544), leaving one card out. */
export interface Sums {
  readonly completed: number;
  readonly loss: number;
  readonly pending: number;
  readonly minutes: number;
  readonly cost: number;
  readonly start: Date | null;
  readonly end: Date | null;
}

export async function approvedSums(
  tx: DatabaseConnection,
  rowId: string,
  leaving: string | null = null,
): Promise<Sums> {
  const cards = (
    await tx.query
      .selectFrom(JOB_CARD_COLLECTION)
      .select([
        'id',
        'totalCompletedQty',
        'processLossQty',
        'pendingQty',
        'totalTimeInMins',
        'hourRate',
      ])
      .where('workOrderOperationId', '=', rowId)
      .where('status', '=', 'approved')
      .execute<Row>()
  ).filter((card) => text(card.id) !== leaving);
  let start: number | null = null;
  let end: number | null = null;
  if (cards.length) {
    const logs = await tx.query
      .selectFrom(TIME_LOGS_COLLECTION)
      .select(['documentId', 'fromTime', 'toTime'])
      .where(
        'documentId',
        'in',
        cards.map((card) => String(card.id)),
      )
      .execute<Row>();
    for (const log of logs) {
      const from = timeMs(log.fromTime);
      const to = timeMs(log.toTime);
      if (from !== null) start = start === null ? from : Math.min(start, from);
      if (to !== null) end = end === null ? to : Math.max(end, to);
    }
  }
  const sum = (field: string) =>
    roundTo(
      cards.reduce((all, card) => all + numberOf(card[field]), 0),
      9,
    );
  return {
    completed: sum('totalCompletedQty'),
    loss: sum('processLossQty'),
    pending: sum('pendingQty'),
    minutes: sum('totalTimeInMins'),
    cost: roundTo(
      cards.reduce(
        (all, card) =>
          all + (numberOf(card.totalTimeInMins) * numberOf(card.hourRate)) / 60,
        0,
      ),
      9,
    ),
    start: start === null ? null : new Date(start),
    end: end === null ? null : new Date(end),
  };
}

/**
 * The operation rows of the order before this one (`get_previous_operations`, job_card.py:2037): the ones joined right
 * before it, or, of an order without joins, every row of a smaller sequence.
 */
export const previousRows = (
  order: Pick<Order, 'operations'>,
  sequence: number | null,
): Row[] => {
  if (sequence === null) return [];
  const steps = stepsOf(order.operations);
  if (isGraph(steps)) {
    const own = steps.findIndex((step) => step.sequence === sequence);
    return own < 0
      ? []
      : directPredecessors(steps)[own].map((index) => order.operations[index]);
  }
  return order.operations.filter((row) => {
    const own = row.sequence === null ? null : numberOf(row.sequence);
    return own !== null && own < sequence;
  });
};

/** The rows that wait for this one, however far down. */
const laterRows = (order: Order, sequence: number): Row[] => {
  const steps = stepsOf(order.operations);
  if (isGraph(steps)) {
    const own = steps.findIndex((step) => step.sequence === sequence);
    if (own < 0) return [];
    const later = descendantsOf(directPredecessors(steps), own);
    return order.operations.filter((_, index) => later.has(index));
  }
  return order.operations.filter(
    (row) => row.sequence !== null && numberOf(row.sequence) > sequence,
  );
};

export const stepsOf = (rows: readonly Row[]) =>
  rows.map((row) => ({
    sequence: numberOf(row.sequence),
    previous: text(row.previousSteps),
  }));

/**
 * The order of the operations at a save that has time logs or a loss, and at the approval (`validate_sequence_id`, job_card.py:1985 and
 * `validate_previous_operation`, :2121): an operation after another waits until the other has quantity, and cannot make more than it
 * did. `own` is what this card holds; the cards approved before it come from the database.
 */
export async function assertSequence(
  tx: DatabaseConnection,
  card: {
    readonly id: string | null;
    readonly sequence: number | null;
    readonly rowId: string;
    readonly completed: number;
  },
  order: Order,
): Promise<void> {
  const previous = previousRows(order, card.sequence);
  if (!previous.length) return;
  const others = await approvedSums(tx, card.rowId, card.id);
  const current = roundTo(others.completed + card.completed, 9);
  for (const row of previous) {
    const done = numberOf(row.completedQty);
    const finished = text(row.status) === 'completed';
    if (!done || (!finished && lt(done, current)))
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_PREVIOUS_NOT_DONE',
        'An operation after another waits for it: complete the operation before it first.',
        'workOrderOperationId',
        { operationId: text(row.operationId) },
      );
    if (lt(done, current))
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_MORE_THAN_PREVIOUS',
        `The completed quantity ${current} of this operation cannot be more than the ${done} of the operation before it.`,
        'workOrderOperationId',
        { operationId: text(row.operationId), completed: done },
      );
  }
}

/** An employee working twice at the same time, in this card or another (`validate_employee_time_overlap`, job_card.py:592). */
async function assertNoOverlap(
  tx: DatabaseConnection,
  id: string | null,
  logs: readonly Row[],
): Promise<void> {
  for (const [index, log] of logs.entries()) {
    const name = text(log.employeeName);
    const from = timeMs(log.fromTime);
    const to = timeMs(log.toTime);
    if (!name || from === null || to === null) continue;
    const clash = (other: Row): boolean => {
      const otherFrom = timeMs(other.fromTime);
      const otherTo = timeMs(other.toTime);
      return (
        otherFrom !== null &&
        otherTo !== null &&
        otherFrom < to &&
        otherTo > from
      );
    };
    if (
      logs.some(
        (other, at) =>
          at !== index && text(other.employeeName) === name && clash(other),
      )
    )
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_OVERLAP',
        `Row ${index + 1}: ${name} is already working at this time on this card.`,
        `lines.timeLogs.${index}.fromTime`,
      );
    const stored = await tx.query
      .selectFrom(TIME_LOGS_COLLECTION)
      .select(['documentId', 'fromTime', 'toTime'])
      .where('employeeName', '=', name)
      .execute<Row>();
    const away = stored.filter(
      (other) => text(other.documentId) !== id && clash(other),
    );
    if (!away.length) continue;
    const cards = await tx.query
      .selectFrom(JOB_CARD_COLLECTION)
      .select(['id', 'status'])
      .where(
        'id',
        'in',
        away.map((other) => String(other.documentId)),
      )
      .execute<Row>();
    if (cards.some((card) => text(card.status) !== 'cancelled'))
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_OVERLAP',
        `Row ${index + 1}: ${name} is already working at this time on another job card.`,
        `lines.timeLogs.${index}.fromTime`,
      );
  }
}

/** The quantity the cards of an operation may be for together: the order's, and its allowance (`get_allowed_wo_qty`, job_card.py:392). */
async function assertWithinOrder(
  tx: DatabaseConnection,
  id: string | null,
  rowId: string,
  order: Order,
  forQuantity: number,
  pendingQty: number,
): Promise<void> {
  const others = await tx.query
    .selectFrom(JOB_CARD_COLLECTION)
    .select(['id', 'forQuantity', 'pendingQty'])
    .where('workOrderOperationId', '=', rowId)
    .where('status', '!=', 'cancelled')
    .execute<Row>();
  const total = others
    .filter((card) => text(card.id) !== id)
    .reduce(
      (all, card) =>
        all + numberOf(card.forQuantity) - numberOf(card.pendingQty),
      forQuantity - pendingQty,
    );
  const settings = await readManufacturingSettings(tx);
  const qty = numberOf(order.head.qty);
  const allowed =
    qty + (qty * settings.overproductionPercentageForWorkOrder) / 100;
  if (gt(total, allowed))
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_QTY',
      'The quantity of the cards of this operation is more than the work order asks for. Lower it, or set the allowance for over-production in Thiết lập sản xuất.',
      'forQuantity',
      { total, allowed },
    );
}

/** What the card's own fields come to, so a person types as little as possible. */
const hourRateOf = async (
  tx: DatabaseConnection,
  workstationId: string | null,
  row: Row,
): Promise<number> => {
  if (!workstationId) return 0;
  if (text(row.workstationId) === workstationId && numberOf(row.hourRate))
    return numberOf(row.hourRate);
  const station = await tx.query
    .selectFrom('workstations')
    .select(['hourRate'])
    .where('id', '=', workstationId)
    .executeTakeFirst<Row>();
  return numberOf(station?.hourRate);
};

/**
 * What a save fills in and checks (`validate`, job_card.py:194 and `before_save`, :1179): the operation, workstation, sequence, the item
 * and the quantity from the order's operation row; the minutes of each time log and the totals; the loss; the rate. `head` is the card as
 * it will be, `logs` its time logs (mutated: the minutes of each), `values` receives what the save writes on the card.
 */
export async function fillJobCard(
  tx: DatabaseConnection,
  id: string | null,
  head: Row,
  logs: Row[],
  values: Row,
): Promise<void> {
  const rowId = text(head.workOrderOperationId);
  // The order of the card's own finished good: its quantity, its operations, what comes before.
  const order = sliceOfRow(
    await readOrder(tx, text(head.workOrderId)),
    rowId,
  );
  if (ORDER_CLOSED.includes(text(order.head.status) ?? ''))
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_WO_CLOSED',
      'You cannot make any change to a job card while its work order is closed or stopped.',
      'workOrderId',
    );
  const row = operationRowOf(order, rowId);
  const same = (field: string, fallback: unknown) => {
    values[field] ??= text(head[field]) ?? fallback;
    head[field] = values[field];
  };
  same('operationId', text(row.operationId));
  same('workOrderProductId', text(row.workOrderProductId));
  same('workstationId', text(row.workstationId));
  same('sequence', row.sequence === null ? null : numberOf(row.sequence));
  same('itemId', text(order.head.itemId));
  same('itemName', text(order.head.itemName));
  same('uomId', text(order.head.uomId));
  const qty = numberOf(order.head.qty);
  // A new card with no quantity is for what the operation still lacks cards for.
  if (!id && !numberOf(head.forQuantity)) {
    const cards = await tx.query
      .selectFrom(JOB_CARD_COLLECTION)
      .select(['forQuantity', 'pendingQty'])
      .where('workOrderOperationId', '=', String(rowId))
      .where('status', '!=', 'cancelled')
      .execute<Row>();
    const used = cards.reduce(
      (all, card) =>
        all + numberOf(card.forQuantity) - numberOf(card.pendingQty),
      0,
    );
    values.forQuantity = Math.max(roundTo(qty - used, 9), 0);
    head.forQuantity = values.forQuantity;
  }
  const forQuantity = numberOf(head.forQuantity);
  values.timeRequired = qty
    ? roundTo((numberOf(row.timeInMins) / qty) * forQuantity, 9)
    : 0;
  values.hourRate = await hourRateOf(tx, text(head.workstationId), row);
  values.postingDate ??= text(head.postingDate) ?? companyToday();

  for (const [index, log] of logs.entries()) {
    const from = timeMs(log.fromTime);
    const to = timeMs(log.toTime);
    if (from !== null && to !== null && from > to)
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_TIME',
        `Row ${index + 1}: the start must be before the end.`,
        `lines.timeLogs.${index}.toTime`,
      );
    // ERPNext leaves `time_in_mins` empty until the run has an end (job_card.py `set_time_in_mins`); the column here is NOT NULL with a
    // default of 0, and a run that is still open arrives from the screen with no figure (null), so it is stored as 0 until it ends.
    if (from !== null && to !== null)
      log.timeInMins = roundTo((to - from) / 60000, 6);
    else log.timeInMins = numberOf(log.timeInMins);
    log.completedQty = numberOf(log.completedQty);
    if (numberOf(log.completedQty) < 0)
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_TIME',
        `Row ${index + 1}: the quantity cannot be below zero.`,
        `lines.timeLogs.${index}.completedQty`,
      );
  }
  await assertNoOverlap(tx, id, logs);

  const totals = totalsOf(head, logs);
  const pending = numberOf(head.pendingQty);
  if (pending > 0 && gt(pending, forQuantity - totals.completed))
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_PENDING',
      `The pending quantity ${pending} is more than the ${roundTo(forQuantity - totals.completed, 9)} left after what was made.`,
      'pendingQty',
    );
  values.totalCompletedQty = totals.completed;
  values.processLossQty = totals.loss;
  values.totalTimeInMins = totals.minutes;
  values.actualStartDate = totals.start;
  values.actualEndDate = totals.end;
  values.workStatus = flagOf(head.isPaused)
    ? 'onHold'
    : logs.length
      ? 'inProgress'
      : 'open';
  head.totalCompletedQty = totals.completed;
  await assertWithinOrder(tx, id, String(rowId), order, forQuantity, pending);
  if (logs.length || totals.loss > 0)
    await assertSequence(
      tx,
      {
        id,
        sequence: head.sequence === null ? null : numberOf(head.sequence),
        rowId: String(rowId),
        completed: totals.completed,
      },
      order,
    );
}

const flagOf = (value: unknown): boolean =>
  value === true || value === 1 || value === 't';

export async function readCard(
  tx: DatabaseConnection,
  id: string,
): Promise<{ head: Row; logs: Row[] }> {
  const head = await tx.query
    .selectFrom(JOB_CARD_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head)
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_WO_MISSING',
      'The job card does not exist.',
    );
  const logs = await tx.query
    .selectFrom(TIME_LOGS_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .execute<Row>();
  return { head, logs };
}

/**
 * What must hold before a card is approved (`on_submit`, job_card.py:1183 and its checks): the order is not stopped, the card is not on
 * hold, there are time logs, the made, the lost and the pending quantities add up to the quantity of the card, the operation is not ahead
 * of the one before it. When the operation before it ran short and its loss covers the gap, the gap is taken off this card's loss and
 * quantity (`validate_input_from_previous_operations`, :2147). Writes that change on the card.
 */
export async function assertApprovable(
  tx: DatabaseConnection,
  id: string,
): Promise<void> {
  const { head, logs } = await readCard(tx, id);
  const order = sliceOfRow(
    await readOrder(tx, text(head.workOrderId)),
    text(head.workOrderOperationId),
  );
  if (ORDER_CLOSED.includes(text(order.head.status) ?? ''))
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_WO_CLOSED',
      'Transaction not allowed against a closed or stopped work order.',
      'workOrderId',
    );
  if (flagOf(head.isPaused))
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_PAUSED',
      'The card is on hold: resume it and finish the work before it is approved.',
      'isPaused',
    );
  if (!logs.length)
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_NO_TIME_LOGS',
      'Time logs are required for the job card.',
      'timeLogs',
    );
  const totals = totalsOf(head, logs);
  const forQuantity = numberOf(head.forQuantity);
  const accounted = roundTo(
    totals.completed + totals.loss + numberOf(head.pendingQty),
    9,
  );
  if (forQuantity && roundTo(accounted - forQuantity, 6) !== 0)
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_NOT_ADDING_UP',
      `The completed quantity (${totals.completed}), the process loss (${totals.loss}) and the pending quantity (${numberOf(head.pendingQty)}) must add up to the quantity to manufacture (${forQuantity}).`,
      'forQuantity',
    );
  const rowId = String(text(head.workOrderOperationId));
  const sequence = head.sequence === null ? null : numberOf(head.sequence);
  await assertSequence(
    tx,
    { id, sequence, rowId, completed: totals.completed },
    order,
  );
  const previous = previousRows(order, sequence);
  if (!previous.length) return;
  const others = await approvedSums(tx, rowId, id);
  const first = previous.reduce((low, row) =>
    numberOf(row.completedQty) < numberOf(low.completedQty) ? row : low,
  );
  const input = roundTo(
    others.completed + others.loss + totals.completed + totals.loss,
    9,
  );
  const excess = roundTo(input - numberOf(first.completedQty), 9);
  if (excess <= 0) return;
  if (text(first.status) === 'completed' && !gt(excess, totals.loss)) {
    await tx.query
      .updateTable(JOB_CARD_COLLECTION)
      .set({
        processLossQty: roundTo(totals.loss - excess, 9),
        forQuantity: roundTo(forQuantity - excess, 9),
      })
      .where('id', '=', id)
      .execute();
    return;
  }
  throw jobCardError(
    'ACCOUNTING_MFG_JOB_CARD_MORE_THAN_PREVIOUS',
    `The made and the lost quantity of this operation add up to ${input}, but the operation before it made only ${numberOf(first.completedQty)}. Lower the quantity of the card to ${roundTo(forQuantity - excess, 9)}.`,
    'forQuantity',
  );
}

/** After this card is approved or cancelled no later operation may have made or lost more than this one (`validate_later_operations`, :2000). */
export async function assertLaterOperations(
  tx: DatabaseConnection,
  head: Row,
  order: Order,
): Promise<void> {
  const sequence = head.sequence === null ? null : numberOf(head.sequence);
  if (sequence === null) return;
  const sums = await approvedSums(tx, String(text(head.workOrderOperationId)));
  for (const row of laterRows(order, sequence)) {
    const used = numberOf(row.completedQty) + numberOf(row.processLossQty);
    if (gt(used, sums.completed))
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_LATER_OPERATIONS',
        `A later operation already made or lost ${used}, more than the ${sums.completed} this operation would have. Cancel the cards of the later operation first.`,
        'workOrderOperationId',
        { operationId: text(row.operationId) },
      );
  }
}

/**
 * The loss before an operation (`get_upstream_process_loss`, mapper.py:514): operations of one sequence run side by side, so each earlier
 * sequence adds its largest loss, each capped at what the sequence before it left over.
 */
export function upstreamLoss(rows: readonly Row[], row: Row): number {
  const steps = stepsOf(rows);
  if (isGraph(steps)) {
    const own = steps.findIndex(
      (step) => step.sequence === numberOf(row.sequence),
    );
    return own < 0 ? 0 : roundTo(graphLossOf(rows, steps).before[own], 9);
  }
  const sequence = row.sequence === null ? 0 : numberOf(row.sequence);
  const groups = new Map<number, Row[]>();
  for (const item of rows) {
    const own = item.sequence === null ? 0 : numberOf(item.sequence);
    groups.set(own, [...(groups.get(own) ?? []), item]);
  }
  let loss = 0;
  let available: number | null = null;
  for (const [own, group] of [...groups].sort((a, b) => a[0] - b[0])) {
    if (own >= sequence) break;
    const left = available;
    loss += Math.max(
      ...group.map((item) =>
        left === null
          ? numberOf(item.processLossQty)
          : Math.min(
              numberOf(item.processLossQty),
              Math.max(left - numberOf(item.completedQty), 0),
            ),
      ),
    );
    available = Math.min(...group.map((item) => numberOf(item.completedQty)));
  }
  return roundTo(loss, 9);
}

const graphLossOf = (rows: readonly Row[], steps: ReturnType<typeof stepsOf>) =>
  graphLoss(
    directPredecessors(steps),
    rows.map((row) => ({
      completed: numberOf(row.completedQty),
      loss: numberOf(row.processLossQty),
    })),
  );

/** The state of an operation row (`_operation_status`, operations.py:480) against its target: the quantity less the loss before it. */
const stateOf = (made: number, target: number): string =>
  !made && target ? 'pending' : lt(made, target) ? 'inProgress' : 'completed';

/**
 * Writes the operation row of the order and the order's cost from the approved cards (`update_work_order`, job_card.py:1381, and
 * `update_operation_status`, `calculate_operating_cost`, operations.py:463, :70): the quantity made, lost and pending, the hours, the
 * first start and the last end, the state of the row; the actual cost of each operation is the hours of its cards at their rate, and
 * the order's total operating cost is the extra cost plus the actual cost (or the planned when nothing was done yet). Cancelling a card
 * the finished goods already count is refused (`validate_produced_quantity`, :1463).
 */
export async function updateWorkOrder(
  tx: DatabaseConnection,
  head: Row,
  cancelling: boolean,
): Promise<void> {
  const orderId = text(head.workOrderId);
  const rowId = String(text(head.workOrderOperationId));
  const whole = await readOrder(tx, orderId);
  const order = sliceOfRow(whole, rowId);
  const sums = await approvedSums(tx, rowId);
  const qty = numberOf(order.head.qty);
  if (cancelling) {
    const operationTotal = sums.completed + sums.loss;
    if (gt(numberOf(order.head.producedQty), operationTotal))
      throw jobCardError(
        'ACCOUNTING_MFG_JOB_CARD_HAS_ENTRIES',
        'This card is used to value the finished goods already made. Cancel the finished goods entries of the work order first.',
        'workOrderId',
      );
  }
  const settings = await readManufacturingSettings(tx);
  const allowed =
    qty + (qty * settings.overproductionPercentageForWorkOrder) / 100;
  if (gt(sums.completed + sums.loss, allowed))
    throw jobCardError(
      'ACCOUNTING_MFG_JOB_CARD_OVERPRODUCTION',
      "The completed quantity cannot be more than the work order's quantity to manufacture.",
      'totalCompletedQty',
    );
  await tx.query
    .updateTable('workOrderOperations')
    .set({
      completedQty: sums.completed,
      processLossQty: sums.loss,
      pendingQty: sums.pending,
      actualOperationTime: sums.minutes,
      actualStartTime: sums.start,
      actualEndTime: sums.end,
    })
    .where('id', '=', rowId)
    .execute();
  // The state of every row (`update_operation_status`): a loss in one moves the target of the rows after it.
  const fresh = sliceOfRow(await readOrder(tx, orderId), rowId);
  for (const row of fresh.operations)
    await tx.query
      .updateTable('workOrderOperations')
      .set({
        status: stateOf(
          roundTo(numberOf(row.completedQty) + numberOf(row.processLossQty), 9),
          roundTo(qty - upstreamLoss(fresh.operations, row), 9),
        ),
      })
      .where('id', '=', String(row.id))
      .execute();
  // The cost of every operation: the hours of its approved cards at their rate; with no card, the row's own rate and hours.
  let planned = 0;
  let actual = 0;
  const ofProduct = new Map<string, number>();
  for (const row of whole.operations) {
    const own = await approvedSums(tx, String(row.id));
    const cost = own.minutes
      ? own.cost
      : (numberOf(row.hourRate) * numberOf(row.actualOperationTime)) / 60;
    const rowActual = String(row.id) === rowId ? sums.cost : cost;
    await tx.query
      .updateTable('workOrderOperations')
      .set({ actualOperatingCost: roundTo(rowActual, 9) })
      .where('id', '=', String(row.id))
      .execute();
    planned += numberOf(row.plannedOperatingCost);
    actual += roundTo(rowActual, 9);
    const product = text(row.workOrderProductId);
    if (product)
      ofProduct.set(
        product,
        (ofProduct.get(product) ?? 0) + roundTo(rowActual, 9),
      );
  }
  for (const [productId, cost] of ofProduct)
    await tx.query
      .updateTable('workOrderProducts')
      .set({ actualOperatingCost: roundTo(cost, 9) })
      .where('id', '=', productId)
      .execute();
  await tx.query
    .updateTable('workOrders')
    .set({
      actualOperatingCost: roundTo(actual, 9),
      totalOperatingCost: roundTo(
        numberOf(whole.head.additionalOperatingCost) + (actual || planned),
        9,
      ),
    })
    .where('id', '=', String(orderId))
    .execute();
}

/**
 * The step after a card is approved or cancelled, in the transaction of the step: the checks, the order's operation row and cost, the
 * card's own state (`completed` once approved).
 */
export async function afterJobCardStep(
  tx: DatabaseConnection,
  step: { readonly id: string; readonly cancelling: boolean },
): Promise<void> {
  if (!step.cancelling) await assertApprovable(tx, step.id);
  const { head } = await readCard(tx, step.id);
  const order = sliceOfRow(
    await readOrder(tx, text(head.workOrderId)),
    text(head.workOrderOperationId),
  );
  await assertLaterOperations(tx, head, order);
  await updateWorkOrder(tx, head, step.cancelling);
  await tx.query
    .updateTable(JOB_CARD_COLLECTION)
    .set({ workStatus: step.cancelling ? 'cancelled' : 'completed' })
    .where('id', '=', step.id)
    .execute();
}

export interface JobCardDeps {
  readonly documents: () => DocumentService;
}

export interface MadeCard {
  readonly id: string;
  readonly number: string | null;
  readonly workOrderOperationId: string;
}

/**
 * `create_job_card_from_wo` (operations.py:139) and `make_job_card` (mapper.py:472): a draft card for each operation row of the order
 * that has none yet, for the whole quantity; or, with `picks`, the cards the person chose, each for its own quantity (a row may have
 * several cards, which together cannot pass the order's quantity). Run inside the caller's transaction (`documents.join`); the order's
 * own approval calls it with no `picks`.
 */
export async function createJobCards(
  tx: DatabaseConnection,
  deps: JobCardDeps,
  caller: DocumentCaller,
  orderId: string,
  picks?: readonly { readonly rowId: string; readonly qty?: number }[],
): Promise<MadeCard[]> {
  const documents = deps.documents();
  const order = await readOrder(tx, orderId);
  const wanted: { rowId: string; qty?: number }[] = picks ? [...picks] : [];
  if (!picks)
    for (const row of order.operations) {
      const has = await tx.query
        .selectFrom(JOB_CARD_COLLECTION)
        .select(['id'])
        .where('workOrderOperationId', '=', String(row.id))
        .where('status', '!=', 'cancelled')
        .executeTakeFirst<Row>();
      if (!has) wanted.push({ rowId: String(row.id) });
    }
  const made: MadeCard[] = [];
  for (const pick of wanted) {
    operationRowOf(order, pick.rowId);
    const created = await documents.join(tx, () =>
      documents.create(caller, JOB_CARD, {
        // The card joins the order's chain, which the engine reads to move the order ("Đang làm" at the first approved card).
        sources: [{ type: WORK_ORDER, id: orderId }],
        values: {
          workOrderId: orderId,
          workOrderOperationId: pick.rowId,
          ...(pick.qty ? { forQuantity: pick.qty } : {}),
        },
      }),
    );
    made.push({
      id: String(created.id),
      number: text(created.number),
      workOrderOperationId: pick.rowId,
    });
  }
  return made;
}
