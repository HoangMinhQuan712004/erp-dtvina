/** B16 part 1 words (server part): account categories and the financial report templates; see `vi-VN.ts`. */

export const errors = {
  ACCOUNTING_NOTE_FORM:
    'This note form does not belong to the set of statements the chosen fiscal year is reported in (micro enterprise: B09-DNSN; not a going concern: B09-DNNKLT; otherwise B09-DNN), or the company does not keep its books under Circular 133.',
  ACCOUNTING_NOTE_LOCKED:
    'The fiscal year and the form of a note that has been made cannot be changed.',
  ACCOUNTING_NOTE_FINAL: 'The note is final. Reopen it before changing it.',
  ACCOUNTING_NOTE_STALE:
    'Someone else has changed the note. Reload it and change it again.',
  ACCOUNTING_NOTE_CELL:
    'This cell cannot be typed, or the figure is not valid.',
  ACCOUNTING_ACCOUNT_CATEGORY_IN_USE:
    'This category is used by an account or a template row. Change them first.',
  ACCOUNTING_REPORT_TEMPLATE_CODE_INVALID:
    'The reference code may only have letters, digits and underscores, and cannot start with a digit.',
  ACCOUNTING_REPORT_TEMPLATE_CODE_RESERVED:
    'This reference code is a name of the formula language. Choose another.',
  ACCOUNTING_REPORT_TEMPLATE_CODE_DUPLICATE:
    'The reference code is used by another row of this template.',
  ACCOUNTING_REPORT_TEMPLATE_REQUIRED:
    'This row needs a value in the field named.',
  ACCOUNTING_REPORT_TEMPLATE_FILTER:
    'The account filter of this row cannot be read.',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA: 'The formula of this row cannot be read.',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA_NAME:
    'The formula names a row that does not exist in this template.',
  ACCOUNTING_REPORT_TEMPLATE_CYCLE:
    'The formulas refer to each other in a circle.',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_UNKNOWN:
    'The custom source of this row is not registered.',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_PARAMS:
    'The parameters of the custom source are not valid.',
  ACCOUNTING_REPORT_TEMPLATE_NOT_FOUND: 'The report template was not found.',
  ACCOUNTING_REPORT_TEMPLATE_DISABLED: 'The report template is switched off.',
  ACCOUNTING_REPORT_TEMPLATE_DIVIDE_BY_ZERO:
    'A formula divides by zero. Check the row named.',
  ACCOUNTING_REPORT_RUN_NOT_FOUND: 'The report run was not found.',
  ACCOUNTING_REPORT_UNASSIGNED_ACCOUNTS:
    'Some accounts with balances have no TT99 category. Assign them in Accounts settings.',
};

export const catalogTypes = {
  accountCategory: 'Account category',
  financialReportTemplate: 'Financial report template',
};

/** `accounting.fields` of the account catalog. */
export const accountFields = {
  accountCategory: 'Account category',
};

/** `accounting.financialReport`: the fields, options and lines of the two catalogs. */
export const financialReport = {
  fields: {
    description: 'Description',
    rootType: 'Root type',
    reportType: 'Report type',
    columnLayout: 'Column layout',
    compareDefault: 'Compare with',
    negativeStyle: 'Negative numbers',
    rows: 'Rows',
    referenceCode: 'Reference code',
    displayName: 'Display name',
    indentationLevel: 'Indent level',
    dataSource: 'Data source',
    balanceType: 'Balance type',
    boldText: 'Bold',
    italicText: 'Italic',
    hiddenCalculation: 'Hidden calculation',
    hideWhenEmpty: 'Hide when empty',
    reverseSign: 'Reverse sign',
    calculationFormula: 'Formula',
    includeInCharts: 'Show in charts',
    color: 'Colour',
    fieldtype: 'Value type',
    advancedFiltering: 'Advanced filtering',
  },
  options: {
    rootType: {
      asset: 'Asset',
      liability: 'Liability',
      equity: 'Equity',
      income: 'Income',
      expense: 'Expense',
    },
    reportType: {
      profitAndLoss: 'Profit and Loss',
      balanceSheet: 'Balance Sheet',
      cashFlow: 'Cash Flow',
      customFinancialStatement: 'Custom financial statement',
    },
    columnLayout: {
      period: 'By period',
      asAt: 'As at a date',
    },
    compareDefault: {
      none: 'None',
      openingOfYear: 'Opening of the year',
      priorYear: 'Same period last year',
      previousPeriod: 'Previous period',
    },
    negativeStyle: {
      minus: '-1,000',
      parentheses: '(1,000)',
    },
    dataSource: {
      accountData: 'Account data',
      calculatedAmount: 'Calculated amount',
      customSource: 'Custom source',
      blankLine: 'Blank line',
      columnBreak: 'Column break',
      sectionBreak: 'Section break',
    },
    balanceType: {
      openingBalance: 'Opening balance',
      closingBalance: 'Closing balance',
      periodMovement: 'Period movement',
    },
    fieldtype: {
      currency: 'Currency',
      float: 'Number',
      int: 'Integer',
      percent: 'Percent',
    },
  },
  lines: {
    rows: 'Rows',
  },
};
