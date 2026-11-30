import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import {
  ASSET,
  ASSET_COLLECTION,
  ASSET_FINANCE_BOOKS,
  ASSET_FINANCE_BOOKS_COLLECTION,
} from './asset-types.js';
import {
  insertActiveSchedule,
  readSchedules,
  refreshAsset,
  replaceActiveSchedule,
  storedHead,
} from './asset-schedule.js';
import type { ScheduleRow } from './asset-schedule-math.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { JOURNAL_LINES_COLLECTION, JOURNAL_TYPE } from './journal-types.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type { PostingService } from './posting.js';
import { text } from './records.js';

type Row = Record<string, unknown>;

const fail = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

/** `validate_asset_split` (mapper.py:209): a submitted card that is neither sold, scrapped nor capitalized, split into two. */
export async function validateSplit(
  tx: DatabaseConnection,
  assetId: string,
  quantity: number,
  options: { readonly allowSold?: boolean } = {},
): Promise<{ asset: Row; precision: number }> {
  const asset = await tx.query
    .selectFrom(ASSET_COLLECTION)
    .selectAll()
    .where('id', '=', assetId)
    .executeTakeFirst<Row>();
  if (!asset) return fail('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.');
  const blocked = options.allowSold
    ? ['scrapped', 'capitalized']
    : ['sold', 'scrapped', 'capitalized'];
  if (asset.status !== 'approved' || blocked.includes(text(asset.assetStatus) ?? ''))
    fail(
      'ACCOUNTING_ASSET_SPLIT_STATUS',
      `Asset ${text(asset.number) ?? assetId} cannot be split, as it is ${text(asset.assetStatus) ?? ''}.`,
    );
  if (!Number.isInteger(quantity) || quantity <= 0)
    fail('ACCOUNTING_ASSET_SPLIT_QTY', 'Split Quantity must be greater than zero', 'quantity');
  if (quantity >= numberOf(asset.assetQuantity || 1))
    fail(
      'ACCOUNTING_ASSET_SPLIT_QTY',
      'Split Quantity must be less than Asset Quantity',
      'quantity',
    );
  const company = await readCompany(tx);
  return { asset, precision: precisionOf(company.defaultCurrency) };
}

export interface SplitDeps {
  readonly database: () => DatabaseConnection;
  readonly documents: () => DocumentService;
  readonly posting: () => Pick<PostingService, 'repostVoucher'>;
  readonly caller: DocumentCaller;
}

/**
 * `add_reference_in_jv_on_split` (mapper.py:303): a depreciation entry that was booked for the old card is shared with the new one. The
 * lines that name the old card give `amount` to a copy that names the new card (the entry keeps its totals, so the books by account do
 * not change; the books by card do), then the entry's ledger rows are made again (ERPNext saves the entry and runs `make_gl_entries`
 * twice, which is the same as a repost; a closed period or a frozen date refuses the split, as it refuses any edit of the entry).
 */
async function shareEntry(
  tx: DatabaseConnection,
  posting: SplitDeps['posting'],
  actorId: string,
  entryId: string,
  oldAsset: string,
  newAsset: string,
  amount: number,
  precision: number,
): Promise<void> {
  const lines = await tx.query
    .selectFrom(JOURNAL_LINES_COLLECTION)
    .selectAll()
    .where('documentId', '=', entryId)
    .where('referenceType', '=', 'asset')
    .where('referenceName', '=', oldAsset)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  if (!lines.length) return;
  const top = await tx.query
    .selectFrom(JOURNAL_LINES_COLLECTION)
    .selectAll()
    .where('documentId', '=', entryId)
    .execute<Row>();
  let sort = top.reduce((max, line) => Math.max(max, numberOf(line.sort)), 0);
  for (const line of lines) {
    const side = numberOf(line.debit) > 0 ? 'debit' : 'credit';
    const inAccount = `${side}InAccountCurrency`;
    const rate = numberOf(line.exchangeRate) || 1;
    await tx.query
      .updateTable(JOURNAL_LINES_COLLECTION)
      .set({
        [side]: roundTo(numberOf(line[side]) - amount, precision),
        [inAccount]: roundTo(numberOf(line[inAccount]) - rate * amount, precision),
      })
      .where('id', '=', String(line.id))
      .execute();
    sort += 1;
    await tx.query
      .insertInto(JOURNAL_LINES_COLLECTION)
      .values({
        ...line,
        id: randomUUID(),
        sort,
        [side]: amount,
        [inAccount]: roundTo(rate * amount, precision),
        referenceName: newAsset,
        referenceDetailNo: null,
      })
      .execute();
  }
  await posting().repostVoucher(tx, {
    type: JOURNAL_TYPE,
    id: entryId,
    actorId,
    deleteCancelledEntries: false,
  });
}

