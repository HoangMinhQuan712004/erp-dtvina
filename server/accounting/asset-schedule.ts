import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

import {
  assetStatusOf,
  depreciationRate,
  isRateEntered,
  type RateInput,
} from './asset-math.js';
import {
  buildSchedule,
  fiscalYearAround,
  type FiscalYearSpan,
  type ScheduleAsset,
  type ScheduleBook,
  type ScheduleEnv,
  type ScheduleMethod,
  type ScheduleRow,
} from './asset-schedule-math.js';
import {
  ASSET_COLLECTION,
  ASSET_FINANCE_BOOKS_COLLECTION,
  type AssetStatus,
} from './asset-types.js';
import { companyToday } from './company-today.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { hasDueMaintenance } from './maintenance-asset.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import { dateText, flag, text } from './records.js';
import { readSettings } from './settings.js';

/**
 * The depreciation schedule of a card, in the database (B20-2, docs/design/accounting-fields/gd3-tai-san.md 3.2; ERPNext
 * `asset_depreciation_schedule.py`, `asset.py` `create_asset_depreciation_schedule`). The numbers are `asset-schedule-math.ts`'s;
 * this file reads what they need, writes the rows and keeps the card in step with them.
 *
 * - A card with a book that calculates depreciation has one schedule for each book: `draft` while the card is not approved (made
 *   again on every save, as `on_update` does), `active` once it is approved, `cancelled` when the card is cancelled or the schedule is
 *   replaced (a shift allocation, a repair, a disposal).
 * - A row that has a journal entry is booked: the schedule keeps it, and plans the rest again around it (`clear`).
 */

type Row = Record<string, unknown>;

export const SCHEDULE_TABLE = 'assetDepreciationSchedules';
export const SCHEDULE_ROWS_TABLE = 'depreciationScheduleRows';

const BOOKED_STATUSES: readonly AssetStatus[] = [
  'submitted',
  'partiallyDepreciated',
  'inMaintenance',
];
/** `get_depreciable_assets_data`: the states in which a card is booked (an asset under maintenance keeps depreciating). */
export const DEPRECIABLE_STATUSES = BOOKED_STATUSES;

export type ScheduleStatus = 'draft' | 'active' | 'cancelled';

export interface StoredSchedule {
  readonly id: string;
  readonly asset: string;
  readonly financeBook: string | null;
  readonly financeBookId: number;
  readonly status: ScheduleStatus;
  readonly depreciationMethod: ScheduleMethod | null;
  readonly rateOfDepreciation: number;
  readonly totalNumberOfDepreciations: number;
  readonly frequencyOfDepreciation: number;
  readonly expectedValueAfterUsefulLife: number;
  readonly openingAccumulatedDepreciation: number;
  readonly openingNumberOfBookedDepreciations: number;
  readonly dailyProrataBased: boolean;
  readonly shiftBased: boolean;
  readonly valueAfterDepreciation: number;
  readonly netPurchaseAmount: number;
  readonly notes: string | null;
  readonly rows: ScheduleRow[];
}

/** A finance book row of a card, as the schedule reads it. */
export interface BookRow {
  readonly id: string;
  /** 1-based place in the card (`idx`; the schedule's `financeBookId`). */
  readonly idx: number;
  readonly financeBook: string | null;
  readonly book: ScheduleBook;
  readonly raw: Row;
}

export interface AssetFacts {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly assetStatus: AssetStatus;
  readonly assetType: string | null;
  readonly calculateDepreciation: boolean;
  readonly splitFrom: string | null;
  readonly availableForUseDate: string | null;
  readonly netPurchaseAmount: number;
  readonly additionalAssetCost: number;
  readonly openingAccumulatedDepreciation: number;
  readonly openingNumberOfBookedDepreciations: number;
  readonly valueAfterDepreciation: number;
  readonly costCenter: string | null;
  readonly assetCategory: string | null;
  readonly defaultFinanceBook: string | null;
  readonly journalEntryForScrap: string | null;
  readonly isFullyDepreciated: boolean;
  readonly row: Row;
}

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
  metadata?: Readonly<Record<string, unknown>>,
): never => {
  throw new AccountingError(reason, message, field, metadata);
};

