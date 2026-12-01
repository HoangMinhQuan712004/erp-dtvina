/**
 * The refusals of B11: the accounting dimension, the filter on its values, the cost centre allocation and the project
 * (docs/design/accounting-fields/gd2-so-ky-chieu.md 2 and 3). The value is the category the API answers with, as in `errors.ts`.
 * A reason is added here, to `accounting.errors.*` of the three locale files (`client/locales/accounting-dimension/`), and to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

export const DIMENSION_ERRORS = {
  // accounting_dimension.py validate_doctype, validate_document_type_change, validate_dimension_defaults.
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE: 'INVALID_ARGUMENT',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_USED: 'FAILED_PRECONDITION',
  ACCOUNTING_DIMENSION_DOCUMENT_TYPE_LOCKED: 'FAILED_PRECONDITION',
  ACCOUNTING_DIMENSION_DEFAULTS_ONE: 'INVALID_ARGUMENT',
  ACCOUNTING_DIMENSION_DEFAULT_VALUE: 'INVALID_ARGUMENT',
  ACCOUNTING_DIMENSION_OFFSETTING_ACCOUNT_REQUIRED: 'INVALID_ARGUMENT',
  // The column a dimension adds is named by the server once (`set_fieldname_and_label`) and a name no column can take is refused.
  ACCOUNTING_DIMENSION_FIELDNAME_LOCKED: 'FAILED_PRECONDITION',
  ACCOUNTING_DIMENSION_FIELDNAME_CONFLICT: 'INVALID_ARGUMENT',
  // erp2's own: the delete that would orphan ledger rows (2.6 item 6).
  ACCOUNTING_DIMENSION_IN_USE: 'FAILED_PRECONDITION',
  ACCOUNTING_DIMENSION_FORBIDDEN: 'FAILED_PRECONDITION',
  // The Link check Frappe makes on every dimension cell: the value is a record of the dimension's catalog.
  ACCOUNTING_DIMENSION_VALUE_UNKNOWN: 'INVALID_ARGUMENT',
  // accounting_dimension_filter.py validate.
  ACCOUNTING_DIMENSION_FILTER_DIMENSION: 'INVALID_ARGUMENT',
  ACCOUNTING_DIMENSION_FILTER_ACCOUNT_USED: 'FAILED_PRECONDITION',
  // gl_entry.py validate_dimensions_for_pl_and_bs and gl_validator.validate_allowed_dimensions.
  ACCOUNTING_DIMENSION_REQUIRED_PL: 'FAILED_PRECONDITION',
  ACCOUNTING_DIMENSION_REQUIRED_BS: 'FAILED_PRECONDITION',
  ACCOUNTING_DIMENSION_MANDATORY_ACCOUNT: 'FAILED_PRECONDITION',
  ACCOUNTING_DIMENSION_VALUE_NOT_ALLOWED: 'FAILED_PRECONDITION',
  // cost_center_allocation.py validate.
  ACCOUNTING_CCA_PERCENTAGE: 'INVALID_ARGUMENT',
  ACCOUNTING_CCA_PERCENTAGE_TOTAL: 'INVALID_ARGUMENT',
  ACCOUNTING_CCA_VALID_FROM: 'FAILED_PRECONDITION',
  ACCOUNTING_CCA_DUPLICATE: 'FAILED_PRECONDITION',
  ACCOUNTING_CCA_COST_CENTER_GROUP: 'INVALID_ARGUMENT',
  ACCOUNTING_CCA_COST_CENTER_DISABLED: 'INVALID_ARGUMENT',
  ACCOUNTING_CCA_MAIN_IN_CHILDREN: 'INVALID_ARGUMENT',
  ACCOUNTING_CCA_MAIN_IS_CHILD: 'FAILED_PRECONDITION',
  ACCOUNTING_CCA_CHILD_IS_MAIN: 'FAILED_PRECONDITION',
  ACCOUNTING_CCA_FORBIDDEN: 'FAILED_PRECONDITION',
  // The project catalog: the dates, and the customer ERPNext checks on a sales invoice (`validate_project_customer`).
  ACCOUNTING_PROJECT_DATES: 'INVALID_ARGUMENT',
} as const satisfies Record<string, Category>;
