import type { DatabaseConnection } from '@nocobase/db';

import { fixedAssetAccountOf, cwipAccountOf } from './asset-purchase.js';
import { readCategory } from './asset-rules.js';
import { readAsset } from './asset-schedule.js';
import { ASSET_CAPITALIZATION_ASSET_ITEMS } from './asset-adjust-names.js';
import { depreciationAccounts } from './asset-depreciation.js';
import { readCompany } from './company.js';
import { AccountingError } from './errors.js';
import { numberOf, precisionOf, roundTo } from './posting-math.js';
import type {
  DocumentAccountingDefinition,
  PostingBuildContext,
  PostingLine,
} from './posting-types.js';
import { text } from './records.js';

/**
 * The ledger lines of the three documents of B20-4. Each document is its own voucher (ERPNext posts the repair and the capitalisation the
 * same way, `make_gl_entries`; the value adjustment it posts through a journal entry it makes, which erp2 does not: the entry is the
 * voucher of the adjustment, so the person needs no journal-entry permission, accounting.md B20-4).
 */

const fail = (
  reason: ConstructorParameters<typeof AccountingError>[0],
  message: string,
  field?: string,
): never => {
  throw new AccountingError(reason, message, field);
};

/** `get_entry_for_asset_value_decrease`, `get_entry_for_asset_value_increase` (asset_value_adjustment.py:213, :225). */
export async function buildValueAdjustmentLines(
  context: PostingBuildContext,
): Promise<readonly PostingLine[]> {
  const { record, connection } = context;
  const difference = numberOf(record.differenceAmount);
  if (!difference) return [];
  const asset = await readAsset(connection, String(record.asset));
  if (!asset || !asset.assetCategory)
    return fail('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.', 'asset');
  const fixed = await fixedAssetAccountOf(connection, asset.assetCategory);
  const company = await readCompany(connection);
  const costCenter = text(record.costCenter) ?? company.depreciationCostCenter;
  const remarks = `Revaluation Entry against ${asset.number ?? asset.id} worth ${difference}`;
  const common = {
    costCenter,
    financeBook: text(record.financeBook),
    remarks,
  };
  const amount = Math.abs(difference);
  const account = String(record.differenceAccount);
  return difference < 0
    ? [
        { account: fixed, credit: amount, creditInAccountCurrency: amount, againstVoucherType: 'asset', againstVoucher: asset.id, ...common },
        { account, debit: amount, debitInAccountCurrency: amount, ...common },
      ]
    : [
        { account: fixed, debit: amount, debitInAccountCurrency: amount, againstVoucherType: 'asset', againstVoucher: asset.id, ...common },
        { account, credit: amount, creditInAccountCurrency: amount, ...common },
      ];
}

export const VALUE_ADJUSTMENT_ACCOUNTING: DocumentAccountingDefinition = {
  postingDate: 'date',
  build: buildValueAdjustmentLines,
};

/**
 * `AssetRepairGLComposer._get_gl_entries_for_repair_cost` (asset_repair/services/gl_composer.py:35): when the cost is added to the cost
 * of the card, each invoice row credits the expense account of the invoice and the card's fixed-asset account is debited with the whole
 * repair cost, dated the completion day. A repair that does not capitalise posts nothing: the cost is in the purchase invoice already.
 * (The consumed stock items are the Kho phase's.)
 */
export async function buildRepairLines(
  context: PostingBuildContext,
): Promise<readonly PostingLine[]> {
  const { record, connection } = context;
  if (!record.capitalizeRepairCost) return [];
  const cost = numberOf(record.repairCost);
  if (cost <= 0) return [];
  const asset = await readAsset(connection, String(record.asset));
  if (!asset?.assetCategory)
    return fail('ACCOUNTING_ASSET_NOT_FOUND', 'The asset does not exist.', 'asset');
  const fixed = await fixedAssetAccountOf(connection, asset.assetCategory);
  const costCenter = text(record.costCenter);
  const project = text(record.project);
  const remarks = text(record.description) ?? 'Accounting Entry for Asset Repair';
  const out: PostingLine[] = [];
  for (const row of context.lines.invoices ?? [])
    out.push({
      account: String(row.expenseAccount),
      credit: numberOf(row.repairCost),
      creditInAccountCurrency: numberOf(row.repairCost),
      costCenter,
      project,
      remarks,
    });
  out.push({
    account: fixed,
    debit: cost,
    debitInAccountCurrency: cost,
    againstVoucherType: 'asset',
    againstVoucher: asset.id,
    costCenter,
    project,
    remarks,
  });
  return out;
}