export function assetFactsOf(row: Row): AssetFacts {
  return {
    id: String(row.id),
    number: text(row.number),
    status: text(row.status) ?? 'draft',
    assetStatus: (text(row.assetStatus) ?? 'draft') as AssetStatus,
    assetType: text(row.assetType),
    calculateDepreciation: flag(row.calculateDepreciation),
    splitFrom: text(row.splitFrom),
    availableForUseDate: dateText(row.availableForUseDate),
    netPurchaseAmount: numberOf(row.netPurchaseAmount),
    additionalAssetCost: numberOf(row.additionalAssetCost),
    openingAccumulatedDepreciation: numberOf(row.openingAccumulatedDepreciation),
    openingNumberOfBookedDepreciations: Math.trunc(
      numberOf(row.openingNumberOfBookedDepreciations),
    ),
    valueAfterDepreciation: numberOf(row.valueAfterDepreciation),
    costCenter: text(row.costCenter),
    assetCategory: text(row.assetCategory),
    defaultFinanceBook: text(row.defaultFinanceBook),
    journalEntryForScrap: text(row.journalEntryForScrap),
    isFullyDepreciated: flag(row.isFullyDepreciated),
    row,
  };
}

export async function readAsset(
  tx: DatabaseConnection,
  id: string,
): Promise<AssetFacts | undefined> {
  const row = await tx.query
    .selectFrom(ASSET_COLLECTION)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return row ? assetFactsOf(row) : undefined;
}

export async function readBooks(
  tx: DatabaseConnection,
  assetId: string,
): Promise<BookRow[]> {
  const rows = await tx.query
    .selectFrom(ASSET_FINANCE_BOOKS_COLLECTION)
    .selectAll()
    .where('documentId', '=', assetId)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  return rows.map((row, index) => ({
    id: String(row.id),
    idx: index + 1,
    financeBook: text(row.financeBook),
    raw: row,
    book: {
      depreciationMethod: (text(row.depreciationMethod) ??
        'straightLine') as ScheduleMethod,
      totalNumberOfDepreciations: Math.trunc(numberOf(row.totalNumberOfDepreciations)),
      frequencyOfDepreciation: Math.trunc(numberOf(row.frequencyOfDepreciation)),
      depreciationStartDate: dateText(row.depreciationStartDate) ?? '',
      expectedValueAfterUsefulLife: numberOf(row.expectedValueAfterUsefulLife),
      valueAfterDepreciation: numberOf(row.valueAfterDepreciation),
      rateOfDepreciation: numberOf(row.rateOfDepreciation),
      dailyProrataBased: flag(row.dailyProrataBased),
      shiftBased: flag(row.shiftBased),
      increaseInAssetLife: Math.trunc(numberOf(row.increaseInAssetLife)),
    },
  }));
}

/** What the schedule reads outside the card: the settings, the fiscal years, the shifts, the currency (one read each). */
export async function loadScheduleEnv(
  tx: DatabaseConnection,
  now?: Date,
): Promise<ScheduleEnv> {
  const settings = await readSettings(tx);
  const company = await readCompany(tx);
  const years = (
    await tx.query
      .selectFrom('fiscalYears')
      .select(['yearStartDate', 'yearEndDate'])
      .orderBy('yearStartDate')
      .execute<Row>()
  ).map(
    (row): FiscalYearSpan => ({
      start: dateText(row.yearStartDate) ?? '',
      end: dateText(row.yearEndDate) ?? '',
    }),
  );
  const today = companyToday(now);
  const containing = (date: string): FiscalYearSpan | undefined =>
    years.find((year) => year.start <= date && date <= year.end);
  const fiscalYear = (date: string): FiscalYearSpan => {
    const found = containing(date);
    if (found) return found;
    // `get_fiscal_year(..., raise_on_missing=False)` then the year counted from the current one (the controller's own `get_fiscal_year`).
    const current = containing(today);
    if (current) return fiscalYearAround(date, current);
    // No fiscal year of the company holds today (ERPNext raises here): the calendar year of the date.
    const year = date.slice(0, 4);
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  };
  const shifts = await tx.query
    .selectFrom('assetShiftFactors')
    .select(['id', 'shiftFactor', 'isDefault'])
    .execute<Row>();
  return {
    calculateDeprUsingTotalDays: settings.calculateDeprUsingTotalDays,
    fiscalYear,
    shiftFactors: new Map(
      shifts.map((row) => [String(row.id), numberOf(row.shiftFactor)]),
    ),
    defaultShift:
      shifts.map((row) => ({ id: String(row.id), on: flag(row.isDefault) })).find((row) => row.on)?.id ?? null,
    precision: precisionOf(company.defaultCurrency),
    rounding: settings.roundingMethod,
  };
}

const rowOf = (row: Row): ScheduleRow => ({
  id: String(row.id),
  scheduleDate: dateText(row.scheduleDate) ?? '',
  depreciationAmount: numberOf(row.depreciationAmount),
  accumulatedDepreciationAmount: numberOf(row.accumulatedDepreciationAmount),
  journalEntry: text(row.journalEntry),
  shift: text(row.shift),
});

