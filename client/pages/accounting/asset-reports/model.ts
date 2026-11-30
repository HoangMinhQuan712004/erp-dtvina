import { companyToday } from '#lib/company-day';

/**
 * The three asset reports of ERPNext (B20-R): the shapes the server answers with (`server/accounting/reports/assets.ts`) and the
 * defaults of their filters, which live on the URL like every report's.
 */

export interface Named {
  readonly id: string | null;
  readonly name: string | null;
}

export interface RegisterRow {
  readonly asset: string | null;
  readonly number: string | null;
  readonly assetName: string | null;
  readonly assetCategory: Named | null;
  readonly status: string | null;
  readonly purchaseDate: string | null;
  readonly availableForUseDate: string | null;
  readonly netPurchaseAmount: number;
  readonly assetValue: number;
  readonly openingAccumulatedDepreciation: number;
  readonly depreciatedAmount: number;
  readonly costCenter: Named | null;
  readonly department: string | null;
  readonly vendorName: string | null;
  readonly location: Named | null;
}

export interface RegisterTotals {
  readonly netPurchaseAmount: number;
  readonly openingAccumulatedDepreciation: number;
  readonly depreciatedAmount: number;
  readonly assetValue: number;
}

export interface RegisterResult {
  readonly groupBy: '' | 'assetCategory' | 'location';
  readonly rows: readonly RegisterRow[];
  readonly total: RegisterTotals;
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
  readonly chart: {
    readonly labels: readonly string[];
    readonly assetValue: readonly number[];
    readonly depreciatedAmount: readonly number[];
  } | null;
}

export interface LedgerRow {
  readonly asset: string;
  readonly number: string | null;
  readonly assetName: string | null;
  readonly depreciationDate: string;
  readonly netPurchaseAmount: number;
  readonly openingAccumulatedDepreciation: number;
  readonly depreciationAmount: number;
  readonly accumulatedDepreciationAmount: number;
  readonly valueAfterDepreciation: number;
  readonly depreciationEntry: { readonly id: string; readonly number: string | null } | null;
  readonly assetCategory: Named | null;
  readonly costCenter: Named | null;
  readonly status: string | null;
  readonly purchaseDate: string | null;
}

export interface LedgerResult {
  readonly rows: readonly LedgerRow[];
  readonly total: { readonly depreciationAmount: number };
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
}

export const BALANCE_KEYS = [
  'valueAsOnFromDate',
  'valueOfNewPurchase',
  'valueOfSoldAsset',
  'valueOfScrappedAsset',
  'valueOfCapitalizedAsset',
  'adjustmentDuringPeriod',
  'valueAsOnToDate',
  'accumulatedDepreciationAsOnFromDate',
  'depreciationAmountDuringThePeriod',
  'depreciationEliminatedDuringThePeriod',
  'accumulatedDepreciationAsOnToDate',
  'depreciationEliminatedViaReversal',
  'netAssetValueAsOnFromDate',
  'netAssetValueAsOnToDate',
] as const;
export type BalanceKey = (typeof BALANCE_KEYS)[number];

export type BalanceFigures = Readonly<Record<BalanceKey, number>>;

export interface BalanceRow extends BalanceFigures {
  readonly key: string;
  readonly assetCategory: Named | null;
  readonly asset: string | null;
  readonly number: string | null;
  readonly assetName: string | null;
}

export interface BalancesResult {
  readonly groupBy: 'assetCategory' | 'asset';
  readonly from: string;
  readonly to: string;
  readonly dayBeforeFrom: string;
  readonly rows: readonly BalanceRow[];
  readonly total: BalanceFigures;
  readonly count: number;
  readonly page: number;
  readonly pageCount: number;
}

export const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** `date` moved by `months` whole months, the day cut back to the month's last when it does not exist (`add_months`). */
export function addMonths(date: string, months: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, last));
  return target.toISOString().slice(0, 10);
}

/** The day range the register opens with when the period is "Khoảng ngày" (`fixed_asset_register.js`: the last twelve months). */
export function yearRange(): { from: string; to: string } {
  const today = companyToday();
  return { from: addMonths(today, -12), to: today };
}

/** The range the depreciation ledger opens with (`asset_depreciation_ledger.js`: the last month). */
export function monthRange(): { from: string; to: string } {
  const today = companyToday();
  return { from: addMonths(today, -1), to: today };
}

export const ASSET_REPORT_ROUTE_NAMES = {
  register: 'accountingAssetRegister',
  ledger: 'accountingAssetDepreciationLedger',
  balances: 'accountingAssetBalances',
} as const;
