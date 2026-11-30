import type { DatabaseConnection } from '@nocobase/db';

import type { DocumentCaller, DocumentService } from '../documents/service.js';
import {
  ASSET,
  ASSET_COLLECTION,
  ASSET_FINANCE_BOOKS,
  ASSET_FINANCE_BOOKS_COLLECTION,
} from './asset-types.js';
import { readSchedules, refreshAsset, rescheduleDepreciation } from './asset-schedule.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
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
): Promise<{ asset: Row; precision: number }> {
  const asset = await tx.query
    .selectFrom(ASSET_COLLECTION)
    .selectAll()
    .where('id', '=', assetId)
    .executeTakeFirst<Row>();
  if (!asset) return fail('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.');
  if (
    asset.status !== 'approved' ||
    ['sold', 'scrapped', 'capitalized'].includes(text(asset.assetStatus) ?? '')
  )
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
  const booked = (await readSchedules(tx, assetId, ['active'])).some((schedule) =>
    schedule.rows.some((item) => item.journalEntry),
  );
  if (booked)
    fail(
      'ACCOUNTING_ASSET_SPLIT_BOOKED',
      'An asset with booked depreciation entries cannot be split yet.',
    );
  const company = await readCompany(tx);
  return { asset, precision: precisionOf(company.defaultCurrency) };
}

/**
 * `split_asset` (assets/doctype/asset/mapper.py:195), the first step of the sale of part of a card: `quantity` is the part that is left,
 * it becomes a new card (`split_from` names the old one), and the old card keeps the rest. Every amount is scaled by the share
 * (`set_split_asset_values`); the schedules of both are planned again from the scaled books.
 */
export async function splitAsset(
  deps: {
    readonly database: () => DatabaseConnection;
    readonly documents: () => DocumentService;
    readonly caller: DocumentCaller;
  },
  assetId: string,
  quantity: number,
): Promise<{ readonly id: string; readonly number: string | null }> {
  const connection = deps.database();
  const { asset, precision } = await validateSplit(connection, assetId, quantity);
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
    // The old card keeps the rest (`update_existing_asset_after_split`): written directly, as `refreshAsset` does, since it is submitted.
    const keep = (total - quantity) / total;
    await connection.transaction(async (tx: DatabaseConnection) => {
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
      await rescheduleDepreciation(
        tx,
        assetId,
        `This schedule was created when Asset ${text(asset.number) ?? assetId} was updated after being split into new Asset ${text(created.number) ?? newId}.`,
      );
      await refreshAsset(tx, assetId);
    });
  } catch (error) {
    await deps
      .documents()
      .remove(deps.caller, ASSET, newId)
      .catch(() => undefined);
    throw error;
  }
  return { id: newId, number: text(created.number) ?? null };
}
