import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentRules } from '../documents/rules.js';
import {
  ASSET_SHIFT_ALLOCATION_COLLECTION,
  ASSET_SHIFT_ALLOCATION_ROWS,
  ASSET_SHIFT_ALLOCATION_ROWS_COLLECTION,
} from './asset-types.js';
import {
  liveSchedule,
  loadScheduleEnv,
  planRows,
  readAsset,
  readBooks,
  bookIndexOf,
  readSchedule,
  replaceActiveSchedule,
  storedHead,
  type BookRow,
  type StoredSchedule,
} from './asset-schedule.js';
import type { ScheduleEnv, ScheduleRow } from './asset-schedule-math.js';
import { addMonths, lastDayOfMonth } from './date-math.js';
import { AccountingError } from './errors.js';
import { numberOf } from './posting-math.js';
import { dateText, text } from './records.js';

/**
 * The shift allocation (B20-2, docs/design/accounting-fields/gd3-tai-san.md 3.3; ERPNext
 * `asset_shift_allocation/asset_shift_allocation.py`): a document that picks the shift of each unbooked period of a shift based
 * schedule. Saving it works the schedule out again from the shifts (`validate`); approving it replaces the active schedule
 * (`on_submit`, `previous_depreciation_schedule` keeps the old one); cancelling it puts the old one back (`on_cancel`), but only while
 * nothing has changed since (`validate_previous_depr_schedule_restorable`).
 *
 * Differences: the schedule is filled when the document is made (ERPNext's `after_insert` + save), not after; `finance_book` is required
 * when the card has several books (the spec), and the one book's own value is taken when it has one.
 */

type Row = Record<string, unknown>;

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

/** What a save of the allocation works with: the card, its book, the active schedule of the book. */
export interface AllocationContext {
  readonly asset: NonNullable<Awaited<ReturnType<typeof readAsset>>>;
  readonly book: BookRow;
  readonly active: StoredSchedule;
  readonly env: ScheduleEnv;
}

export async function allocationContext(
  tx: DatabaseConnection,
  assetId: string,
  financeBook: string | null,
): Promise<AllocationContext> {
  const asset = await readAsset(tx, assetId);
  if (!asset)
    return refuse(
      'ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_SCHEDULE',
      `Asset Depreciation Schedule not found for Asset ${assetId} and Finance Book ${financeBook ?? ''}`,
      'asset',
    );
  const books = await readBooks(tx, assetId);
  if (books.length > 1 && !financeBook)
    refuse(
      'ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOK_REQUIRED',
      'Finance Book is required when the asset has more than one depreciation book.',
      'financeBook',
    );
  const book = books[bookIndexOf(books, financeBook)];
  const active = book
    ? await liveSchedule(tx, assetId, book.idx, 'active')
    : undefined;
  if (!book || !active)
    return refuse(
      'ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_SCHEDULE',
      `Asset Depreciation Schedule not found for Asset ${asset.number ?? assetId} and Finance Book ${financeBook ?? ''}`,
      'asset',
    );
  if (!active.shiftBased)
    refuse(
      'ACCOUNTING_ASSET_SHIFT_ALLOCATION_NOT_SHIFT_BASED',
      `Asset Depreciation Schedule for Asset ${asset.number ?? assetId} and Finance Book ${financeBook ?? ''} is not using shift based depreciation`,
      'asset',
    );
  return { asset, book, active, env: await loadScheduleEnv(tx) };
}

const toStored = (row: Row): ScheduleRow => ({
  scheduleDate: dateText(row.scheduleDate) ?? '',
  depreciationAmount: numberOf(row.depreciationAmount),
  accumulatedDepreciationAmount: numberOf(row.accumulatedDepreciationAmount),
  journalEntry: text(row.journalEntry),
  shift: text(row.shift),
});

/** The rows a line table holds, as the schedule's (the ids of a booked row do not matter). */
export const scheduleRowsOf = (rows: readonly Row[]): ScheduleRow[] =>
  rows.map(toStored);

/** The shape a line table is given back (all of the eight columns). */
export const lineRowOf = (row: ScheduleRow): Row => ({
  scheduleDate: row.scheduleDate,
  depreciationAmount: row.depreciationAmount,
  accumulatedDepreciationAmount: row.accumulatedDepreciationAmount,
  journalEntry: row.journalEntry,
  shift: row.shift,
});

/** `set_booked_journal_entries`: what the active schedule says about each date, as depreciation may be booked after the save. */
function setBooked(active: StoredSchedule, rows: ScheduleRow[]): void {
  const byDate = new Map(
    active.rows.map((row) => [row.scheduleDate, row.journalEntry]),
  );
  for (const row of rows) row.journalEntry = byDate.get(row.scheduleDate) ?? null;
}

