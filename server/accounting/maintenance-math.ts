import { addDays, addMonths } from './date-math.js';

/**
 * Asset maintenance, the date arithmetic: `calculate_next_due_date` of ERPNext's `asset_maintenance.py`, line for line. Dates are
 * `YYYY-MM-DD` texts, which compare as dates.
 */

/** asset_maintenance_task.json `periodicity` (the empty choice is a task with no schedule; the field is required). */
export const PERIODICITIES = [
  'daily',
  'weekly',
  'monthly',
  'quarterly',
  'halfYearly',
  'yearly',
  'twoYearly',
  'threeYearly',
] as const;
export type Periodicity = (typeof PERIODICITIES)[number];

/** The step of each periodicity: days, or months (a year is twelve of them, as `add_years` clamps the day the same way). */
const STEPS: Readonly<
  Record<Periodicity, { readonly days?: number; readonly months?: number }>
> = {
  daily: { days: 1 },
  weekly: { days: 7 },
  monthly: { months: 1 },
  quarterly: { months: 3 },
  halfYearly: { months: 6 },
  yearly: { months: 12 },
  twoYearly: { months: 24 },
  threeYearly: { months: 36 },
};

/**
 * `calculate_next_due_date(periodicity, start_date, end_date, last_completion_date, next_due_date)`: the day after one period from the
 * start, or from the last completion when that is later; empty when the end date has been reached or the next date would pass it.
 * `today` stands for `frappe.utils.now()`, which the source takes as the start when neither date is given.
 */
export function calculateNextDueDate(input: {
  readonly periodicity: string;
  readonly startDate?: string | null;
  readonly endDate?: string | null;
  readonly lastCompletionDate?: string | null;
  readonly nextDueDate?: string | null;
  readonly today: string;
}): string | null {
  let start = input.startDate || null;
  const last = input.lastCompletionDate || null;
  const end = input.endDate || null;
  let next = input.nextDueDate || null;
  if (!start && !last) start = input.today;
  if (last && ((start && last > start) || !start)) start = last;
  const step = STEPS[input.periodicity as Periodicity];
  if (step && start)
    next = step.days
      ? addDays(start, step.days)
      : addMonths(start, step.months ?? 0);
  if (
    end &&
    ((start && start >= end) ||
      (last && last >= end) ||
      (next && next > end))
  )
    next = null;
  return next;
}
