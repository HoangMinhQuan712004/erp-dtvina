import type { DatabaseConnection } from '@nocobase/db';

import { readCompany } from './company.js';
import {
  amountByDays,
  amountByMonths,
  bookingDates,
  type DeferredRowFacts,
} from './deferred-math.js';
import { precisionOf, roundTo, type RoundMethod } from './posting-math.js';
import { readSettings } from './settings.js';

/**
 * The periods a deferred row has still to book, for the schedule tab (U-B19): what the next runs will book if nothing changes, worked
 * out with the same `bookingDates` and amount functions the run uses (`deferred-booking.ts`), from the day after the last period booked
 * to the service's end (or stop) date. Read-only; the amounts of the periods already booked are the markers', never recomputed here.
 */
export interface PlannedPeriod {
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly amount: number;
}

export interface PlanInput {
  readonly facts: DeferredRowFacts;
  /** The end of the last period booked (the markers' latest `periodEnd`), if any. */
  readonly bookedUntil: string | null;
  /** Booked so far, in the company's currency. */
  readonly booked: number;
}

export interface PlanSettings {
  readonly basedOn: 'days' | 'months';
  readonly precision: number;
  readonly method: RoundMethod;
}

/** The pure part: the periods from `bookedUntil` to the end of the service. The cap of 1200 periods is the run's own guard. */
export function planPeriods(
  input: PlanInput,
  settings: PlanSettings,
): PlannedPeriod[] {
  const precisions = {
    base: settings.precision,
    document: settings.precision,
    method: settings.method,
  };
  const end = input.facts.serviceStopDate ?? input.facts.serviceEndDate;
  const horizon =
    end < input.facts.serviceEndDate ? end : input.facts.serviceEndDate;
  const out: PlannedPeriod[] = [];
  let cursor = input.bookedUntil;
  let booked = input.booked;
  for (let guard = 0; guard < 1200; guard += 1) {
    const period = bookingDates(input.facts, horizon, cursor);
    if (!period) break;
    const money =
      settings.basedOn === 'months'
        ? amountByMonths(
            input.facts,
            period,
            { base: booked, document: booked },
            precisions,
            true,
          )
        : amountByDays(
            input.facts,
            period,
            { base: booked, document: booked },
            precisions,
            true,
          );
    const amount = roundTo(money.base, settings.precision, settings.method);
    cursor = period.end;
    if (amount) {
      out.push({
        periodStart: period.start,
        periodEnd: period.end,
        amount,
      });
      booked += amount;
    }
    if (period.last) break;
  }
  return out;
}

/** The accounting settings and the company's precision the plan needs. */
export async function planSettings(
  tx: DatabaseConnection,
): Promise<PlanSettings> {
  const settings = await readSettings(tx);
  const company = await readCompany(tx);
  return {
    basedOn:
      settings.bookDeferredEntriesBasedOn === 'months' ? 'months' : 'days',
    precision: precisionOf(company.defaultCurrency),
    method: settings.roundingMethod,
  };
}