const scheduleOf = (head: Row, rows: Row[]): StoredSchedule => ({
  id: String(head.id),
  asset: String(head.asset),
  financeBook: text(head.financeBook),
  financeBookId: Math.trunc(numberOf(head.financeBookId)) || 1,
  status: String(head.status) as ScheduleStatus,
  depreciationMethod: text(head.depreciationMethod) as ScheduleMethod | null,
  rateOfDepreciation: numberOf(head.rateOfDepreciation),
  totalNumberOfDepreciations: Math.trunc(numberOf(head.totalNumberOfDepreciations)),
  frequencyOfDepreciation: Math.trunc(numberOf(head.frequencyOfDepreciation)),
  expectedValueAfterUsefulLife: numberOf(head.expectedValueAfterUsefulLife),
  openingAccumulatedDepreciation: numberOf(head.openingAccumulatedDepreciation),
  openingNumberOfBookedDepreciations: Math.trunc(
    numberOf(head.openingNumberOfBookedDepreciations),
  ),
  dailyProrataBased: flag(head.dailyProrataBased),
  shiftBased: flag(head.shiftBased),
  valueAfterDepreciation: numberOf(head.valueAfterDepreciation),
  netPurchaseAmount: numberOf(head.netPurchaseAmount),
  notes: text(head.notes),
  rows: rows.map(rowOf),
});

/** The schedules of a card, with their rows in date order (a stable one: the order they were stored in breaks ties). */
export async function readSchedules(
  tx: DatabaseConnection,
  assetId: string,
  statuses?: readonly ScheduleStatus[],
): Promise<StoredSchedule[]> {
  let query = tx.query
    .selectFrom(SCHEDULE_TABLE)
    .selectAll()
    .where('asset', '=', assetId);
  if (statuses?.length) query = query.where('status', 'in', [...statuses]);
  const heads = await query.orderBy('financeBookId').orderBy('createdAt').execute<Row>();
  if (!heads.length) return [];
  const rows = await tx.query
    .selectFrom(SCHEDULE_ROWS_TABLE)
    .selectAll()
    .where(
      'documentId',
      'in',
      heads.map((head) => String(head.id)),
    )
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  return heads.map((head) =>
    scheduleOf(
      head,
      rows.filter((row) => row.documentId === head.id),
    ),
  );
}

export async function readSchedule(
  tx: DatabaseConnection,
  id: string,
): Promise<StoredSchedule | undefined> {
  const head = await tx.query
    .selectFrom(SCHEDULE_TABLE)
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  if (!head) return undefined;
  const rows = await tx.query
    .selectFrom(SCHEDULE_ROWS_TABLE)
    .selectAll()
    .where('documentId', '=', id)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  return scheduleOf(head, rows);
}

/** The live schedule (`draft` or `active`) of a book of a card: `get_asset_depr_schedule_doc(asset, status, finance_book)`. */
export async function liveSchedule(
  tx: DatabaseConnection,
  assetId: string,
  financeBookId: number,
  status?: ScheduleStatus,
): Promise<StoredSchedule | undefined> {
  const found = await tx.query
    .selectFrom(SCHEDULE_TABLE)
    .select(['id'])
    .where('asset', '=', assetId)
    .where('financeBookId', '=', financeBookId)
    .where('status', status ? '=' : '!=', status ?? 'cancelled')
    .executeTakeFirst<{ id: string }>();
  return found ? readSchedule(tx, found.id) : undefined;
}

/** `is_sold` (asset.py:915): a disposal date and an approved sale (not a return) that names the card. */
export async function isSold(
  tx: DatabaseConnection,
  assetId: string,
  disposalDate: string | null,
): Promise<boolean> {
  if (!disposalDate) return false;
  const found = await tx.query
    .selectFrom('salesInvoiceItems')
    .innerJoin('salesInvoices', 'salesInvoices.id', 'salesInvoiceItems.documentId')
    .select(['salesInvoiceItems.id as id'])
    .where('salesInvoiceItems.asset', '=', assetId)
    .where('salesInvoices.status', '=', 'approved')
    .where('salesInvoices.isReturn', '=', false)
    .limit(1)
    .executeTakeFirst<Row>();
  return !!found;
}

/** The place of the book of a finance book in a card (`get_default_finance_book_idx`'s search); the first book when none matches. */
export function bookIndexOf(
  books: readonly { readonly financeBook: string | null }[],
  financeBook: string | null,
): number {
  if (!financeBook) return 0;
  const found = books.findIndex((book) => book.financeBook === financeBook);
  return found === -1 ? 0 : found;
}

