/** B18 words (screen part): the budget's screens, its report and the notices on a voucher; the server's field words are `accounting-b18`. */

/** The Budget screen (`accounting.budgetScreen`). */
export const budgetScreen = {
  new: 'Add budget',
  newTitle: 'New budget',
  created: 'Budget created',
  createFailed: 'The budget could not be created',
  infoTab: 'Details',
  distributionTab: 'Periods',
  cancelNote: 'Cancelling a budget stops it checking spending. The ledger does not change.',
  save: 'Save draft',
  saveApprove: 'Save and approve',
  control: 'When the budget is exceeded',
  actionAnnual: 'Annual budget exceeded',
  actionMonthly: 'Accumulated monthly budget exceeded',
  actionStop: 'Stop',
  actionWarn: 'Warn',
  actionIgnore: 'Ignore',
  groups: {
    materialRequest: 'Material request',
    purchaseOrder: 'Purchase order',
    actual: 'Actual expense',
    cumulative: 'Cumulative expense',
  },
  cumulativeNote: 'Purchase orders, material requests and actual expense together.',
  needStock: 'Needs the Stock module',
  revisionOf: 'Revision of',
  revisedTo: 'Revised as',
  openBudget: 'Open {{number}}',
  revise: 'Revise',
  reviseTitle: 'Revise this budget?',
  reviseText: 'The current budget is cancelled and a new draft is made for you to change.',
  reviseConfirm: 'Revise',
  reviseKeep: 'Keep it',
  revised: 'A draft revision was created',
  reviseFailed: 'The budget could not be revised',
  afterApprovalTitle: 'Change actions after approval',
  afterApprovalHint: 'After approval only the actions can change. To change the amount or the periods, revise the budget.',
  afterApprovalSave: 'Save actions',
  afterApprovalSaved: 'Actions saved',
  afterApprovalFailed: 'The actions could not be saved',
  distribution: {
    title: 'Budget periods',
    emptyTitle: 'No periods yet',
    emptyText: 'The periods are made when you save the budget.',
    equalNote: 'The periods are equal. Turn off "Distribute equally" to change each one.',
    manualNote: 'Change the amount or the percent of each period; the other follows.',
    start: 'From',
    end: 'To',
    amount: 'Amount',
    percent: 'Percent',
    total: 'Total',
    mismatchAmount: 'The periods add up to {{total}}; they must equal the budget amount {{budget}}.',
    mismatchPercent: 'The percents add up to {{total}}; they must equal 100.',
    unsaved: 'Changed. Save the budget to apply the periods.',
  },
};

/** The Budget against actual report (`accounting.budgetReport`). */
export const budgetReport = {
  menu: 'Budget against actual',
  title: 'Budget against actual',
  groupTitle: 'Budget',
  filters: {
    fromYear: 'From year',
    toYear: 'To year',
    period: 'Period',
    against: 'Budget against',
    values: 'Values',
    addValue: 'Add {{name}}',
    cumulative: 'Cumulative',
    cumulativeChip: 'Cumulative',
    cumulativeHint: 'Each period adds the ones before it.',
  },
  periods: {
    monthly: 'Monthly',
    quarterly: 'Quarterly',
    halfYearly: 'Half-yearly',
    yearly: 'Yearly',
  },
  columns: {
    account: 'Account',
    budget: 'Budget',
    actual: 'Actual',
    variance: 'Variance',
    total: 'Total',
  },
  label: {
    month: '{{month}}/{{year}}',
    span: 'M{{from}}-M{{to}}/{{year}}',
    spanAcross: '{{from}}/{{fromYear}}-{{to}}/{{toYear}}',
    year: 'Year {{year}}',
  },
  chart: {
    title: 'Budget and actual by period',
    budget: 'Budget',
    actual: 'Actual',
    summary: 'Bar chart of the budget and the actual of {{count}} periods, the sum of every row.',
  },
  emptyTitle: 'No budget in this range',
  emptyText: 'Choose other years or make an approved budget for these years.',
  noYears: 'No fiscal year yet',
  openLedger: 'Open the ledger of {{account}}',
};

/** The strip and the error on a voucher when a budget is exceeded (`accounting.budgetNotice`). */
export const budgetNotice = {
  warningTitle: 'This voucher goes over a budget',
  warningTitleMany: 'This voucher goes over {{count}} budgets',
  blockedTitle: 'Not approved: over budget',
  previewTitle: 'Approving would go over a budget',
  openBudget: 'Open budget {{number}}',
  open: 'Open budget',
  exceptionRole: 'The budget says Stop, but your exception role lets you approve.',
  sentence: {
    annual:
      'Budget {{number}} for account {{account}} against {{against}} {{value}} is {{limit}} for the year. This voucher goes over by {{excess}}.',
    monthly:
      'Budget {{number}} for account {{account}} against {{against}} {{value}} is {{limit}} accumulated to this month. This voucher goes over by {{excess}}.',
    cumulativeAnnual:
      'Budget {{number}} for account {{account}} against {{against}} {{value}} is {{limit}} for the year. Counting purchase orders and material requests too, this voucher goes over by {{excess}}.',
    cumulativeMonthly:
      'Budget {{number}} for account {{account}} against {{against}} {{value}} is {{limit}} accumulated to this month. Counting purchase orders and material requests too, this voucher goes over by {{excess}}.',
  },
  against: {
    costCenter: 'cost centre',
    project: 'project',
    dimension: 'dimension',
  },
};