/** `validate_invalid_shift_change`: a booked period keeps its shift. */
function validateShiftChange(active: StoredSchedule, rows: ScheduleRow[]): void {
  rows.forEach((row, index) => {
    if (row.journalEntry && active.rows[index]?.shift !== row.shift)
      refuse(
        'ACCOUNTING_ASSET_SHIFT_ALLOCATION_BOOKED',
        `Row ${index}: Shift cannot be changed since the depreciation has already been processed`,
        `lines.${ASSET_SHIFT_ALLOCATION_ROWS}.${index}.shift`,
      );
  });
}

const factorSum = (
  rows: readonly { readonly shift: string | null }[],
  factors: ReadonlyMap<string, number>,
): number =>
  rows.reduce(
    (sum, row) => sum + ((row.shift ? factors.get(row.shift) : undefined) ?? 0),
    0,
  );

/**
 * `adjust_depr_shifts`: the factors of the shifts add up to what the schedule had, by taking periods off the end (a shift of the
 * rows after the last one that was changed) or adding periods at the end.
 */
function adjustShifts(
  active: StoredSchedule,
  rows: ScheduleRow[],
  original: readonly { readonly shift: string | null }[],
  env: ScheduleEnv,
  frequency: number,
): void {
  const factors = env.shiftFactors;
  const reverse = new Map<number, string>();
  for (const [name, factor] of factors) reverse.set(factor, name);
  let diff = factorSum(rows, factors) - factorSum(active.rows, factors);
  if (diff > 0) {
    // `get_last_changed_row_index`
    let last = -1;
    rows.forEach((row, index) => {
      if (index >= original.length || row.shift !== original[index].shift)
        last = Math.max(last, index);
    });
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      if (diff <= 0 || index <= last) break;
      const current = (rows[index].shift ? factors.get(rows[index].shift!) : undefined) ?? 0;
      if (current <= diff) {
        rows.splice(index, 1);
        diff -= current;
      } else {
        const name = reverse.get(current - diff);
        if (!name) break;
        rows[index].shift = name;
        diff = 0;
      }
    }
    if (diff > 0)
      refuse(
        'ACCOUNTING_ASSET_SHIFT_ALLOCATION_UNBALANCED',
        'The increase in shifts cannot be balanced by reducing the shifts of the rows after the changed rows',
        `lines.${ASSET_SHIFT_ALLOCATION_ROWS}`,
      );
  } else if (diff < 0) {
    diff = Math.abs(diff);
    const ordered = [...factors.values()].sort((a, b) => b - a);
    while (diff > 0) {
      const factor = ordered.find((item) => item <= diff);
      if (factor === undefined)
        return refuse(
          'ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_MATCH',
          `Could not find a suitable shift to match the difference: ${diff}`,
          `lines.${ASSET_SHIFT_ALLOCATION_ROWS}`,
        );
      const lastRow = rows[rows.length - 1];
      let date = addMonths(lastRow.scheduleDate, frequency);
      if (lastDayOfMonth(lastRow.scheduleDate) === lastRow.scheduleDate)
        date = lastDayOfMonth(date);
      rows.push({
        scheduleDate: date,
        depreciationAmount: 0,
        accumulatedDepreciationAmount: 0,
        journalEntry: null,
        shift: reverse.get(factor) ?? null,
      });
      diff -= factor;
    }
  }
}

/**
 * `validate` of the allocation for rows that were given: the booked entries from the active schedule, the shifts of booked rows kept,
 * the factors balanced, and the schedule worked out again from the shifts (`get_temp_depr_schedule_doc`).
 */
export function workOut(
  context: AllocationContext,
  given: readonly ScheduleRow[],
  original: readonly { readonly shift: string | null }[],
): ScheduleRow[] {
  const rows = given.map((row) => ({ ...row }));
  setBooked(context.active, rows);
  validateShiftChange(context.active, rows);
  adjustShifts(
    context.active,
    rows,
    original,
    context.env,
    context.active.frequencyOfDepreciation,
  );
  return planRows(context.asset, context.book, context.env, rows);
}

async function storedLines(
  tx: DatabaseConnection,
  id: string,
): Promise<Row[]> {
  return tx.query
    .selectFrom(ASSET_SHIFT_ALLOCATION_ROWS_COLLECTION)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
}