export const REPAIR_ACCOUNTING: DocumentAccountingDefinition = {
  postingDate: 'postingDate',
  build: buildRepairLines,
};

/** `get_target_account` (asset_capitalization.py:465): the capital work in progress of the target's category when it keeps one, else its fixed-asset account. */
export async function capitalizationTargetAccount(
  tx: DatabaseConnection,
  targetAsset: string,
): Promise<{ account: string; cwip: boolean }> {
  const asset = await readAsset(tx, targetAsset);
  const categoryId = asset?.assetCategory;
  if (!asset || !categoryId)
    return fail('ACCOUNTING_ASSET_NOT_FOUND', 'The target asset does not exist.', 'targetAsset');
  const category = await readCategory(tx, categoryId);
  const fixed = await fixedAssetAccountOf(tx, categoryId);
  // `get_target_account` (asset_capitalization.py:465): a category with capital work in progress needs its account (it is an error to have none).
  if (category?.enableCwipAccounting)
    return { account: await cwipAccountOf(tx, categoryId), cwip: true };
  return { account: fixed, cwip: false };
}

/**
 * `AssetCapitalizationGLComposer.compose` (asset_capitalization/services/gl_composer.py:31): each consumed card that is not a composite
 * component credits its fixed-asset account with its cost and debits its accumulated depreciation with what it lost (the part of the value
 * that ERPNext's disposal entry would book as profit or loss is nil, as the selling amount is the value left); each service credits its
 * expense account; the target account is debited with the net of those (`_get_gl_entries_for_target_item`).
 */
export async function buildCapitalizationLines(
  context: PostingBuildContext,
): Promise<readonly PostingLine[]> {
  const { record, connection } = context;
  const company = await readCompany(connection);
  const precision = precisionOf(company.defaultCurrency);
  const target = await capitalizationTargetAccount(connection, String(record.targetAsset));
  const remarks = 'Accounting Entry for Asset';
  const out: PostingLine[] = [];
  let net = 0;
  for (const item of context.lines[ASSET_CAPITALIZATION_ASSET_ITEMS] ?? []) {
    const asset = await readAsset(connection, String(item.asset));
    if (!asset || asset.assetType === 'compositeComponent') continue;
    const gross = numberOf(item.assetGrossValue);
    const value = numberOf(item.assetValue);
    const lost = roundTo(gross - value, precision);
    const costCenter = text(item.costCenter) ?? text(record.costCenter);
    const line = { costCenter, project: text(item.project) ?? text(record.project), financeBook: text(item.financeBook) ?? text(record.financeBook), remarks };
    const fixed = text(item.fixedAssetAccount) ?? (await fixedAssetAccountOf(connection, asset.assetCategory ?? ''));
    out.push({ account: fixed, credit: gross, creditInAccountCurrency: gross, voucherDetailNo: text(item.id), ...line });
    net += gross;
    if (lost) {
      const accounts = await depreciationAccounts(connection, asset);
      out.push({ account: accounts.credit, debit: lost, debitInAccountCurrency: lost, voucherDetailNo: text(item.id), ...line });
      net -= lost;
    }
  }
  for (const item of context.lines.serviceItems ?? []) {
    const amount = numberOf(item.amount);
    out.push({
      account: String(item.expenseAccount),
      credit: amount,
      creditInAccountCurrency: amount,
      costCenter: text(item.costCenter) ?? text(record.costCenter),
      project: text(record.project),
      voucherDetailNo: text(item.id),
      remarks,
    });
    net += amount;
  }
  net = roundTo(net, precision);
  if (net)
    out.push({
      account: target.account,
      debit: net,
      debitInAccountCurrency: net,
      againstVoucherType: 'asset',
      againstVoucher: String(record.targetAsset),
      costCenter: text(record.costCenter),
      project: text(record.project),
      remarks,
    });
  return out;
}

export const CAPITALIZATION_ACCOUNTING: DocumentAccountingDefinition = {
  postingDate: 'postingDate',
  build: buildCapitalizationLines,
};
