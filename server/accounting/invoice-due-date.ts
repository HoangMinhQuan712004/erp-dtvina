import { dueDateOf, type PaymentTermInput } from '@erp2/accounting-calc';

import type { Row } from './invoice-store.js';
import { numberOf } from './posting-math.js';
import { text } from './records.js';

/**
 * `get_due_date_from_template` (accounts/party.py:767): the latest due date the terms of a payment terms template give from
 * `base` (the bill date, else the posting date); `base` itself when no term has a way to count days.
 */
export function templateDueDate(rows: readonly Row[], base: string): string {
  let due = base;
  for (const row of rows) {
    const next = dueDateOf(
      {
        dueDateBasedOn: text(
          row.dueDateBasedOn,
        ) as PaymentTermInput['dueDateBasedOn'],
        creditDays: numberOf(row.creditDays),
        creditMonths: numberOf(row.creditMonths),
      },
      base,
    );
    if (next && next > due) due = next;
  }
  return due;
}

/** What `validate_due_date` finds wrong with a due date, as ERPNext words it (accounts/party.py:788-821). */
export type DueDateFinding =
  /** "Due Date cannot be before the posting date": always a refusal. */
  | { readonly kind: 'beforePosting' }
  /** "Due Date cannot be after <default>": a refusal, or only a note for the credit controller (`days` over). */
  | {
      readonly kind: 'beyondTerms';
      readonly allowedDate: string;
      readonly days: number;
    };

const DAY = 86_400_000;

/** The whole days from `from` to `to` (both `YYYY-MM-DD`). */
const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY,
  );

/**
 * `validate_due_date` + `validate_due_date_with_template`: `dueDate` against `basis` (the posting date, for a purchase invoice the
 * bill date when there is one) and against the latest due date its payment terms template gives. No template, no second check; a
 * template whose latest due date is the basis itself (every term is "now") does not limit anything (`default_due_date != posting_date`).
 */
export function dueDateFinding(input: {
  readonly dueDate: string;
  readonly basis: string;
  readonly templateRows: readonly Row[] | null;
}): DueDateFinding | null {
  if (input.dueDate < input.basis) return { kind: 'beforePosting' };
  if (!input.templateRows) return null;
  const allowed = templateDueDate(input.templateRows, input.basis);
  if (allowed !== input.basis && input.dueDate > allowed)
    return {
      kind: 'beyondTerms',
      allowedDate: allowed,
      days: daysBetween(allowed, input.dueDate),
    };
  return null;
}
