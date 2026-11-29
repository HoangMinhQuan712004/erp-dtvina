/**
 * The refusals of the tax category and the tax rule (docs/design/accounting-fields/gd2-so-ky-chieu.md 4; ERPNext `tax_rule.py`,
 * `sales_taxes_and_charges_template.py`). The value is the category the API answers with, as in `errors.ts`. A reason is added
 * here, to `accounting.errors.*` of the three locale files (`client/locales/accounting-tax/`), and to a test.
 */

type Category = 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION';

export const TAX_ERRORS = {
  // `title` is the key of a tax category (autoname `field:title`).
  ACCOUNTING_TAX_CATEGORY_NAME_TAKEN: 'INVALID_ARGUMENT',
  // tax_rule.py validate_tax_template ("Tax Template is mandatory."), validate_from_to_dates, validate_filters.
  ACCOUNTING_TAX_RULE_TEMPLATE_REQUIRED: 'INVALID_ARGUMENT',
  ACCOUNTING_TAX_RULE_DATES: 'INVALID_ARGUMENT',
  ACCOUNTING_TAX_RULE_CONFLICT: 'FAILED_PRECONDITION',
  // sales_taxes_and_charges_template.py validate_for_tax_category: one template of each tax category.
  ACCOUNTING_TAX_TEMPLATE_CATEGORY_USED: 'FAILED_PRECONDITION',
  // The `taxTemplate` route: the party is not a record, the party type is not one erp2 has.
  ACCOUNTING_TAX_PARTY_NOT_FOUND: 'INVALID_ARGUMENT',
} as const satisfies Record<string, Category>;
