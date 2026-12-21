import { randomUUID } from 'node:crypto';

import type { DatabaseConnection } from '@nocobase/db';

import {
  assetRules,
  defaultBooks,
  readAssetItem,
  readCategory,
} from '../accounting/asset-rules.js';
import {
  activateSchedules,
  refreshAsset,
  syncDraftSchedules,
} from '../accounting/asset-schedule.js';
import {
  ASSET_COLLECTION,
  ASSET_FINANCE_BOOKS,
  ASSET_FINANCE_BOOKS_COLLECTION,
} from '../accounting/asset-types.js';
import { AccountingError } from '../accounting/errors.js';
import { companyToday } from '../accounting/company-today.js';
import { dateText, flag, text } from '../accounting/records.js';

type Row = Record<string, unknown>;

/**
 * "Khai nguyên giá" (docs/design/tai-san-khong-ke-toan.md, 7): a card that was approved while Kế toán was off has no cost. Once Kế
 * toán is on, the person declares it as ERPNext's existing asset is entered (`asset.py:298,523-535`): the cost, the depreciation
 * already booked before, and the day depreciation starts. Nothing is booked (the opening balance goes in through Kế toán's own
 * opening entry, like any asset that already exists) and no period before the start day is depreciated. Once only: the card
 * must have no cost, and a declared card is locked as ERPNext locks an approved one.
 */
export interface DeclareCostInput {
  readonly netPurchaseAmount: number;
  readonly openingAccumulatedDepreciation: number;
  readonly openingNumberOfBookedDepreciations: number;
  /** When false the card is kept as a record with a cost and no depreciation. */
  readonly calculateDepreciation: boolean;
  /** The first day of depreciation; today when absent. */
  readonly depreciationStartDate?: string | undefined;
  readonly costCenter?: string | undefined;
}

const refuse = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

export async function declareCost(
  tx: DatabaseConnection,
  assetId: string,
  input: DeclareCostInput,
): Promise<void> {
  const card = await tx.query
    .selectFrom(ASSET_COLLECTION)
    .selectAll()
    .where('id', '=', assetId)
    .executeTakeFirst<Row>();
  if (!card)
    return refuse('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.');
  if (
    card.status !== 'approved' ||
    card.assetStatus !== 'submitted' ||
    Number(card.netPurchaseAmount ?? 0) !== 0 ||
    text(card.purchaseInvoice) ||
    // K57d: a card a goods receipt made has the cost of its receipt line.
    text(card.purchaseReceipt)
  )
    refuse(
      'ACCOUNTING_ASSET_DECLARE_NOT_ALLOWED',
      'Only an approved card that has no cost yet can be given one, once.',
    );
  if (!(input.netPurchaseAmount > 0))
    refuse(
      'ACCOUNTING_ASSET_NET_AMOUNT_REQUIRED',
      'Net Purchase Amount is mandatory.',
      'netPurchaseAmount',
    );
  const start = input.depreciationStartDate ?? companyToday();
  const purchase = dateText(card.purchaseDate);
  if (purchase && start < purchase)
    refuse(
      'ACCOUNTING_ASSET_BOOK_START_BEFORE_PURCHASE',
      'The depreciation start date cannot be before the purchase date.',
      'depreciationStartDate',
    );
  const item = await readAssetItem(tx, String(card.itemCode));
  const category = item?.assetCategory
    ? await readCategory(tx, item.assetCategory)
    : undefined;
  if (!category)
    return refuse(
      'ACCOUNTING_ASSET_CATEGORY_MISSING',
      'The item has no asset category.',
      'itemCode',
    );
  // The rules a draft card goes through run on the new figures: they check the category's accounts, the dates and the
  // opening depreciation, work the rate and the salvage value out and fill the books' rows.
  const rows = input.calculateDepreciation
    ? defaultBooks(category, input.netPurchaseAmount, start).map((row) => ({
        ...row,
        depreciationStartDate: start,
      }))
    : [];
  const values: Row = {
    assetType: 'existingAsset',
    calculateDepreciation: input.calculateDepreciation,
    netPurchaseAmount: input.netPurchaseAmount,
    openingAccumulatedDepreciation: input.openingAccumulatedDepreciation,
    openingNumberOfBookedDepreciations:
      input.openingNumberOfBookedDepreciations,
    ...(input.costCenter ? { costCenter: input.costCenter } : {}),
  };
  let written: Row[] = [];
  const rules = assetRules();
  await rules.lines?.(
    { tx, type: undefined as never, caller: undefined as never, prepared: undefined },
    {
      id: assetId,
      before: { ...card, status: 'draft' },
      values,
      lines: { [ASSET_FINANCE_BOOKS]: rows },
      replaceLines: (_key: string, next: readonly Row[]) => {
        written = [...next];
      },
    },
  );
  await tx.query
    .updateTable(ASSET_COLLECTION)
    .set({
      ...values,
      // The card stays approved: only the figures and the books change.
      status: 'approved',
      assetStatus: 'submitted',
      updatedAt: new Date(),
    })
    .where('id', '=', assetId)
    .execute();
  await tx.query
    .deleteFrom(ASSET_FINANCE_BOOKS_COLLECTION)
    .where('documentId', '=', assetId)
    .execute();
  let sort = 0;
  for (const row of written) {
    sort += 1;
    await tx.query
      .insertInto(ASSET_FINANCE_BOOKS_COLLECTION)
      .values({ id: randomUUID(), documentId: assetId, sort, ...row })
      .execute();
  }
  if (flag(values.calculateDepreciation)) {
    await syncDraftSchedules(tx, assetId);
    await activateSchedules(tx, assetId);
  }
  await refreshAsset(tx, assetId);
}
