import { CRM_ERRORS } from './dtvina/keys.js';
import { QUALITY_KEYS } from './dtvina/quality/keys.js';

/**
 * The refusals of this project's own papers, joined to `ACCOUNTING_ERRORS` (`server/accounting/errors.ts`) with the category
 * the API answers with. Their words are in `client/project/dtvina/locales/`, under `docs.errors`.
 */
export const DTV_ERRORS = {
  /** A voucher the server wrote for a slip was cancelled by itself. */
  ACCOUNTING_DTV_HIDDEN_VOUCHER: 'FAILED_PRECONDITION',
  /** The last slip of an order would leave a debt that differs from the order by more than rounding. */
  ACCOUNTING_DTV_NOT_ROUNDING: 'FAILED_PRECONDITION',
  ACCOUNTING_DTV_ROUND_OFF_ACCOUNT: 'FAILED_PRECONDITION',
  /** A slip is cancelled while the settings keep the money allocated to a voucher where it is. */
  ACCOUNTING_DTV_SLIP_PAID: 'FAILED_PRECONDITION',
  /** The item has a VAT template of its own, and none says the VAT of the line. */
  ACCOUNTING_DTV_NO_VAT_TEMPLATE: 'INVALID_ARGUMENT',
  /** A person typed the reference number the server marks its own stock entries with. */
  ACCOUNTING_DTV_REFERENCE_RESERVED: 'INVALID_ARGUMENT',
  /** A stock entry behind a slip is copied or amended as if it were a paper of its own. */
  ACCOUNTING_DTV_HIDDEN_COPY: 'FAILED_PRECONDITION',
  /** Output is written on a work order that is not in work. */
  ACCOUNTING_DTV_OUTPUT_CLOSED: 'FAILED_PRECONDITION',
  /** More is written at an operation than it still has to make. */
  ACCOUNTING_DTV_OUTPUT_LEFT: 'FAILED_PRECONDITION',
  /** More is written at an operation than the one before it handed on. */
  ACCOUNTING_DTV_OUTPUT_BEFORE: 'FAILED_PRECONDITION',
  /** Nothing was issued to the work order, and an operation after the first is written. */
  ACCOUNTING_DTV_OUTPUT_NO_MATERIAL: 'FAILED_PRECONDITION',
  /** More is written at an operation after the first than the material issued is enough for. */
  ACCOUNTING_DTV_OUTPUT_MATERIAL: 'FAILED_PRECONDITION',
  /** Finished goods are taken in of a work order nothing was issued to. */
  ACCOUNTING_DTV_ENTRY_NO_MATERIAL: 'FAILED_PRECONDITION',
  /** More material is issued than the warehouse holds, and a purchase order brings the rest. */
  ACCOUNTING_DTV_ISSUE_WAITS: 'FAILED_PRECONDITION',
  /** The same, and the purchase is past its day. */
  ACCOUNTING_DTV_ISSUE_LATE: 'FAILED_PRECONDITION',
  /** One person or team is written at two places at once. */
  ACCOUNTING_DTV_OUTPUT_OVERLAP: 'FAILED_PRECONDITION',
  ...CRM_ERRORS,
  ...QUALITY_KEYS.errors,
} as const;
