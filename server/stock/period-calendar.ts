import type { Knex } from 'knex';

import { dateText } from '../accounting/records.js';
import { stockError } from './errors.js';

/**
 * The periods the price of a company is closed over (Loại công ty, đợt 3; docs/design/loai-cong-ty-plan.md 3.4, k7 B2 and B4): a month
 * `YYYY-MM`, a quarter `YYYY-Qn` or a year `YYYY`. A quarter and a year follow the fiscal year of the company (Luật Kế toán Điều 12:
 * "bắt đầu từ đầu ngày 01 tháng đầu quý"), not the calendar: with a fiscal year that starts on 01/04/2026, `2026` is 01/04/2026 to 31/03/2027
 * and `2026-Q1` is April to June 2026. The label carries the calendar year the fiscal year starts in. With no fiscal year the calendar year
 * is the fiscal year. Half a year is not a period (Điều 12 has none). Everything here is pure: the rows are read by `readPeriodSetup`.
 */
export const PERIOD_KINDS = ['month', 'quarter', 'year'] as const;
export type PeriodKind = (typeof PERIOD_KINDS)[number];

export interface PeriodBounds {
  readonly period: string;
  readonly start: string;
  readonly end: string;
  readonly nextStart: string;
}

/** A fiscal year of the company, `YYYY-MM-DD` both ends. */
export interface FiscalSpan {
  readonly start: string;
  readonly end: string;
}
export interface PeriodCalendar {
  readonly spans: readonly FiscalSpan[];
}
/** No fiscal year known: the calendar year is the fiscal year. */
export const CALENDAR_YEARS: PeriodCalendar = { spans: [] };

const FORMATS: Record<PeriodKind, RegExp> = {
  month: /^\d{4}-(0[1-9]|1[0-2])$/u,
  quarter: /^\d{4}-Q[1-4]$/u,
  year: /^\d{4}$/u,
};

export function isPeriodKind(value: unknown): value is PeriodKind {
  return (PERIOD_KINDS as readonly unknown[]).includes(value);
}

/** The kind a label is written as, or `null` when it is none of the three. */
export function kindOfPeriod(period: string): PeriodKind | null {
  return PERIOD_KINDS.find((kind) => FORMATS[kind].test(period)) ?? null;
}

const pad = (value: number): string => String(value).padStart(2, '0');
const dayText = (value: Date): string => value.toISOString().slice(0, 10);
const parts = (day: string): [number, number, number] => [
  Number(day.slice(0, 4)),
  Number(day.slice(5, 7)),
  Number(day.slice(8, 10)),
];
const addDays = (day: string, count: number): string => {
  const [year, month, date] = parts(day);
  return dayText(new Date(Date.UTC(year, month - 1, date + count)));
};
const addMonths = (day: string, count: number): string => {
  const [year, month, date] = parts(day);
  return dayText(new Date(Date.UTC(year, month - 1 + count, date)));
};
/** Whole months from `from` to `to` (a month counts when its day has come). */
const monthsBetween = (from: string, to: string): number => {
  const [fromYear, fromMonth, fromDay] = parts(from);
  const [toYear, toMonth, toDay] = parts(to);
  return (
    (toYear - fromYear) * 12 + (toMonth - fromMonth) - (toDay < fromDay ? 1 : 0)
  );
};

/** The fiscal year that starts in calendar year `year`: the one the company has, or one of twelve months from the month the nearest one starts in. */
function fiscalYear(calendar: PeriodCalendar, year: number): FiscalSpan {
  const own = calendar.spans.find((span) => Number(span.start.slice(0, 4)) === year);
  if (own) return own;
  let month = 1;
  let nearest = Number.POSITIVE_INFINITY;
  for (const span of calendar.spans) {
    const gap = Math.abs(Number(span.start.slice(0, 4)) - year);
    if (gap < nearest) {
      nearest = gap;
      month = Number(span.start.slice(5, 7));
    }
  }
  const start = `${year}-${pad(month)}-01`;
  return { start, end: addDays(addMonths(start, 12), -1) };
}