function scheduleAssetOf(asset: AssetFacts): ScheduleAsset {
  if (!asset.availableForUseDate)
    return refuse(
      'ACCOUNTING_ASSET_AVAILABLE_DATE_REQUIRED',
      'Available for use date is required.',
      'availableForUseDate',
    );
  return {
    availableForUseDate: asset.availableForUseDate,
    openingAccumulatedDepreciation: asset.openingAccumulatedDepreciation,
    openingNumberOfBookedDepreciations: asset.openingNumberOfBookedDepreciations,
  };
}

const headOf = (
  asset: AssetFacts,
  book: BookRow,
  notes: string | null,
): Record<string, unknown> => ({
  asset: asset.id,
  name: `${asset.number ?? asset.id}${book.financeBook ? `-${book.financeBook}` : ''}`,
  financeBook: book.financeBook,
  financeBookId: book.idx,
  depreciationMethod: book.book.depreciationMethod,
  rateOfDepreciation: book.book.rateOfDepreciation || null,
  totalNumberOfDepreciations: book.book.totalNumberOfDepreciations,
  frequencyOfDepreciation: book.book.frequencyOfDepreciation,
  expectedValueAfterUsefulLife: book.book.expectedValueAfterUsefulLife,
  openingAccumulatedDepreciation: asset.openingAccumulatedDepreciation,
  openingNumberOfBookedDepreciations: asset.openingNumberOfBookedDepreciations,
  dailyProrataBased: book.book.dailyProrataBased,
  shiftBased: book.book.shiftBased,
  valueAfterDepreciation: book.book.valueAfterDepreciation,
  netPurchaseAmount: asset.netPurchaseAmount,
  notes,
});

/** Replaces the rows of a schedule (a booked row keeps its id, so what points at it still does). */
export async function writeRows(
  tx: DatabaseConnection,
  scheduleId: string,
  rows: readonly ScheduleRow[],
): Promise<void> {
  await tx.query
    .deleteFrom(SCHEDULE_ROWS_TABLE)
    .where('documentId', '=', scheduleId)
    .execute();
  let sort = 0;
  for (const row of rows) {
    sort += 1;
    row.id = row.id ?? randomUUID();
    await tx.query
      .insertInto(SCHEDULE_ROWS_TABLE)
      .values({
        id: row.id,
        documentId: scheduleId,
        sort,
        scheduleDate: row.scheduleDate,
        depreciationAmount: row.depreciationAmount,
        accumulatedDepreciationAmount: row.accumulatedDepreciationAmount,
        journalEntry: row.journalEntry,
        shift: row.shift,
      })
      .execute();
  }
}

async function insertSchedule(
  tx: DatabaseConnection,
  head: Record<string, unknown>,
  status: ScheduleStatus,
  rows: readonly ScheduleRow[],
): Promise<string> {
  const id = randomUUID();
  const now = new Date();
  await tx.query
    .insertInto(SCHEDULE_TABLE)
    .values({ id, ...head, status, createdAt: now, updatedAt: now })
    .execute();
  await writeRows(tx, id, rows);
  return id;
}

/**
 * A live schedule for a card that has none yet, from a head and rows that are given (B20-4 `split_asset`: the new card's schedule is the
 * old one's rows, scaled; `create_new_depr_schedule` copies the active schedule). Returns its id.
 */
export function insertActiveSchedule(
  tx: DatabaseConnection,
  head: Record<string, unknown>,
  rows: readonly ScheduleRow[],
): Promise<string> {
  return insertSchedule(tx, head, 'active', rows);
}

async function updateHead(
  tx: DatabaseConnection,
  id: string,
  head: Record<string, unknown>,
): Promise<void> {
  await tx.query
    .updateTable(SCHEDULE_TABLE)
    .set({ ...head, updatedAt: new Date() })
    .where('id', '=', id)
    .execute();
}

/** The rows a schedule of this book would have now (`create_depreciation_schedule`), the booked ones of `existing` kept. */
export function planRows(
  asset: AssetFacts,
  book: BookRow,
  env: ScheduleEnv,
  existing: readonly ScheduleRow[] = [],
  disposalDate: string | null = null,
): ScheduleRow[] {
  return buildSchedule(scheduleAssetOf(asset), book.book, env, existing, disposalDate);
}

/**
 * `create_asset_depreciation_schedule` (asset.py:146), run after the card is saved as a draft: one draft schedule for each book, made
 * when there is none and made again when the card or the book changed (`evaluate_and_recreate_depreciation_schedule`; a Manual book
 * whose settings did not change keeps the rows a person typed). Drafts of books that are no longer on the card go.
 */
