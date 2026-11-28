import { AccountingError } from './errors.js';
import type { GuardContext, PostingGuards } from './posting-types.js';
import { NO_GUARDS } from './posting-types.js';

/**
 * The frozen date of the books: `check_freezing_date` (accounts/services/gl_validator.py:99), which `make_gl_entries` calls with
 * the posting date (general_ledger.py:398) and `make_reverse_gl_entries` with the date of the reversal (:691), so a cancel is
 * stopped too. Nobody may write an entry dated on or before the company's `accounts_frozen_till_date`, except a person holding
 * the company's `role_allowed_for_frozen_entries`. Being an administrator is no way round it (the ERPNext comment: "Administrator
 * has all the roles ... hence stop admin to bypass"): erp2's administrators hold only the roles they are given, so the only test
 * is whether the person holds that role (`context.bypassFrozen`, read by the gate before the step's transaction).
 *
 * ERPNext checks nowhere else: saving a draft is not stopped (the closed accounting period is, `validate_accounting_period_on_doc_save`,
 * but that is phase 2), so neither is it here.
 */

/** The cell the refusal names: the field of the type that holds the posting date, `postingDate` in every type of stage 1. */
export type PostingDateField = (type: string) => string;

export function frozenDateError(
  context: Pick<GuardContext, 'cancelling' | 'type'>,
  frozenTill: string,
  date: string,
  field: string,
): AccountingError {
  return new AccountingError(
    context.cancelling ? 'ACCOUNTING_FROZEN_CANCEL' : 'ACCOUNTING_FROZEN_POSTING',
    context.cancelling
      ? `You are not authorized to cancel entries dated on or before ${frozenTill}; the entries to write are dated ${date}.`
      : `You are not authorized to add or update entries dated on or before ${frozenTill}; the voucher is dated ${date}.`,
    field,
    { frozenTillDate: frozenTill, postingDate: date },
  );
}

/** Whether `date` falls in the frozen period for this person; both are `YYYY-MM-DD`, so the comparison is on the text. */
export function isFrozen(context: GuardContext, date: string): string | null {
  const till = context.company.accountsFrozenTillDate;
  if (!till || context.bypassFrozen) return null;
  return date <= till ? till : null;
}

/** The posting guards of B8 that exist so far (the frozen date); the other steps stay as `NO_GUARDS` left them. */
export function createFrozenGuards(
  fieldOf: PostingDateField,
  base: PostingGuards = NO_GUARDS,
): PostingGuards {
  return {
    ...base,
    validateFrozenDate: (context, postingDate) => {
      const till = isFrozen(context, postingDate);
      if (till)
        throw frozenDateError(context, till, postingDate, fieldOf(context.type));
    },
  };
}
