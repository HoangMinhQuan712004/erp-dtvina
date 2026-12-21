/**
 * The reasons of the dot 4 with the category each answers with. They stand in a file of their own that imports nothing, because
 * `server/accounting/errors.ts` reaches `error-reasons.ts` and so these while it is still being read.
 */
export const JOB_CARD_ERRORS = {
  // The work order or its operation row is missing; the work order is closed or stopped (`validate_work_order`, `validate_job_card`).
  ACCOUNTING_MFG_JOB_CARD_WO_MISSING: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_JOB_CARD_OPERATION: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_JOB_CARD_WO_CLOSED: 'FAILED_PRECONDITION',
  // A time log with the end before the start; an employee working twice at the same time (`validate_employee_time_overlap`).
  ACCOUNTING_MFG_JOB_CARD_TIME: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_JOB_CARD_OVERLAP: 'FAILED_PRECONDITION',
  // Pending quantity above what is left, quantity of the cards above the order's (`validate_pending_qty`, `validate_job_card_qty`).
  ACCOUNTING_MFG_JOB_CARD_PENDING: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_JOB_CARD_QTY: 'FAILED_PRECONDITION',
  // At the approval: no time log, a paused card, the quantities not adding up (`validate_time_logs_present`, `validate_not_on_hold`,
  // `validate_completed_qty_matches_for_quantity`).
  ACCOUNTING_MFG_JOB_CARD_NO_TIME_LOGS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_JOB_CARD_PAUSED: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_JOB_CARD_NOT_ADDING_UP: 'FAILED_PRECONDITION',
  // The order of the operations (`validate_previous_operation`, `validate_input_from_previous_operations`, `validate_later_operations`).
  ACCOUNTING_MFG_JOB_CARD_PREVIOUS_NOT_DONE: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_JOB_CARD_MORE_THAN_PREVIOUS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_JOB_CARD_LATER_OPERATIONS: 'FAILED_PRECONDITION',
  // The operation would be made more than the order and its allowance (`validate_operation_overproduction`).
  ACCOUNTING_MFG_JOB_CARD_OVERPRODUCTION: 'FAILED_PRECONDITION',
  // Cancelling a card the finished goods already count (`validate_produced_quantity`).
  ACCOUNTING_MFG_JOB_CARD_HAS_ENTRIES: 'FAILED_PRECONDITION',
} as const;