export async function syncDraftSchedules(
  tx: DatabaseConnection,
  assetId: string,
  env?: ScheduleEnv,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset) return;
  const books = await readBooks(tx, assetId);
  const drafts = await readSchedules(tx, assetId, ['draft']);
  // A book that is gone, or a card that no longer calculates depreciation: its draft goes.
  for (const draft of drafts)
    if (
      !asset.calculateDepreciation ||
      asset.splitFrom ||
      draft.financeBookId > books.length
    )
      await dropSchedule(tx, draft.id);
  if (!asset.calculateDepreciation || asset.splitFrom || !asset.availableForUseDate)
    return;
  const where = env ?? (await loadScheduleEnv(tx));
  for (const book of books) {
    const draft = drafts.find((item) => item.financeBookId === book.idx);
    if (!draft || draft.rows.length === 0) {
      const head = headOf(asset, book, draft?.notes ?? null);
      const rows = planRows(asset, book, where, []);
      if (draft) {
        await updateHead(tx, draft.id, head);
        await writeRows(tx, draft.id, rows);
      } else await insertSchedule(tx, head, 'draft', rows);
      continue;
    }
    if (regenerates(asset, book, draft)) {
      await updateHead(tx, draft.id, headOf(asset, book, draft.notes));
      await writeRows(tx, draft.id, planRows(asset, book, where, draft.rows));
    }
  }
  await validateExpectedValueAfterUsefulLife(tx, asset, books);
}

/** `has_asset_details_changed`, `has_depreciation_settings_changed` and `should_regenerate_depreciation_schedule` (asset.py:183 to 220). */
function regenerates(
  asset: AssetFacts,
  book: BookRow,
  draft: StoredSchedule,
): boolean {
  const details =
    asset.netPurchaseAmount !== draft.netPurchaseAmount ||
    asset.openingAccumulatedDepreciation !== draft.openingAccumulatedDepreciation ||
    asset.openingNumberOfBookedDepreciations !==
      draft.openingNumberOfBookedDepreciations;
  const settings =
    !draft.rows.length || book.book.depreciationMethod !== 'manual'
      ? true
      : book.book.depreciationMethod !== draft.depreciationMethod ||
        book.book.totalNumberOfDepreciations !== draft.totalNumberOfDepreciations ||
        book.book.frequencyOfDepreciation !== draft.frequencyOfDepreciation ||
        book.book.depreciationStartDate !== draft.rows[0].scheduleDate ||
        book.book.expectedValueAfterUsefulLife !==
          draft.expectedValueAfterUsefulLife;
  return details || settings;
}

async function dropSchedule(tx: DatabaseConnection, id: string): Promise<void> {
  await tx.query
    .deleteFrom(SCHEDULE_ROWS_TABLE)
    .where('documentId', '=', id)
    .execute();
  await tx.query.deleteFrom(SCHEDULE_TABLE).where('id', '=', id).execute();
}

/** `validate_expected_value_after_useful_life` (asset.py:766): the schedule may not leave less than the salvage value. */
async function validateExpectedValueAfterUsefulLife(
  tx: DatabaseConnection,
  asset: AssetFacts,
  books: readonly BookRow[],
): Promise<void> {
  const company = await readCompany(tx);
  const precision = precisionOf(company.defaultCurrency);
  for (const book of books) {
    const draft = await liveSchedule(tx, asset.id, book.idx, 'draft');
    if (!draft?.rows.length) continue;
    const accumulated = Math.max(
      ...draft.rows.map((row) => row.accumulatedDepreciationAmount),
    );
    if (!accumulated) continue;
    const left = roundTo(asset.netPurchaseAmount - accumulated, precision);
    const expected = book.book.expectedValueAfterUsefulLife;
    if (expected && expected < left)
      refuse(
        'ACCOUNTING_ASSET_EXPECTED_VALUE',
        `Depreciation Row ${book.idx}: Expected value after useful life must be greater than or equal to ${left}`,
        `lines.financeBooks.${book.idx - 1}.expectedValueAfterUsefulLife`,
        { minimum: left },
      );
  }
}

/**
 * `convert_draft_asset_depr_schedules_into_active` (asset_depreciation_schedule.py:208): the card was approved, its draft schedules
 * become the live ones. A card whose draft is missing (it was never edited after it was made) has it made first.
 */