/** The fiscal year a day falls in. */
function fiscalYearOf(calendar: PeriodCalendar, day: string): FiscalSpan {
  const found = calendar.spans.find(
    (span) => span.start <= day && day <= span.end,
  );
  if (found) return found;
  const year = Number(day.slice(0, 4));
  for (const candidate of [year, year - 1]) {
    const span = fiscalYear(calendar, candidate);
    if (span.start <= day && day <= span.end) return span;
  }
  return fiscalYear(calendar, year);
}

const invalid = (period: string): never => {
  throw stockError(
    'ACCOUNTING_STOCK_PERIOD_INVALID',
    'A period is a month (YYYY-MM), a quarter (YYYY-Qn) or a year (YYYY).',
    'period',
    { period },
  );
};

export function periodBounds(
  period: string,
  calendar: PeriodCalendar = CALENDAR_YEARS,
): PeriodBounds {
  const kind = kindOfPeriod(period);
  if (!kind) return invalid(period);
  const year = Number(period.slice(0, 4));
  if (kind === 'month') {
    const start = `${period}-01`;
    const nextStart = addMonths(start, 1);
    return { period, start, end: addDays(nextStart, -1), nextStart };
  }
  const span = fiscalYear(calendar, year);
  if (kind === 'year')
    return {
      period,
      start: span.start,
      end: span.end,
      nextStart: addDays(span.end, 1),
    };
  const quarter = Number(period.slice(6));
  const start = addMonths(span.start, 3 * (quarter - 1));
  if (start > span.end) return invalid(period);
  const end = [addDays(addMonths(start, 3), -1), span.end].sort()[0];
  return { period, start, end, nextStart: addDays(end, 1) };
}

export const monthOf = (day: string): string => day.slice(0, 7);

/** The label of the period of a kind that a day falls in. */
export function periodOf(
  kind: PeriodKind,
  day: string,
  calendar: PeriodCalendar = CALENDAR_YEARS,
): string {
  if (kind === 'month') return monthOf(day);
  const span = fiscalYearOf(calendar, day);
  const year = span.start.slice(0, 4);
  if (kind === 'year') return year;
  return `${year}-Q${Math.floor(monthsBetween(span.start, day) / 3) + 1}`;
}

/** The period of the same kind before one. */
export function previousPeriod(
  period: string,
  calendar: PeriodCalendar = CALENDAR_YEARS,
): string {
  const kind = kindOfPeriod(period);
  if (!kind) return invalid(period);
  return periodOf(
    kind,
    addDays(periodBounds(period, calendar).start, -1),
    calendar,
  );
}

/** The kind and the fiscal years of the company, as the stock reads them. */
export interface PeriodSetup {
  readonly kind: PeriodKind;
  readonly calendar: PeriodCalendar;
}

/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- raw knex rows, narrowed by dateText */
export async function readPeriodSetup(knex: Knex): Promise<PeriodSetup> {
  const company = await knex('companies')
    .where('id', 'main')
    .first('valuation_period_kind');
  const years = await knex('fiscal_years')
    .orderBy('year_start_date')
    .select('year_start_date', 'year_end_date');
  const spans: FiscalSpan[] = [];
  for (const row of years) {
    const start = dateText(row.year_start_date);
    const end = dateText(row.year_end_date);
    if (start && end) spans.push({ start, end });
  }
  const kind: unknown = company?.valuation_period_kind;
  return { kind: isPeriodKind(kind) ? kind : 'month', calendar: { spans } };
}

/**
 * Whether the period of the company is fixed (owner decision 18/12/2026: chosen once, locked with the first close; no command changes it).
 * It is when a price period was ever queued, running, closed or opened again after a close, or a closing of the period of a company that
 * counts at the end of it was queued, running or done. Worked out from the rows each time; no flag is stored.
 */
export async function periodKindLocked(knex: Knex): Promise<boolean> {
  const price = await knex('stock_valuation_periods')
    .where((q) => {
      void q
        .whereIn('status', ['Queued', 'Running', 'Closed', 'Failed'])
        .orWhereNotNull('reopened_at');
    })
    .first('id');
  if (price) return true;
  const counted = await knex('stock_period_closings')
    .where((q) => {
      void q
        .where('status', 'approved')
        .orWhereIn('run_status', ['Queued', 'Running', 'Completed']);
    })
    .first('id');
  return Boolean(counted);
}
/* eslint-enable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
