/**
 * The fixed lists of the chart of accounts, in ERPNext's words (accounts/doctype/account/account.json and
 * chart_of_accounts_importer.py). A stored value is the camelCase key of the ERPNext name (`Cost of Goods Sold` is
 * `costOfGoodsSold`), which the framework's choice fields need (`^[A-Za-z][A-Za-z0-9_]*$`); a chart file and the importer
 * template use the ERPNext names, and `fromErpnext` / `toErpnext` change between the two.
 */

/** `Cost of Goods Sold` → `costOfGoodsSold`, `Round Off for Opening` → `roundOffForOpening`. */
export const camelKey = (name: string): string =>
  name
    .split(/\s+/u)
    .map((word, index) =>
      index === 0
        ? word.charAt(0).toLowerCase() + word.slice(1)
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join('');

/** account.json, `root_type`. */
export const ROOT_TYPE_NAMES = [
  'Asset',
  'Liability',
  'Income',
  'Expense',
  'Equity',
] as const;
/** account.json, `report_type`. */
export const REPORT_TYPE_NAMES = ['Balance Sheet', 'Profit and Loss'] as const;
/** account.json, `account_type`, in the file's order. */
export const ACCOUNT_TYPE_NAMES = [
  'Accumulated Depreciation',
  'Asset Received But Not Billed',
  'Bank',
  'Cash',
  'Chargeable',
  'Capital Work in Progress',
  'Cost of Goods Sold',
  'Current Asset',
  'Current Liability',
  'Depreciation',
  'Direct Expense',
  'Direct Income',
  'Equity',
  'Expense Account',
  'Expenses Included In Asset Valuation',
  'Expenses Included In Valuation',
  'Fixed Asset',
  'Income Account',
  'Indirect Expense',
  'Indirect Income',
  'Liability',
  'Payable',
  'Receivable',
  'Round Off',
  'Round Off for Opening',
  'Stock',
  'Stock Adjustment',
  'Stock Received But Not Billed',
  'Stock Delivered But Not Billed',
  'Service Received But Not Billed',
  'Tax',
  'Temporary',
] as const;
/** account.json, `freeze_account` and `balance_must_be`. */
export const FREEZE_NAMES = ['No', 'Yes'] as const;
export const BALANCE_NAMES = ['Debit', 'Credit'] as const;

export const ROOT_TYPES = ROOT_TYPE_NAMES.map(camelKey);
export const REPORT_TYPES = REPORT_TYPE_NAMES.map(camelKey);
export const ACCOUNT_TYPES = ACCOUNT_TYPE_NAMES.map(camelKey);

const ALL_NAMES = [
  ...ROOT_TYPE_NAMES,
  ...REPORT_TYPE_NAMES,
  ...ACCOUNT_TYPE_NAMES,
];

/** A name from a chart file or the importer's template as the stored key; `undefined` when it is not a known name. */
export function fromErpnext(
  name: string | null | undefined,
  names: readonly string[],
): string | undefined {
  const wanted = (name ?? '').trim().toLowerCase();
  if (!wanted) return undefined;
  const found = names.find((item) => item.toLowerCase() === wanted);
  return found ? camelKey(found) : undefined;
}

/** A stored key as ERPNext's name (the importer's template and an exported chart). */
export function toErpnext(key: string | null | undefined): string | undefined {
  return ALL_NAMES.find((name) => camelKey(name) === key);
}

/**
 * account.py 196 to 200: no report type is set, it follows the root type (balance sheet for asset, liability and
 * equity, profit and loss for the rest).
 */
export function reportTypeOf(rootType: string): string {
  return ['asset', 'liability', 'equity'].includes(rootType)
    ? 'balanceSheet'
    : 'profitAndLoss';
}

/**
 * account.py 130 to 142: these account types belong to a group only; a child may not carry the type its parent carries.
 */
export const PARENT_ONLY_ACCOUNT_TYPES: readonly string[] = [
  'Direct Income',
  'Indirect Income',
  'Current Asset',
  'Current Liability',
  'Direct Expense',
  'Indirect Expense',
].map(camelKey);

/** chart_of_accounts_importer.py `get_root_types`: the five roots a chart must have. */
export const REQUIRED_ROOT_TYPES = ROOT_TYPE_NAMES.map(camelKey);

/**
 * chart_of_accounts_importer.py `get_mandatory_account_types`: the account types a chart must hold, with the root type
 * each belongs to. ERPNext's list also has Stock Adjustment; erp2 drops it: Circular 99 has no account for a stock count
 * difference, a loss on stock is booked straight to the cost of goods sold (account 632, point 1.d), and that account already
 * carries the Cost of Goods Sold type, one type to an account.
 */
export const MANDATORY_ACCOUNT_TYPES: readonly {
  readonly accountType: string;
  readonly rootType: string;
}[] = [
  { accountType: 'Cost of Goods Sold', rootType: 'Expense' },
  { accountType: 'Depreciation', rootType: 'Expense' },
  { accountType: 'Fixed Asset', rootType: 'Asset' },
  { accountType: 'Payable', rootType: 'Liability' },
  { accountType: 'Receivable', rootType: 'Asset' },
  { accountType: 'Bank', rootType: 'Asset' },
  { accountType: 'Cash', rootType: 'Asset' },
  { accountType: 'Stock', rootType: 'Asset' },
].map((item) => ({
  accountType: camelKey(item.accountType),
  rootType: camelKey(item.rootType),
}));

/** chart_of_accounts_importer.py `get_mandatory_group_accounts`: the blank template's group accounts. */
export const MANDATORY_GROUP_ACCOUNT_TYPES: readonly string[] = [
  'Bank',
  'Cash',
  'Stock',
].map(camelKey);

/** The `Company` columns that hold an account, ERPNext's `get_company_default_account_fields` (account.py 801 to 825). */
export const COMPANY_ACCOUNT_FIELDS: readonly string[] = [
  'defaultBankAccount',
  'defaultCashAccount',
  'defaultReceivableAccount',
  'defaultPayableAccount',
  'defaultIncomeAccount',
  'writeOffAccount',
  'bankChargesAccount',
  'defaultDiscountAccount',
  // The settlement discount a supplier gives (515); `defaultDiscountAccount` is the one given to customers (635).
  'purchaseDiscountAccount',
  'roundOffAccount',
  'roundOffForOpening',
  // company.json `default_expense_account`, the account an invoice's expense line takes when the item names none; stage 1 by
  // the owner's decision (accounting-plan.md, log of B2). The loader fills it from the chart's defaults file (number 632 in
  // the Circular 99 chart, ERPNext finds it by account type `Cost of Goods Sold`, company.py 745 to 760).
  'defaultExpenseAccount',
  // company.py 420 to 441: the two advance accounts are held to the company's currency too.
  'defaultAdvanceReceivedAccount',
  'defaultAdvancePaidAccount',
  // B17 (company.json): the gain and the loss of an exchange booked when a payment settles an invoice in another currency, the one account
  // ERPNext books both to (`exchange_gain_loss_account`, the fallback), and the account the period-end revaluation books to.
  'exchangeGainLossAccount',
  'exchangeGainAccount',
  'exchangeLossAccount',
  'unrealizedExchangeGainLossAccount',
  // B19 (company.json): where an invoice row that is deferred books its amount until the job moves it (3387 and 242 of Circular 99).
  'defaultDeferredRevenueAccount',
  'defaultDeferredExpenseAccount',
  // B20-1 (company.json): the accounts of the fixed assets. The two disposal accounts are ours: ERPNext books the net gain or loss to one
  // `disposal_account`, TT99 asks for 811 (the remaining value) and 711 (the proceeds) apart (gd3-tai-san.md, decision 1 of the coordinator).
  'accumulatedDepreciationAccount',
  'depreciationExpenseAccount',
  'capitalWorkInProgressAccount',
  'assetReceivedButNotBilled',
  'disposalGainAccount',
  'disposalLossAccount',
  // Imported goods (docs/design/nhap-khau.md, 6.1): what the taxes of the customs declaration post to.
  'importDutyAccount',
  'importExciseAccount',
  'importEnvironmentTaxAccount',
  'importVatAccount',
  'importVatDeductibleAccount',
  'importVatAssetAccount',
  // K1a (company.json): the stock accounts. `defaultInventoryAccount` is the last stop of the lookup of a warehouse's account
  // (156 in both charts), `stockAdjustmentAccount` the counter account of a stock revaluation or count (632), and
  // `stockReceivedButNotBilled` the account of goods received and not yet invoiced (K4; no default in the charts' files).
  'defaultInventoryAccount',
  'stockAdjustmentAccount',
  'stockReceivedButNotBilled',
];

/**
 * company.py 745 to 760: the defaults found by the account's `account_type` after a chart is loaded (the ones of the
 * first stage; the asset, stock and cost-of-goods columns are added with their phases).
 */
export const DEFAULT_ACCOUNT_BY_TYPE: Readonly<Record<string, string>> = {
  defaultCashAccount: camelKey('Cash'),
  defaultBankAccount: camelKey('Bank'),
  roundOffAccount: camelKey('Round Off'),
  defaultReceivableAccount: camelKey('Receivable'),
  defaultPayableAccount: camelKey('Payable'),
};

/**
 * The columns ERPNext finds by an account's English name (company.py 779 to 855: `Sales` / `Sales Account` for the
 * income account, `Write Off`, `Bank Charges`). erp2 takes their account numbers from the chart's defaults file instead
 * (`<chart>.defaults.json`), since the names are Vietnamese: the one place the two differ. The file may name any column of
 * `COMPANY_ACCOUNT_FIELDS`; a key that is not one of them is reported and left alone.
 */
export const DEFAULT_ACCOUNT_BY_FILE: readonly string[] = [
  'defaultIncomeAccount',
  'writeOffAccount',
  'bankChargesAccount',
  'purchaseDiscountAccount',
  'exchangeGainAccount',
  'exchangeLossAccount',
  'unrealizedExchangeGainLossAccount',
  'defaultDeferredRevenueAccount',
  'defaultDeferredExpenseAccount',
  'accumulatedDepreciationAccount',
  'depreciationExpenseAccount',
  'capitalWorkInProgressAccount',
  'assetReceivedButNotBilled',
  'disposalGainAccount',
  'disposalLossAccount',
  'importDutyAccount',
  'importExciseAccount',
  'importEnvironmentTaxAccount',
  'importVatAccount',
  'importVatDeductibleAccount',
  'importVatAssetAccount',
  'defaultInventoryAccount',
  'stockAdjustmentAccount',
];

/** snake_case ERPNext fieldname → the camelCase column (`write_off_account` → `writeOffAccount`). */
export const camelField = (name: string): string =>
  name.replace(/_([a-z0-9])/gu, (_, letter: string) => letter.toUpperCase());
