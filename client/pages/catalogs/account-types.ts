/**
 * The root type each account use belongs to, for the headings of the use's list. A use that serves more than one root
 * (tax, temporary) or has no root of its own stays under "Khác".
 */
export const ACCOUNT_TYPE_ROOTS: Readonly<Record<string, string>> = {
  accumulatedDepreciation: 'asset',
  bank: 'asset',
  capitalWorkInProgress: 'asset',
  cash: 'asset',
  currentAsset: 'asset',
  fixedAsset: 'asset',
  receivable: 'asset',
  stock: 'asset',
  stockDeliveredButNotBilled: 'asset',
  assetReceivedButNotBilled: 'liability',
  currentLiability: 'liability',
  liability: 'liability',
  payable: 'liability',
  serviceReceivedButNotBilled: 'liability',
  stockReceivedButNotBilled: 'liability',
  equity: 'equity',
  roundOffForOpening: 'equity',
  directIncome: 'income',
  incomeAccount: 'income',
  indirectIncome: 'income',
  chargeable: 'expense',
  costOfGoodsSold: 'expense',
  depreciation: 'expense',
  directExpense: 'expense',
  expenseAccount: 'expense',
  expensesIncludedInAssetValuation: 'expense',
  expensesIncludedInValuation: 'expense',
  indirectExpense: 'expense',
  roundOff: 'expense',
  stockAdjustment: 'expense',
};

/** The headings of the account uses, in the order of a chart of accounts, then "Khác". */
export const ACCOUNT_TYPE_HEADINGS = [
  'asset',
  'liability',
  'equity',
  'income',
  'expense',
  'other',
] as const;