export async function activateSchedules(
  tx: DatabaseConnection,
  assetId: string,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset?.calculateDepreciation || asset.splitFrom) return;
  await syncDraftSchedules(tx, assetId);
  const company = await readCompany(tx);
  for (const draft of await readSchedules(tx, assetId, ['draft'])) {
    // `validate_manual_schedule` runs again when the schedule is submitted: typed rows that no longer add up stop the approval.
    if (draft.depreciationMethod === 'manual' && asset.availableForUseDate)
      validateManualRows(draft.rows, {
        availableForUseDate: asset.availableForUseDate,
        valueAfterDepreciation: draft.valueAfterDepreciation,
        expectedValueAfterUsefulLife: draft.expectedValueAfterUsefulLife,
        openingAccumulatedDepreciation: draft.openingAccumulatedDepreciation,
        precision: precisionOf(company.defaultCurrency),
      });
    await tx.query
      .updateTable(SCHEDULE_TABLE)
      .set({ status: 'active', updatedAt: new Date() })
      .where('id', '=', draft.id)
      .execute();
  }
  await refreshAsset(tx, assetId);
}

/** `cancel_asset_depr_schedules`: the live schedules of a cancelled card are cancelled (its entries were cancelled first). */
export async function cancelSchedules(
  tx: DatabaseConnection,
  assetId: string,
): Promise<void> {
  await tx.query
    .updateTable(SCHEDULE_TABLE)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where('asset', '=', assetId)
    .where('status', '!=', 'cancelled')
    .execute();
}

/** The head of a stored schedule, for a schedule that copies it (`frappe.copy_doc`). */
export function storedHead(
  old: StoredSchedule,
  notes: string | null,
): Record<string, unknown> {
  return {
    asset: old.asset,
    name: null,
    financeBook: old.financeBook,
    financeBookId: old.financeBookId,
    depreciationMethod: old.depreciationMethod,
    rateOfDepreciation: old.rateOfDepreciation || null,
    totalNumberOfDepreciations: old.totalNumberOfDepreciations,
    frequencyOfDepreciation: old.frequencyOfDepreciation,
    expectedValueAfterUsefulLife: old.expectedValueAfterUsefulLife,
    openingAccumulatedDepreciation: old.openingAccumulatedDepreciation,
    openingNumberOfBookedDepreciations: old.openingNumberOfBookedDepreciations,
    dailyProrataBased: old.dailyProrataBased,
    shiftBased: old.shiftBased,
    valueAfterDepreciation: old.valueAfterDepreciation,
    netPurchaseAmount: old.netPurchaseAmount,
    notes,
  };
}

/**
 * Puts new rows in the place of the live schedule of a book (`replace_active_depr_schedule`, `reschedule_depreciation`): the old one is
 * cancelled and a new active one holds the rows. The booked rows of the old one are the new one's too (same ids).
 */
export async function replaceActiveSchedule(
  tx: DatabaseConnection,
  old: StoredSchedule,
  rows: readonly ScheduleRow[],
  notes: string | null,
  head?: Record<string, unknown>,
): Promise<string> {
  await tx.query
    .updateTable(SCHEDULE_TABLE)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where('id', '=', old.id)
    .execute();
  const asset = (await readAsset(tx, old.asset))!;
  const book = (await readBooks(tx, old.asset)).find(
    (item) => item.idx === old.financeBookId,
  );
  const values =
    head ??
    (book ? headOf(asset, book, notes) : storedHead(old, notes));
  // The old schedule keeps its rows (history, and what a cancelled shift allocation restores), so the new one's rows are new ones.
  const id = await insertSchedule(
    tx,
    { ...values, notes },
    'active',
    rows.map((row) => ({ ...row, id: undefined })),
  );
  await refreshAsset(tx, old.asset);
  return id;
}

/**
 * `reschedule_depreciation` (asset_depreciation_schedule.py:244), for what changes the value or the life of a card (a repair, a revaluation,
 * a disposal; B20-3 and B20-4 call it): every live book's schedule is planned again from the card's books and replaces the active one.
 */
export async function rescheduleDepreciation(
  tx: DatabaseConnection,
  assetId: string,
  notes: string,
  disposalDate: string | null = null,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset) return;
  const env = await loadScheduleEnv(tx);
  for (const book of await readBooks(tx, assetId)) {
    const current = await liveSchedule(tx, assetId, book.idx);
    if (
      disposalDate &&
      book.book.valueAfterDepreciation <= book.book.expectedValueAfterUsefulLife
    )
      continue;
    const rows = planRows(asset, book, env, current?.rows ?? [], disposalDate);
    if (current?.status === 'active')
      await replaceActiveSchedule(tx, current, rows, notes, headOf(asset, book, notes));
    else if (current) {
      await updateHead(tx, current.id, headOf(asset, book, notes));
      await writeRows(tx, current.id, rows);
    }
  }
}

