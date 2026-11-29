/** Ngân sách (budget.json, B18): a limit on what an account spends at a cost centre, a project or a dimension, checked when a voucher posts. */
export const BUDGET_KEY = 'budget';
export const BUDGET_PATH = '/budgets';

/** `budgetAgainst` and the cell that holds its value (the value of `costCenter` is in `costCenter`, of `dimension3` in `dimension3`). */
export const AGAINST_CELLS = [
  'costCenter',
  'project',
  'dimension1',
  'dimension2',
  'dimension3',
  'dimension4',
  'dimension5',
] as const;

/** The cells the server takes: the others (`budgetStartDate`, `budgetEndDate`, `budgetDistributionTotal`, `revisionOf`) are its own. */
export const BUDGET_WRITTEN = [
  'budgetAgainst',
  ...AGAINST_CELLS,
  'account',
  'budgetAmount',
  'distributeEqually',
  'fromFiscalYear',
  'toFiscalYear',
  'distributionFrequency',
  'applicableOnMaterialRequest',
  'actionIfAnnualBudgetExceededOnMr',
  'actionIfAccumulatedMonthlyBudgetExceededOnMr',
  'applicableOnPurchaseOrder',
  'actionIfAnnualBudgetExceededOnPo',
  'actionIfAccumulatedMonthlyBudgetExceededOnPo',
  'applicableOnBookingActualExpenses',
  'actionIfAnnualBudgetExceeded',
  'actionIfAccumulatedMonthlyBudgetExceeded',
  'applicableOnCumulativeExpense',
  'actionIfAnnualExceededOnCumulativeExpense',
  'actionIfAccumulatedMonthlyExceededOnCumulativeExpense',
] as const;

/** The six actions budget.json lets be changed once the budget is approved (`allow_on_submit`). */
export const AFTER_APPROVAL_ACTIONS = [
  'actionIfAnnualBudgetExceededOnMr',
  'actionIfAccumulatedMonthlyBudgetExceededOnMr',
  'actionIfAnnualBudgetExceededOnPo',
  'actionIfAccumulatedMonthlyBudgetExceededOnPo',
  'actionIfAnnualBudgetExceeded',
  'actionIfAccumulatedMonthlyBudgetExceeded',
] as const;

/** The four groups of the control section, as budget.json lays them out: a flag and its two actions. */
export interface ActionGroup {
  readonly key: 'materialRequest' | 'purchaseOrder' | 'actual' | 'cumulative';
  readonly flag: string;
  readonly annual: string;
  readonly monthly: string;
  /** The two documents of the group do not exist in erp2 yet (Kho): the flag is locked with its reason. */
  readonly needsStock: boolean;
}

export const ACTION_GROUPS: readonly ActionGroup[] = [
  {
    key: 'materialRequest',
    flag: 'applicableOnMaterialRequest',
    annual: 'actionIfAnnualBudgetExceededOnMr',
    monthly: 'actionIfAccumulatedMonthlyBudgetExceededOnMr',
    needsStock: true,
  },
  {
    key: 'purchaseOrder',
    flag: 'applicableOnPurchaseOrder',
    annual: 'actionIfAnnualBudgetExceededOnPo',
    monthly: 'actionIfAccumulatedMonthlyBudgetExceededOnPo',
    needsStock: true,
  },
  {
    key: 'actual',
    flag: 'applicableOnBookingActualExpenses',
    annual: 'actionIfAnnualBudgetExceeded',
    monthly: 'actionIfAccumulatedMonthlyBudgetExceeded',
    needsStock: false,
  },
  {
    key: 'cumulative',
    flag: 'applicableOnCumulativeExpense',
    annual: 'actionIfAnnualExceededOnCumulativeExpense',
    monthly: 'actionIfAccumulatedMonthlyExceededOnCumulativeExpense',
    needsStock: false,
  },
];

/** The cells a revision cannot change (`read_only_depends_on: doc.revision_of` in budget.json). */
export const REVISION_LOCKED = [
  'budgetAgainst',
  ...AGAINST_CELLS,
  'account',
  'fromFiscalYear',
  'toFiscalYear',
  'distributionFrequency',
] as const;

/** One period of the distribution as the tab holds it. */
export interface PeriodRow {
  readonly key: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly amount: string;
  readonly percent: string;
}

/** `flt(value, 2)`. */
export const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/** The number a typed amount holds ("1.250,5" has been turned into "1250.5" by the input); 0 for nothing. */
export const num = (text: string | undefined): number => {
  const value = Number(text ?? '');
  return Number.isFinite(value) ? value : 0;
};

/** budget.js `amount`: the percent follows (`flt(amount / budget_amount * 100, 2)`). */
export function percentOf(amount: string, budget: string): string {
  const total = num(budget);
  return total ? String(round2((num(amount) / total) * 100)) : '';
}

/** budget.js `percent`: the amount follows (`flt(percent / 100 * budget_amount, 2)`). */
export function amountOf(percent: string, budget: string): string {
  return String(round2((num(percent) / 100) * num(budget)));
}

/**
 * `validate_distribution_totals` (budget.py): the periods must add up to the budget amount and to 100 per cent, within 0,10 after
 * rounding to two digits. Which cell is wrong: `amount` or `percent`. Nothing when the periods are made by the server (equally).
 */
export function distributionProblems(
  rows: readonly PeriodRow[],
  budget: string,
): { readonly amount?: number; readonly percent?: number } {
  if (!rows.length) return {};
  const amount = rows.reduce((sum, row) => sum + num(row.amount), 0);
  const percent = rows.reduce((sum, row) => sum + num(row.percent), 0);
  return {
    ...(round2(Math.abs(amount - num(budget))) > 0.1 ? { amount: round2(amount) } : {}),
    ...(round2(Math.abs(percent - 100)) > 0.1 ? { percent: round2(percent) } : {}),
  };
}
