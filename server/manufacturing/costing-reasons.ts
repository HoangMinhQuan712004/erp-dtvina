/**
 * The reasons of the dot 6 with the category each answers with. They stand in a file of their own that imports nothing, because
 * `server/accounting/errors.ts` reaches `error-reasons.ts` and so these while it is still being read.
 */
export const COSTING_ERRORS = {
  // The period is missing, or its end is before its start; the ending work in progress is outside 0 to 100 %.
  ACCOUNTING_MFG_COSTING_PERIOD: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_COSTING_ENDING: 'INVALID_ARGUMENT',
  // Another approved costing already covers a day of the period (and the same cost centre): the cost would be taken twice.
  ACCOUNTING_MFG_COSTING_OVERLAP: 'FAILED_PRECONDITION',
  // Nothing to cost in the period; labour or overhead to share with neither hours nor quantity to share it by; an account is missing.
  ACCOUNTING_MFG_COSTING_NO_LINES: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_COSTING_NO_BASIS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_COSTING_ACCOUNT: 'FAILED_PRECONDITION',
  // The costing is changed or run after it left draft.
  ACCOUNTING_MFG_COSTING_NOT_DRAFT: 'FAILED_PRECONDITION',
  // A paper of a period that an approved costing covers is cancelled: the costing would be left reading what is no longer there.
  ACCOUNTING_MFG_COSTING_PERIOD_COSTED: 'FAILED_PRECONDITION',
} as const;