/**
 * What the card shows of its schedules, after a row was booked or given back, a schedule was replaced or the card was approved:
 * `set_total_booked_depreciations` (asset.py:755), `sync_value_after_depreciation` (:944), `next_depreciation_date` and `set_status`.
 * The value of each book is `valueAfterDepreciation` of the book itself (the entries move it, `update_value_after_depreciation`), so it
 * is not recomputed here.
 */
export async function refreshAsset(
  tx: DatabaseConnection,
  assetId: string,
): Promise<void> {
  const asset = await readAsset(tx, assetId);
  if (!asset) return;
  const books = await readBooks(tx, assetId);
  const live = await readSchedules(tx, assetId, ['active']);
  let next: string | null = null;
  for (const book of books) {
    const schedule = live.find((item) => item.financeBookId === book.idx);
    let booked = asset.openingNumberOfBookedDepreciations;
    for (const row of schedule?.rows ?? []) if (row.journalEntry) booked += 1;
    await tx.query
      .updateTable(ASSET_FINANCE_BOOKS_COLLECTION)
      .set({ totalNumberOfBookedDepreciations: booked })
      .where('id', '=', book.id)
      .execute();
    // The date of the first row still to book (of the default book, as the card's own `next_depreciation_date`).
    if (book.idx === bookIndexOf(books, asset.defaultFinanceBook) + 1)
      next =
        schedule?.rows.find((row) => !row.journalEntry)?.scheduleDate ?? null;
  }
  const defaultBook = books[bookIndexOf(books, asset.defaultFinanceBook)];
  const header = asset.calculateDepreciation && defaultBook
    ? numberOf(
        (
          await tx.query
            .selectFrom(ASSET_FINANCE_BOOKS_COLLECTION)
            .select(['valueAfterDepreciation'])
            .where('id', '=', defaultBook.id)
            .executeTakeFirst<Row>()
        )?.valueAfterDepreciation,
      )
    : asset.valueAfterDepreciation;
  const approved = asset.status === 'approved' || asset.status === 'cancelled';
  // `is_sold` (asset.py:915): B20-3, an approved sale of the card with a disposal date.
  const sold = approved
    ? await isSold(tx, assetId, dateText(asset.row.disposalDate))
    : false;
  let status = approved
    ? statusOf(asset, defaultBook, header, sold)
    : asset.assetStatus;
  if (approved && asset.status === 'approved' && (status === 'submitted' || status === 'partiallyDepreciated' || status === 'fullyDepreciated')) {
    // B20-4: a card a capitalisation consumed is Capitalized; one with a repair not completed is Out of Order (`has_pending_repair`, asset.py:870).
    const consumed = await tx.query
      .selectFrom('assetCapitalizationAssetItems')
      .innerJoin('assetCapitalizations', 'assetCapitalizations.id', 'assetCapitalizationAssetItems.documentId')
      .select(['assetCapitalizations.id as id'])
      .where('assetCapitalizationAssetItems.asset', '=', assetId)
      .where('assetCapitalizations.status', '=', 'approved')
      .executeTakeFirst<Row>();
    if (consumed) status = 'capitalized';
    else if (!dateText(asset.row.disposalDate)) {
      const pending = await tx.query
        .selectFrom('assetRepairs')
        .select(['id'])
        .where('asset', '=', assetId)
        .where('repairStatus', '=', 'pending')
        .where('status', 'in', ['draft', 'approved'])
        .executeTakeFirst<Row>();
      if (pending) status = 'outOfOrder';
      // `get_maintenance_status` (asset.py:855): In Maintenance while a maintenance log of the card is due, unless it is fully depreciated.
      else if (
        status !== 'fullyDepreciated' &&
        flag(asset.row.maintenanceRequired) &&
        (await hasDueMaintenance(tx, assetId))
      )
        status = 'inMaintenance';
    }
  }
  await tx.query
    .updateTable(ASSET_COLLECTION)
    .set({
      valueAfterDepreciation: header,
      nextDepreciationDate: next,
      assetStatus: status,
    })
    .where('id', '=', assetId)
    .execute();
}

