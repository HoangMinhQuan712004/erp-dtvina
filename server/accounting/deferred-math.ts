import {
  addDays,
  dateDiff,
  firstDayOfMonth,
  lastDayOfMonth,
} from './date-math.js';
import { roundTo, type RoundMethod } from './posting-math.js';

/**
 * The arithmetic of the deferred entries, ported line by line from ERPNext `accounts/deferred_revenue.py`: `get_booking_dates` (:149),
 * `calculate_amount` (:280) and `calculate_monthly_amount` (:225). Pure: no database, no clock, dates are `YYYY-MM-DD` text. The caller
 * reads the amount already booked (`get_already_booked_amount`) and the day the last period ended.
 */

/** What a row of an invoice says about its service (`item` of the ERPNext functions). */
export interface DeferredRowFacts {
  readonly serviceStartDate: string;
  readonly serviceEndDate: string;
  readonly serviceStopDate: string | null;
  /** `base_net_amount` and `net_amount`: the row's net amount in the company's currency and in the invoice's. */
  readonly baseNetAmount: number;
  readonly netAmount: number;
}

export interface BookingDates {
  readonly start: string;
  readonly end: string;
  /** `last_gl_entry`: the period that ends the service (its end or its stop date), which books what is left. */
  readonly last: boolean;
}

/**
 * `get_booking_dates`: the next period to book. It starts the day after `previousEnd` (the end of the last period booked) or on the
 * service start; ends at the end of that month, cut at the service end or stop date (then it is the last one) and at `postingDate`.
 * Nothing when the start is after the end. As in ERPNext the cut at `postingDate` leaves `last` as it was.
 */
export function bookingDates(
  row: DeferredRowFacts,
  postingDate: string,
  previousEnd: string | null,
): BookingDates | null {
  const start = previousEnd ? addDays(previousEnd, 1) : row.serviceStartDate;
  let end = lastDayOfMonth(start);
  let last = false;
  if (end >= row.serviceEndDate) {
    end = row.serviceEndDate;
    last = true;
  } else if (row.serviceStopDate && end >= row.serviceStopDate) {
    end = row.serviceStopDate;
    last = true;
  }
  if (end > postingDate) end = postingDate;
  return start <= end ? { start, end, last } : null;
}

/** `frappe.utils.rounded(num, 1)`: one digit, the half goes up (the half goes to the even digit only at no digit). */
export function roundedToTenth(value: number): number {
  const scaled = Number((value * 10).toFixed(8));
  const floor = Math.floor(scaled);
  const part = scaled - floor;
  const result = part === 0.5 ? floor + 1 : Math.round(scaled);
  return result / 10;
}

export interface BookedSoFar {
  /** In the company's currency and in the invoice's (`get_already_booked_amount`). */
  readonly base: number;
  readonly document: number;
}

export interface Precisions {
  readonly base: number;
  readonly document: number;
  readonly method: RoundMethod;
}

export interface BookedAmount {
  readonly base: number;
  readonly amount: number;
}

const flt = (value: number, digits: number, method: RoundMethod): number =>
  roundTo(value, digits, method);

/**
 * `calculate_amount` (the setting `Days`): the share of the net amount the period has of the service's days; the last period books what
 * is left of the row, so the rounding of the others never leaves a remainder.
 * `sameCurrency` is whether the account of the row is in the company's currency (then `amount` is `base_amount`).
 */
export function amountByDays(
  row: DeferredRowFacts,
  period: BookingDates,
  booked: BookedSoFar,
  precision: Precisions,
  sameCurrency: boolean,
): BookedAmount {
  const totalDays = dateDiff(row.serviceEndDate, row.serviceStartDate) + 1;
  const bookingDays = dateDiff(period.end, period.start) + 1;
  let base: number;
  let amount: number;
  if (!period.last) {
    base = flt(
      (row.baseNetAmount * bookingDays) / totalDays,
      precision.base,
      precision.method,
    );
    amount = sameCurrency
      ? base
      : flt(
          (row.netAmount * bookingDays) / totalDays,
          precision.document,
          precision.method,
        );
  } else {
    base = flt(
      row.baseNetAmount - booked.base,
      precision.base,
      precision.method,
    );
    amount = sameCurrency
      ? base
      : flt(
          row.netAmount - booked.document,
          precision.document,
          precision.method,
        );
  }
  return { base, amount };
}

/**
 * `calculate_monthly_amount` (the setting `Months`): one month's share of the net amount, over the months the service spans, scaled by
 * how much of a month it covers at both ends (`prorate_factor`). A period that is not a whole month takes the share of its days of that
 * month. The last period books what is left.
 */
export function amountByMonths(
  row: DeferredRowFacts,
  period: BookingDates,
  booked: BookedSoFar,
  precision: Precisions,
  sameCurrency: boolean,
): BookedAmount {
  if (period.last) {
    const base = flt(
      row.baseNetAmount - booked.base,
      precision.base,
      precision.method,
    );
    const amount = sameCurrency
      ? base
      : flt(
          row.netAmount - booked.document,
          precision.document,
          precision.method,
        );
    return { base, amount };
  }
  const [endYear, endMonth] = row.serviceEndDate.split('-').map(Number);
  const [startYear, startMonth] = row.serviceStartDate.split('-').map(Number);
  const totalMonths = (endYear - startYear) * 12 + (endMonth - startMonth) + 1;
  const prorate =
    dateDiff(row.serviceEndDate, row.serviceStartDate) /
    dateDiff(
      lastDayOfMonth(row.serviceEndDate),
      firstDayOfMonth(row.serviceStartDate),
    );
  const actualMonths = roundedToTenth(totalMonths * prorate);
  let base = flt(
    row.baseNetAmount / actualMonths,
    precision.base,
    precision.method,
  );
  if (base + booked.base > row.baseNetAmount)
    base = row.baseNetAmount - booked.base;
  let amount = base;
  if (!sameCurrency) {
    amount = flt(
      row.netAmount / actualMonths,
      precision.document,
      precision.method,
    );
    if (amount + booked.document > row.netAmount)
      amount = row.netAmount - booked.document;
  }
  if (
    firstDayOfMonth(period.start) !== period.start ||
    lastDayOfMonth(period.end) !== period.end
  ) {
    const partial =
      dateDiff(period.end, period.start) /
      dateDiff(lastDayOfMonth(period.end), firstDayOfMonth(period.start));
    base = roundedToTenth(partial) * base;
    amount = roundedToTenth(partial) * amount;
  }
  return { base, amount };
}
