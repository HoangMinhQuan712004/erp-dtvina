/**
 * The refusals of the report templates and the account categories (docs/design/accounting-fields/gd2-nhac-no-lap-lai-bao-cao.md 6.1 to
 * 6.3) that the document service raises when one is saved: the same reasons the report engine raises as `ReportError` when it runs a
 * template, so the client has one text for each (`accounting.errors.<reason>` in `client/locales/accounting-b16/`). The value is the
 * category the API answers with, as in `errors.ts`.
 */
export const FINANCIAL_ERRORS = {
  ACCOUNTING_ACCOUNT_CATEGORY_IN_USE: 'FAILED_PRECONDITION',
  ACCOUNTING_REPORT_TEMPLATE_CODE_INVALID: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_CODE_RESERVED: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_CODE_DUPLICATE: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_FILTER: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_FORMULA_NAME: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_CYCLE: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_UNKNOWN: 'INVALID_ARGUMENT',
  ACCOUNTING_REPORT_TEMPLATE_SOURCE_PARAMS: 'INVALID_ARGUMENT',
} as const satisfies Record<string, 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION'>;
