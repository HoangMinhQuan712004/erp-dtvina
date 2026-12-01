/**
 * The refusals of the masters ERPNext and Frappe give the catalogs (language, country, letter head, terms and conditions; the owner's
 * order of 2026-12-01). The value is the category the API answers with, as in `errors.ts`. A reason is added here, to
 * `accounting.errors.*` of the three locale files (`client/locales/catalog-masters/`), and to a test.
 */

export const MASTER_ERRORS = {
  // language.py `validate_with_regex`: the code begins and ends with a letter and holds letters, hyphens or underscores.
  ACCOUNTING_LANGUAGE_CODE: 'INVALID_ARGUMENT',
  // country.py `validate`: the code is an ISO 3166 alpha-2 code.
  ACCOUNTING_COUNTRY_CODE: 'INVALID_ARGUMENT',
  // letter_head.py `validate_disabled_and_default`.
  ACCOUNTING_LETTER_HEAD_DISABLED_DEFAULT: 'FAILED_PRECONDITION',
  // terms_and_conditions.py `validate`: one of the applicable modules, and a template that renders.
  ACCOUNTING_TERMS_NO_MODULE: 'INVALID_ARGUMENT',
  ACCOUNTING_TERMS_TEMPLATE: 'INVALID_ARGUMENT',
  // `validate_terms_and_conditions` of the selling and buying controllers.
  ACCOUNTING_TERMS_DISABLED: 'FAILED_PRECONDITION',
  ACCOUNTING_TERMS_NOT_APPLICABLE: 'FAILED_PRECONDITION',
} as const satisfies Record<string, 'INVALID_ARGUMENT' | 'FAILED_PRECONDITION'>;

export type MasterErrorReason = keyof typeof MASTER_ERRORS;
