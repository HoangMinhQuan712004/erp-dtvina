/**
 * The dates a payment term sets, ported from accounts/services/payment_schedule.py 454 to 476 (`get_due_date`,
 * `get_discount_date`) and accounts/party.py 767 to 784 (the due date of an invoice is the latest of its terms'). Dates are
 * `YYYY-MM-DD` text, computed in UTC so the server's zone never shifts a day. The invoice's schedule (B6) calls these.
 */

export interface TermDates {
  readonly dueDateBasedOn?: string | null;
  readonly creditDays?: number | null;
  readonly creditMonths?: number | null;
  readonly discountValidityBasedOn?: string | null;
  readonly discountValidity?: number | null;
}

const parse = (date: string): Date => {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};
const text = (date: Date): string => date.toISOString().slice(0, 10);

/** `add_days`. */
export function addDays(date: string, days: number): string {
  const result = parse(date);
  result.setUTCDate(result.getUTCDate() + days);
  return text(result);
}

/** `get_last_day`. */
export function lastDayOfMonth(date: string): string {
  const start = parse(date);
  return text(
    new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)),
  );
}

/** `add_months` followed by `get_last_day`: the end of the month `months` after the date's month. */
function endOfMonthAfter(date: string, months: number): string {
  const start = parse(date);
  return text(
    new Date(
      Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months + 1, 0),
    ),
  );
}

function dateBy(
  basedOn: string | null | undefined,
  count: number | null | undefined,
  months: number | null | undefined,
  date: string,
): string | null {
  const n = Math.trunc(Number(count ?? 0)) || 0;
  switch (basedOn) {
    case 'daysAfterInvoiceDate':
      return addDays(date, n);
    case 'daysAfterEndOfInvoiceMonth':
      return addDays(lastDayOfMonth(date), n);
    case 'monthsAfterEndOfInvoiceMonth':
      return endOfMonthAfter(date, Math.trunc(Number(months ?? 0)) || 0);
    default:
      return null;
  }
}

/** payment_schedule.py 454 to 464. `date` is the bill date, else the posting date. */
export function dueDateOf(term: TermDates, date: string): string | null {
  return dateBy(term.dueDateBasedOn, term.creditDays, term.creditMonths, date);
}

/** payment_schedule.py 466 to 476: the last day the discount holds; its count is `discountValidity` for days and months. */
export function discountDateOf(term: TermDates, date: string): string | null {
  return dateBy(
    term.discountValidityBasedOn,
    term.discountValidity,
    term.discountValidity,
    date,
  );
}

/** accounts/party.py 767 to 784: the invoice is due when its last term is. */
export function latestDueDate(
  terms: readonly TermDates[],
  date: string,
): string | null {
  let latest: string | null = null;
  for (const term of terms) {
    const due = dueDateOf(term, date);
    if (due && (!latest || due > latest)) latest = due;
  }
  return latest;
}
