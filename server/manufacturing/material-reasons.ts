/**
 * The reasons of the dots 3 and 5 with the category each answers with. They stand in a file of their own that imports nothing, because
 * `server/accounting/errors.ts` reaches `error-reasons.ts` and so these while it is still being read.
 */
export const MATERIAL_ERRORS = {
  // The work order a paper names does not exist, or is not in a state the paper may be made in
  // (material_transfer.py:345 for a return; status "Chưa bắt đầu" or "Đang làm" for the rest).
  ACCOUNTING_MFG_PAPER_WO_MISSING: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_WO_STATE: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_RETURN_STATE: 'FAILED_PRECONDITION',
  // A paper without rows, a quantity not above zero, a row whose item the work order does not use.
  ACCOUNTING_MFG_PAPER_NO_ROWS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_QTY: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_PAPER_ITEM: 'INVALID_ARGUMENT',
  ACCOUNTING_MFG_PAPER_WAREHOUSE: 'INVALID_ARGUMENT',
  // `_validate_no_excess_transfer` (material_transfer.py:488), `validate_additional_transferred_qty` (work_order.py:712), the
  // returnable quantity (material_transfer.py:359, :450).
  ACCOUNTING_MFG_PAPER_TRANSFER_EXCESS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_ADDITIONAL_EXCESS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_RETURN_EXCESS: 'FAILED_PRECONDITION',
  // Dot 5: more than the order and its allowance (status.py:268), another entry already covers the order (manufacturing.py:603),
  // an operation not done for that quantity (manufacturing.py:554), a loss that is not below the quantity made.
  ACCOUNTING_MFG_PAPER_PRODUCED_EXCESS: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_ENTRY_DUPLICATE: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_OPERATIONS_NOT_DONE: 'FAILED_PRECONDITION',
  ACCOUNTING_MFG_PAPER_LOSS: 'INVALID_ARGUMENT',
  // A consumption paper while the setting "Tiêu hao nguyên liệu" is off.
  ACCOUNTING_MFG_PAPER_CONSUMPTION_OFF: 'FAILED_PRECONDITION',
  // The operating or additional cost of an entry has no account to be booked to (bom/services/operations_cost.py:16).
  ACCOUNTING_MFG_ENTRY_OPERATING_ACCOUNT: 'FAILED_PRECONDITION',
} as const;
