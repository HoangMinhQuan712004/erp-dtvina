/**
 * The value adjustment, the repair and the capitalisation of an asset (U-B20-3; asset_value_adjustment.json/.js, asset_repair.json/.js,
 * asset_capitalization.json/.js and the buttons of asset.js). Names, the cells a person writes and the rules the forms follow, with no
 * component in it so the tests can read them.
 */
export const VALUE_ADJUSTMENT_KEY = 'assetValueAdjustment';
export const VALUE_ADJUSTMENT_PATH = '/asset-value-adjustments';
export const REPAIR_KEY = 'assetRepair';
export const REPAIR_PATH = '/asset-repairs';
export const REPAIR_INVOICES = 'invoices';
export const CAPITALIZATION_KEY = 'assetCapitalization';
export const CAPITALIZATION_PATH = '/asset-capitalizations';
export const CAPITALIZATION_ASSETS = 'assetItems';
export const CAPITALIZATION_SERVICES = 'serviceItems';

/** The cells a person writes; the figures the server works out (`differenceAmount`, `totalRepairCost`, the totals) are left out. */
export const VALUE_ADJUSTMENT_WRITTEN = [
  'asset',
  'financeBook',
  'date',
  'newAssetValue',
  'costCenter',
  'differenceAccount',
] as const;
export const REPAIR_WRITTEN = [
  'asset',
  'repairStatus',
  'failureDate',
  'completionDate',
  'description',
  'actionsPerformed',
  'capitalizeRepairCost',
  'increaseInAssetLife',
  'costCenter',
  'project',
] as const;
export const REPAIR_INVOICE_WRITTEN = [
  'purchaseInvoice',
  'expenseAccount',
  'repairCost',
] as const;
export const CAPITALIZATION_WRITTEN = [
  'targetAsset',
  'postingDate',
  'financeBook',
  'costCenter',
  'project',
] as const;
export const CAPITALIZATION_ASSET_WRITTEN = [
  'asset',
  'financeBook',
  'costCenter',
  'project',
] as const;
export const CAPITALIZATION_SERVICE_WRITTEN = [
  'itemCode',
  'expenseAccount',
  'qty',
  'uom',
  'rate',
  'costCenter',
] as const;

/** The statuses a card can be adjusted or repaired in (asset.js `refresh`: the buttons of "Create" and "Actions"). */
const ADJUSTABLE = ['submitted', 'partiallyDepreciated'] as const;
const REPAIRABLE = [
  'submitted',
  'partiallyDepreciated',
  'fullyDepreciated',
] as const;

/** The buttons of the card for this adjustment, by its state (asset.js `refresh`). */
export function adjustButtons(card: {
  readonly approved: boolean;
  readonly assetStatus: string;
  readonly canAdjust: boolean;
  readonly canRepair: boolean;
}): { readonly adjust: boolean; readonly repair: boolean } {
  if (!card.approved) return { adjust: false, repair: false };
  return {
    adjust:
      card.canAdjust &&
      (ADJUSTABLE as readonly string[]).includes(card.assetStatus),
    repair:
      card.canRepair &&
      (REPAIRABLE as readonly string[]).includes(card.assetStatus),
  };
}

/** Whether a draft composite card shows "Vốn hoá tài sản" (asset.js `refresh`: a composite card of a draft with no active capitalisation). */
export const needsCapitalization = (
  card: {
    readonly approved: boolean;
    readonly draft: boolean;
    readonly assetType: string;
  },
  hasActiveCapitalization: boolean | undefined,
): boolean =>
  card.draft &&
  !card.approved &&
  card.assetType === 'compositeAsset' &&
  hasActiveCapitalization === false;

const number = (value: string | undefined): number => {
  const parsed = Number((value ?? '').replace(/,/gu, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};
const cents = (value: number): number => Math.round(value * 1e6) / 1e6;
/** A number as the form holds it: plain digits, no grouping. */
export const plainNumber = (value: number): string => String(cents(value));

/** asset_value_adjustment.py: the difference is the new value less the current one; empty until the new value is typed. */
export function differenceOf(current: string, next: string): string {
  if (!next.trim()) return '';
  return plainNumber(number(next) - number(current));
}

/** asset_repair.js `set_downtime`: the hours between the failure and the completion, only for a completed repair; else nothing. */
export function downtimeOf(values: Readonly<Record<string, string>>): string {
  if (values.repairStatus !== 'completed') return '';
  const from = new Date(values.failureDate ?? '').getTime();
  const to = new Date(values.completionDate ?? '').getTime();
  if (Number.isNaN(from) || Number.isNaN(to)) return '';
  return (Math.round(((to - from) / 3_600_000) * 100) / 100).toFixed(2);
}

/** The cells of a repair and when they show (asset_repair.json `depends_on`, `mandatory_depends_on`). */
export function repairRules(
  values: Readonly<Record<string, string>>,
  card: { readonly saved: boolean; readonly fullyDepreciated: boolean },
  invoiceTotal: number,
): {
  readonly completionShown: boolean;
  readonly completionRequired: boolean;
  /** `eval:!doc.__islocal`: only a saved repair offers to capitalise its cost. */
  readonly capitalizeShown: boolean;
  /** asset_repair.js `refresh`: a fully depreciated card cannot take more cost. */
  readonly capitalizeLocked: boolean;
  readonly lifeShown: boolean;
  /** `mandatory_depends_on` of the invoices: a completed repair with a cost needs its invoices. */
  readonly invoicesRequired: boolean;
} {
  const completed = values.repairStatus === 'completed';
  return {
    completionShown: completed,
    completionRequired: completed,
    capitalizeShown: card.saved,
    capitalizeLocked: card.fullyDepreciated,
    lifeShown: values.capitalizeRepairCost === 'true',
    invoicesRequired: completed && invoiceTotal > 0,
  };
}

/** What "Hoàn thành" does to the draft (asset_repair.js `repair_status`): the completion date is "now" when it has none. */
export function completeRepair(
  values: Readonly<Record<string, string>>,
  now: string,
): Record<string, string> {
  return {
    repairStatus: 'completed',
    completionDate: values.completionDate || now,
  };
}

/** asset_capitalization.js `calculate_totals`: the assets, the services and their sum (the stock part is the Kho's, not made). */
export function capitalizationTotals(
  assets: readonly { readonly values: Readonly<Record<string, string>> }[],
  services: readonly { readonly values: Readonly<Record<string, string>> }[],
): { assets: number; services: number; total: number } {
  const assetsTotal = cents(
    assets.reduce((sum, row) => sum + number(row.values.assetValue), 0),
  );
  const servicesTotal = cents(
    services.reduce((sum, row) => sum + serviceAmount(row.values), 0),
  );
  return {
    assets: assetsTotal,
    services: servicesTotal,
    total: cents(assetsTotal + servicesTotal),
  };
}

/** A service row's amount: the quantity times the rate. */
export const serviceAmount = (
  values: Readonly<Record<string, string>>,
): number => cents(number(values.qty) * number(values.rate));