/**
 * `split_asset` (assets/doctype/asset/mapper.py:195), also the first step of the sale of part of a card: `quantity` is the part that is left,
 * it becomes a new card (`split_from` names the old one), and the old card keeps the rest. Every amount is scaled by the share
 * (`set_split_asset_values`). The schedules are the old schedule's rows, each scaled by the share (`update_depreciation_terms`), not planned
 * again; a row that is booked keeps its entry, and the entry now names both cards (`add_reference_in_jv_on_split`).
 *
 * Differences (accounting.md, B20-4): a booked row of the old card takes what the entry leaves it (the entry's amount less what the new
 * card took), so the card's books and its schedule agree to the unit; ERPNext scales both rows on their own and may differ by a rounding.
 */
export async function splitAsset(
  deps: SplitDeps,
  assetId: string,
  quantity: number,
  options: { readonly allowSold?: boolean } = {},
): Promise<{ readonly id: string; readonly number: string | null }> {
  const connection = deps.database();
  const { asset, precision } = await validateSplit(connection, assetId, quantity, options);
  const total = numberOf(asset.assetQuantity || 1);
  const raw = await connection.query
    .selectFrom(ASSET_FINANCE_BOOKS_COLLECTION)
    .selectAll()
    .where('documentId', '=', assetId)
    .orderBy('sort')
    .orderBy('id')
    .execute<Row>();
  const scale = (value: unknown, factor: number): number =>
    roundTo(numberOf(value) * factor, precision);
  const own = (name: string, factor: number): number => scale(asset[name], factor);
  const share = quantity / total;
  const rows = raw.map((row) => ({ values: {
    financeBook: row.financeBook ?? null,
    depreciationMethod: row.depreciationMethod,
    totalNumberOfDepreciations: row.totalNumberOfDepreciations,
    frequencyOfDepreciation: row.frequencyOfDepreciation,
    depreciationStartDate: row.depreciationStartDate ?? null,
    expectedValueAfterUsefulLife: scale(row.expectedValueAfterUsefulLife, share),
    valueAfterDepreciation: scale(row.valueAfterDepreciation, share),
    valueAdjustmentAmount: scale(row.valueAdjustmentAmount, share),
    rateOfDepreciation: row.rateOfDepreciation,
    isRateOfDepreciationEntered: Boolean(row.isRateOfDepreciationEntered),
    salvageValuePercentage: row.salvageValuePercentage,
    dailyProrataBased: Boolean(row.dailyProrataBased),
    shiftBased: Boolean(row.shiftBased),
    totalNumberOfBookedDepreciations: row.totalNumberOfBookedDepreciations,
    increaseInAssetLife: row.increaseInAssetLife,
  } }));
  const net = own('netPurchaseAmount', share);
  const created = await deps.documents().create(deps.caller, ASSET, {
    values: {
      assetName: asset.assetName,
      itemCode: asset.itemCode,
      assetType: asset.assetType,
      location: asset.location,
      costCenter: asset.costCenter,
      department: asset.department,
      custodian: asset.custodian,
      availableForUseDate: asset.availableForUseDate,
      purchaseDate: asset.purchaseDate,
      calculateDepreciation: Boolean(asset.calculateDepreciation),
      defaultFinanceBook: asset.defaultFinanceBook,
      purchaseInvoice: asset.purchaseInvoice,
      purchaseInvoiceItem: asset.purchaseInvoiceItem,
      netPurchaseAmount: net,
      purchaseAmount: net,
      additionalAssetCost: own('additionalAssetCost', share),
      openingAccumulatedDepreciation: own('openingAccumulatedDepreciation', share),
      openingNumberOfBookedDepreciations: asset.openingNumberOfBookedDepreciations,
      valueAfterDepreciation: own('valueAfterDepreciation', share),
      valueAdjustmentAmount: own('valueAdjustmentAmount', share),
      assetQuantity: quantity,
      splitFrom: assetId,
    },
    lines: { [ASSET_FINANCE_BOOKS]: rows },
  });
  const newId = String(created.id);
  try {
    await deps.documents().transition(deps.caller, ASSET, newId, 'submit');
    const keep = (total - quantity) / total;
    await connection.transaction(async (tx: DatabaseConnection) => {
      const before = await readSchedules(tx, assetId, ['active']);
      const newBooks = await tx.query
        .selectFrom(ASSET_FINANCE_BOOKS_COLLECTION)
        .selectAll()
        .where('documentId', '=', newId)
        .orderBy('sort')
        .orderBy('id')
        .execute<Row>();
      // The old card keeps the rest (`update_existing_asset_after_split`): written directly, as `refreshAsset` does, since it is submitted.
      await tx.query
        .updateTable(ASSET_COLLECTION)
        .set({
          netPurchaseAmount: own('netPurchaseAmount', keep),
          purchaseAmount: own('netPurchaseAmount', keep),
          additionalAssetCost: own('additionalAssetCost', keep),
          openingAccumulatedDepreciation: own('openingAccumulatedDepreciation', keep),
          valueAfterDepreciation: own('valueAfterDepreciation', keep),
          valueAdjustmentAmount: own('valueAdjustmentAmount', keep),
          assetQuantity: total - quantity,
        })
        .where('id', '=', assetId)
        .execute();
      for (const row of raw)
        await tx.query
          .updateTable(ASSET_FINANCE_BOOKS_COLLECTION)
          .set({
            expectedValueAfterUsefulLife: scale(row.expectedValueAfterUsefulLife, keep),
            valueAfterDepreciation: scale(row.valueAfterDepreciation, keep),
            valueAdjustmentAmount: scale(row.valueAdjustmentAmount, keep),
          })
          .where('id', '=', String(row.id))
          .execute();
      const newOpening = own('openingAccumulatedDepreciation', share);
      const oldOpening = own('openingAccumulatedDepreciation', keep);
      const notes = (updated: boolean) =>
        `This schedule was created when Asset ${text(asset.number) ?? assetId} was ${updated ? 'updated after being split' : 'split'} into new Asset ${text(created.number) ?? newId}.`;
      const shared: { entry: string; amount: number }[] = [];
      for (const schedule of before) {
        const book = raw[schedule.financeBookId - 1];
        const newRows: ScheduleRow[] = [];
        const oldRows: ScheduleRow[] = [];
        let newTotal = newOpening;
        let oldTotal = oldOpening;
        for (const row of schedule.rows) {
          const given = scale(row.depreciationAmount, share);
          // A booked row: what the entry leaves the old card is the rest of it.
          const left = row.journalEntry
            ? roundTo(numberOf(row.depreciationAmount) - given, precision)
            : scale(row.depreciationAmount, keep);
          newTotal = roundTo(newTotal + given, precision);
          oldTotal = roundTo(oldTotal + left, precision);
          newRows.push({
            ...row,
            id: undefined,
            depreciationAmount: given,
            accumulatedDepreciationAmount: newTotal,
          });
          oldRows.push({
            ...row,
            id: undefined,
            depreciationAmount: left,
            accumulatedDepreciationAmount: oldTotal,
          });
          if (row.journalEntry) shared.push({ entry: row.journalEntry, amount: given });
        }
        const newBook = newBooks[schedule.financeBookId - 1];
        const head = storedHead(schedule, notes(false));
        await insertActiveSchedule(
          tx,
          {
            ...head,
            asset: newId,
            name: `${text(created.number) ?? newId}${schedule.financeBook ? `-${schedule.financeBook}` : ''}`,
            openingAccumulatedDepreciation: newOpening,
            netPurchaseAmount: net,
            valueAfterDepreciation: numberOf(newBook?.valueAfterDepreciation ?? scale(book?.valueAfterDepreciation, share)),
            expectedValueAfterUsefulLife: numberOf(newBook?.expectedValueAfterUsefulLife ?? 0),
          },
          newRows,
        );
        await replaceActiveSchedule(tx, schedule, oldRows, notes(true));
      }
      for (const item of shared)
        await shareEntry(
          tx,
          deps.posting,
          deps.caller.userId,
          item.entry,
          assetId,
          newId,
          item.amount,
          precision,
        );
      await refreshAsset(tx, newId);
      await refreshAsset(tx, assetId);
    });
  } catch (error) {
    // The new card goes (cancelled when it was approved) and nothing else was changed: the old card's changes were in the transaction.
    // A card still in Nháp is deleted (Frappe refuses docstatus 0 to 2); an approved one is cancelled.
    await deps
      .documents()
      .transition(deps.caller, ASSET, newId, 'cancel', { reason: 'The split of the asset did not complete.' })
      .catch(() => deps.documents().remove(deps.caller, ASSET, newId))
      .catch(() => undefined);
    throw error;
  }
  return { id: newId, number: text(created.number) ?? null };
}