function statusOf(
  asset: AssetFacts,
  book: BookRow | undefined,
  value: number,
  sold: boolean,
): AssetStatus {
  if (asset.status === 'cancelled') return 'cancelled';
  return assetStatusOf({
    docstatus: 1,
    assetType: asset.assetType,
    journalEntryForScrap: asset.journalEntryForScrap,
    sold,
    calculateDepreciation: asset.calculateDepreciation,
    isFullyDepreciated: asset.isFullyDepreciated,
    netPurchaseAmount: asset.netPurchaseAmount,
    valueAfterDepreciation: value,
    book: book
      ? {
          expectedValueAfterUsefulLife: book.book.expectedValueAfterUsefulLife,
          valueAfterDepreciation: numberOf(
            book.raw.valueAfterDepreciation,
          ),
        }
      : null,
  });
}

// -------------------------------------------------------------------------------------------------------------------- manual rows

/**
 * `validate_manual_schedule` (asset_depreciation_schedule.py:70): the rows a person typed for a Manual book. Each amount is above zero, no
 * date is before the card is available for use, and the rows not booked add up to the value to depreciate. Returns the rows with the
 * running total set (`set_accumulated_depreciation`).
 */
export function validateManualRows(
  rows: readonly ScheduleRow[],
  facts: {
    readonly availableForUseDate: string;
    readonly valueAfterDepreciation: number;
    readonly expectedValueAfterUsefulLife: number;
    readonly openingAccumulatedDepreciation: number;
    readonly precision: number;
  },
): ScheduleRow[] {
  rows.forEach((row, index) => {
    if (numberOf(row.depreciationAmount) <= 0)
      refuse(
        'ACCOUNTING_ASSET_SCHEDULE_MANUAL_AMOUNT',
        `Row #${index + 1}: Depreciation Amount must be greater than zero`,
        `rows.${index}.depreciationAmount`,
      );
    if (row.scheduleDate < facts.availableForUseDate)
      refuse(
        'ACCOUNTING_ASSET_SCHEDULE_MANUAL_DATE',
        `Row #${index + 1}: Schedule Date cannot be before the Available-for-use Date ${facts.availableForUseDate}`,
        `rows.${index}.scheduleDate`,
      );
  });
  const pending = rows
    .filter((row) => !row.journalEntry)
    .reduce((sum, row) => sum + numberOf(row.depreciationAmount), 0);
  const depreciable =
    facts.valueAfterDepreciation - facts.expectedValueAfterUsefulLife;
  if (roundTo(pending, facts.precision) !== roundTo(depreciable, facts.precision))
    refuse(
      'ACCOUNTING_ASSET_SCHEDULE_MANUAL_TOTAL',
      `Total Depreciation Amount ${pending} must be equal to the depreciable value ${depreciable}`,
      'rows',
      { total: pending, depreciable },
    );
  let accumulated = facts.openingAccumulatedDepreciation;
  return rows.map((row) => {
    accumulated += numberOf(row.depreciationAmount);
    return {
      ...row,
      accumulatedDepreciationAmount: roundTo(accumulated, facts.precision),
    };
  });
}

// -------------------------------------------------------------------------------------------------------------------- the card's rate

/** `set_modified_depreciation_rate` (asset_depreciation_schedule.py:306): the rate of a declining book that was not typed, worked out again. */
export function modifiedRate(
  asset: AssetFacts,
  book: BookRow,
): number | null {
  const method = book.book.depreciationMethod;
  if (method !== 'writtenDownValue' && method !== 'doubleDecliningBalance')
    return null;
  const input: RateInput = {
    depreciationMethod: method,
    expectedValueAfterUsefulLife: book.book.expectedValueAfterUsefulLife,
    totalNumberOfDepreciations: book.book.totalNumberOfDepreciations,
    frequencyOfDepreciation: book.book.frequencyOfDepreciation,
    rateOfDepreciation: book.book.rateOfDepreciation,
    valueAfterDepreciation: book.book.valueAfterDepreciation,
    totalNumberOfBookedDepreciations: numberOf(
      book.raw.totalNumberOfBookedDepreciations,
    ),
    increaseInAssetLife: book.book.increaseInAssetLife,
  };
  const figures = {
    netPurchaseAmount: asset.netPurchaseAmount,
    openingAccumulatedDepreciation: asset.openingAccumulatedDepreciation,
    openingNumberOfBookedDepreciations: asset.openingNumberOfBookedDepreciations,
  };
  if (flag(book.raw.isRateOfDepreciationEntered) || isRateEntered(input, figures))
    return null;
  return depreciationRate(input, figures);
}

// -------------------------------------------------------------------------------------------------------------------- raw helpers

/** The knex of a transaction, for the statements that must be atomic (`UPDATE ... WHERE journal_entry IS NULL`). */
export const knexOf = (tx: DatabaseConnection): Promise<Knex> =>
  tx.client<Knex>();