/** The rules of the allocation's saves (`validate`, `after_insert`). */
export function assetShiftAllocationRules(): DocumentRules {
  return {
    lines: async (context, change) => {
      const { tx } = context;
      if (change.before && change.before.status !== 'draft') return;
      const header: Row = { ...(change.before ?? {}), ...change.values };
      const assetId = text(header.asset);
      if (!assetId) return;
      const financeBook = text(header.financeBook);
      const found = await allocationContext(tx, assetId, financeBook);
      const sent = change.lines?.[ASSET_SHIFT_ALLOCATION_ROWS];
      // `after_insert`: a new allocation starts as the active schedule, whose shifts a person then changes.
      if (!sent?.length && !change.before) {
        change.replaceLines(
          ASSET_SHIFT_ALLOCATION_ROWS,
          found.active.rows.map(lineRowOf),
        );
        change.values.previousDepreciationSchedule = null;
        return;
      }
      if (!sent?.length) return;
      const stored = change.id ? await storedLines(tx, change.id) : [];
      const original = stored.length ? stored.map(toStored) : found.active.rows;
      const rows = workOut(found, scheduleRowsOf(sent), original);
      change.replaceLines(ASSET_SHIFT_ALLOCATION_ROWS, rows.map(lineRowOf));
    },
  };
}

/** `get_schedule_rows` (:226): the rows as the restore compares them. */
const comparable = (rows: readonly ScheduleRow[]): string =>
  JSON.stringify(
    rows.map((row) => [
      row.scheduleDate,
      Math.round(row.depreciationAmount * 100) / 100,
      row.shift,
      row.journalEntry || null,
    ]),
  );

/**
 * The allocation's steps (`before_submit`, `on_submit`, `on_cancel`): approving takes the active schedule as the previous one and puts
 * the schedule of the allocation in its place; cancelling puts the previous one back when the active one is still the allocation's.
 */
export function assetShiftAllocationOnStep() {
  return async (
    tx: DatabaseConnection,
    step: {
      readonly id: string;
      readonly to: string;
      readonly actorId: string;
    },
  ): Promise<void> => {
    if (step.to !== 'approved' && step.to !== 'cancelled') return;
    const head = await tx.query
      .selectFrom(ASSET_SHIFT_ALLOCATION_COLLECTION)
      .selectAll()
      .where('id', '=', step.id)
      .executeTakeFirst<Row>();
    if (!head) return;
    const assetId = String(head.asset);
    const financeBook = text(head.financeBook);
    const number = text(head.number) ?? step.id;
    const context = await allocationContext(tx, assetId, financeBook).catch(
      (error: unknown) => {
        // A cancelled allocation of a card whose schedule is gone has nothing to restore.
        if (step.to === 'cancelled' && !text(head.previousDepreciationSchedule))
          return undefined;
        throw error;
      },
    );
    if (!context) return;
    const lines = await storedLines(tx, step.id);
    if (step.to === 'approved') {
      // `validate` runs again on submit: the entries booked since the save are in, the schedule is worked out from them.
      const rows = workOut(
        context,
        scheduleRowsOf(lines),
        lines.length ? lines.map(toStored) : context.active.rows,
      );
      await tx.query
        .deleteFrom(ASSET_SHIFT_ALLOCATION_ROWS_COLLECTION)
        .where('documentId', '=', step.id)
        .execute();
      let sort = 0;
      for (const row of rows) {
        sort += 1;
        await tx.query
          .insertInto(ASSET_SHIFT_ALLOCATION_ROWS_COLLECTION)
          .values({
            id: randomUUID(),
            documentId: step.id,
            sort,
            ...lineRowOf(row),
          })
          .execute();
      }
      await tx.query
        .updateTable(ASSET_SHIFT_ALLOCATION_COLLECTION)
        .set({ previousDepreciationSchedule: context.active.id })
        .where('id', '=', step.id)
        .execute();
      await replaceActiveSchedule(
        tx,
        context.active,
        rows,
        `This schedule was created when Asset ${context.asset.number ?? assetId}'s shifts were adjusted through Asset Shift Allocation ${number}.`,
      );
      return;
    }
    // on_cancel
    const previousId = text(head.previousDepreciationSchedule);
    if (!previousId) return;
    if (comparable(context.active.rows) !== comparable(scheduleRowsOf(lines)))
      refuse(
        'ACCOUNTING_ASSET_SHIFT_ALLOCATION_RESTORE',
        "Cannot cancel since the asset's depreciation schedule has changed or depreciation has been posted after this allocation was submitted",
      );
    const previous = await readSchedule(tx, previousId);
    if (!previous)
      return refuse(
        'ACCOUNTING_ASSET_SHIFT_ALLOCATION_NO_SCHEDULE',
        'The previous depreciation schedule is gone.',
      );
    const notes = `This schedule was restored when Asset Shift Allocation ${number} was cancelled.`;
    await replaceActiveSchedule(
      tx,
      context.active,
      previous.rows,
      notes,
      storedHead(previous, notes),
    );
  };
}
