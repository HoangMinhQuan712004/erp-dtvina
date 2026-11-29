import { amountOf } from './lines-spec.js';

/**
 * What choosing the voucher of a line's reference does to the line (`journal_entry.js`, `reference_name`, and
 * `get_outstanding` of `journal_entry.py`). The page asks the server for the outstanding amount, then this writes it in.
 */

/** The types the choice offers. Orders are not made yet, so a line cannot name one. */
export const REFERENCE_CHOICES: readonly string[] = [
  'salesInvoice',
  'purchaseInvoice',
  'journalEntry',
  'paymentEntry',
];

export interface ReferenceOutstanding {
  readonly side: 'debit' | 'credit';
  readonly amount: number;
  readonly partyType?: 'customer' | 'supplier';
  readonly party?: string | null;
  readonly dueDate?: string | null;
}

/**
 * ERPNext asks only when the line does not yet hold the amount the voucher would put there: a purchase invoice when the line
 * has no Nợ, a sales invoice when it has no Có, a journal entry when it has neither.
 */
export function asksOutstanding(
  values: Readonly<Record<string, string>>,
): boolean {
  if (!values.referenceName) return false;
  const debit = amountOf(values.debitInAccountCurrency);
  const credit = amountOf(values.creditInAccountCurrency);
  switch (values.referenceType) {
    case 'purchaseInvoice':
      return debit === 0;
    case 'salesInvoice':
      return credit === 0;
    case 'journalEntry':
      return credit === 0 && debit === 0;
    default:
      return false;
  }
}

/** The line with what the voucher owes written in: the side it goes on, the party and the due date. */
export function withOutstanding(
  values: Readonly<Record<string, string>>,
  found: ReferenceOutstanding,
): Record<string, string> {
  const next: Record<string, string> = {
    ...values,
    debitInAccountCurrency: '',
    creditInAccountCurrency: '',
  };
  next[
    found.side === 'debit'
      ? 'debitInAccountCurrency'
      : 'creditInAccountCurrency'
  ] = String(found.amount);
  if (found.partyType) next.partyType = found.partyType;
  if (found.party) next.party = found.party;
  if (found.dueDate) next.referenceDueDate = found.dueDate;
  return next;
}

/** A new type means the old voucher no longer fits: the name and the due date taken from it are cleared. */
export function withReferenceType(
  values: Readonly<Record<string, string>>,
  type: string,
): Record<string, string> {
  if ((values.referenceType ?? '') === type) return { ...values };
  return { ...values, referenceType: type, referenceName: '', referenceDueDate: '' };
}
