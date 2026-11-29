import {
  ReportError,
  rowsOf,
  str,
  dateOf,
  type ReportContext,
} from '../reports/shared.js';

/**
 * The period list of the financial statements (accounts/report/financial_statements.py `get_period_list`, :204-289;
 * docs/design/accounting-fields/gd2-bao-cao.md 1.1). Two ways to choose the range (`filterBasedOn`: fiscal years from start to end,
 * or a date range), cut every `periodicity` months; the last period is held to the end of the range. A period's `key` is the month of
 * its last day (`dec_2026`) and is the name of its column; its `label` is the one ERPNext shows.
 *
 * Differences from ERPNext, each on purpose: at most {@link MAX_PERIODS} columns and {@link MAX_RANGE_YEARS} fiscal years in one
 * run (ERPNext has no limit; a table wider than twelve columns breaks the screen at 768 and 390); a day that no fiscal year holds
 * is refused with its own reason instead of ERPNext's server error.
 */
export const MAX_PERIODS = 12;
export const MAX_RANGE_YEARS = 5;

export const PERIODICITIES = [
  'yearly',
  'halfYearly',
  'quarterly',
  'monthly',
] as const;
export type Periodicity = (typeof PERIODICITIES)[number];
const MONTHS: Readonly<Record<Periodicity, number>> = {
  yearly: 12,
  halfYearly: 6,
  quarterly: 3,
  monthly: 1,
};

export interface FiscalYearSpan {
  readonly id: string;
  readonly name: string;
  readonly start: string;
  readonly end: string;
}

export interface PeriodFilters {
  readonly filterBasedOn?: 'fiscalYear' | 'dateRange' | undefined;
  readonly fromFiscalYear?: string | undefined;
  readonly toFiscalYear?: string | undefined;
  readonly periodStartDate?: string | undefined;
  readonly periodEndDate?: string | undefined;
  readonly periodicity?: Periodicity | undefined;
  readonly accumulatedValues?: boolean | undefined;
}

export interface Period {
  readonly key: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
  /** The whole range of the report: the first day of the first year and the last day of the last. */
  readonly yearStart: string;
  readonly yearEnd: string;
  /** The first day of the fiscal year that holds `to`, and of the one that holds `from` (accumulated labels, cash flow). */
  readonly toYearStart: string;
  readonly fromYearStart: string;
}

const MONTH_NAMES = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];
const CAPITAL = (name: string): string =>
  name.charAt(0).toUpperCase() + name.slice(1);

const parts = (date: string): { y: number; m: number; d: number } => ({
  y: Number(date.slice(0, 4)),
  m: Number(date.slice(5, 7)),
  d: Number(date.slice(8, 10)),
});
const pad = (value: number, width = 2): string =>
  String(value).padStart(width, '0');
const make = (y: number, m: number, d: number): string =>
  `${pad(y, 4)}-${pad(m)}-${pad(d)}`;

export const addDaysText = (date: string, days: number): string => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/** Frappe's `add_months`: the same day, clamped to the end of a shorter month. */
export function addMonthsText(date: string, months: number): string {
  const { y, m, d } = parts(date);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return make(year, month, Math.min(d, last));
}

export const addYearsText = (date: string, years: number): string =>
  addMonthsText(date, years * 12);

const firstDay = (date: string): string => {
  const { y, m } = parts(date);
  return make(y, m, 1);
};

const monthsBetween = (start: string, end: string): number => {
  const a = parts(start);
  const b = parts(end);
  return 12 * b.y + b.m - (12 * a.y + a.m) + 1;
};

export const daysBetweenText = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
      86_400_000,
  );

/** `get_label`. */
function labelOf(periodicity: Periodicity, from: string, to: string): string {
  const f = parts(from);
  const t = parts(to);
  if (periodicity === 'yearly') return f.y === t.y ? `${f.y}` : `${f.y}-${t.y}`;
  const short = (p: { y: number; m: number }): string =>
    `${CAPITAL(MONTH_NAMES[p.m - 1])} ${pad(p.y % 100)}`;
  return `${short(f)}-${short(t)}`;
}

/** Every fiscal year, oldest first: a report reads them once and answers "which year holds this day" in memory. */
export async function loadFiscalYears(
  ctx: ReportContext,
): Promise<FiscalYearSpan[]> {
  const rows = await rowsOf(
    ctx
      .knex('fiscal_years')
      .select(
        'id',
        'name',
        ctx.knex.raw(`${dateOf(ctx, 'year_start_date')} as start`),
        ctx.knex.raw(`${dateOf(ctx, 'year_end_date')} as "end"`),
      )
      .where('active', true)
      .orderBy('year_start_date'),
  );
  return rows.map((row) => ({
    id: str(row.id),
    name: str(row.name),
    start: str(row.start),
    end: str(row.end),
  }));
}

export function yearAt(
  years: readonly FiscalYearSpan[],
  date: string,
): FiscalYearSpan | null {
  let found: FiscalYearSpan | null = null;
  for (const year of years)
    if (year.start <= date && year.end >= date) found = year;
  return found;
}

/** A day with no fiscal year (`get_fiscal_year` raises in ERPNext). */
export function requireYear(
  years: readonly FiscalYearSpan[],
  date: string,
): FiscalYearSpan {
  const year = yearAt(years, date);
  if (!year)
    throw new ReportError(
      'ACCOUNTING_REPORT_FISCAL_YEAR_REQUIRED',
      `No fiscal year holds ${date}. Create it first.`,
      400,
      'fiscalYear',
      { date },
    );
  return year;
}

/** The range the filters ask for, with `validate_fiscal_year` and `validate_dates`. */
export function rangeOf(
  years: readonly FiscalYearSpan[],
  filters: PeriodFilters,
  today: string,
): { start: string; end: string } {
  if ((filters.filterBasedOn ?? 'fiscalYear') === 'fiscalYear') {
    const current = yearAt(years, today) ?? years.at(-1) ?? null;
    const from = years.find((year) => year.id === filters.fromFiscalYear);
    const to = years.find((year) => year.id === filters.toFiscalYear);
    if ((filters.fromFiscalYear && !from) || (filters.toFiscalYear && !to))
      throw new ReportError(
        'ACCOUNTING_REPORT_FISCAL_YEAR_NOT_FOUND',
        'The fiscal year does not exist.',
        400,
        'fromFiscalYear',
      );
    const start = (from ?? current)?.start;
    const end = (to ?? from ?? current)?.end;
    if (!start || !end)
      throw new ReportError(
        'ACCOUNTING_REPORT_FISCAL_YEAR_REQUIRED',
        'Choose a fiscal year.',
        400,
        'fromFiscalYear',
      );
    // `get_fiscal_year_data`: the first start and the last end of the years between the two.
    const between = years.filter(
      (year) => year.start >= start && year.end <= end,
    );
    const first = between.map((year) => year.start).sort()[0] ?? start;
    const last =
      between
        .map((year) => year.end)
        .sort()
        .at(-1) ?? end;
    if (last < first)
      throw new ReportError(
        'ACCOUNTING_REPORT_DATE_ORDER',
        'The end year is before the start year.',
        400,
        'toFiscalYear',
      );
    return { start: first, end: last };
  }
  const start = filters.periodStartDate;
  const end = filters.periodEndDate;
  if (!start || !end)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'Choose the start and the end date.',
      400,
      'periodStartDate',
    );
  if (end < start)
    throw new ReportError(
      'ACCOUNTING_REPORT_DATE_ORDER',
      'The start date is after the end date.',
      400,
      'periodStartDate',
    );
  return { start, end };
}

/** `get_period_list`. `years` is {@link loadFiscalYears}. */
export function periodList(
  years: readonly FiscalYearSpan[],
  filters: PeriodFilters,
  today: string,
): Period[] {
  const { start: yearStart, end: yearEnd } = rangeOf(years, filters, today);
  const periodicity = filters.periodicity ?? 'yearly';
  const accumulated = filters.accumulatedValues === true;
  const dateRange = (filters.filterBasedOn ?? 'fiscalYear') === 'dateRange';
  if (daysBetweenText(yearStart, yearEnd) > MAX_RANGE_YEARS * 366)
    throw new ReportError(
      'ACCOUNTING_REPORT_RANGE_TOO_LONG',
      `A report covers at most ${MAX_RANGE_YEARS} fiscal years.`,
      400,
      'periodEndDate',
      { max: MAX_RANGE_YEARS },
    );
  const step = MONTHS[periodicity];
  const total = Math.ceil(monthsBetween(yearStart, yearEnd) / step);
  if (total > MAX_PERIODS)
    throw new ReportError(
      'ACCOUNTING_REPORT_TOO_MANY_PERIODS',
      `A report has at most ${MAX_PERIODS} columns.`,
      400,
      'periodicity',
      { periods: total, max: MAX_PERIODS },
    );
  const out: Omit<Period, 'key' | 'label'>[] = [];
  let start = yearStart;
  for (let i = 0; i < total; i += 1) {
    const from = start;
    const next =
      i === 0 && dateRange
        ? addMonthsText(firstDay(start), step)
        : addMonthsText(start, step);
    start = next;
    const last = addDaysText(next, -1);
    const to = last <= yearEnd ? last : yearEnd;
    out.push({
      from,
      to,
      yearStart,
      yearEnd,
      toYearStart: requireYear(years, to).start,
      fromYearStart: requireYear(years, from).start,
    });
    if (to === yearEnd) break;
  }
  return out.map((period) => {
    const t = parts(period.to);
    const key = `${MONTH_NAMES[t.m - 1]}_${t.y}`;
    let label: string;
    if (periodicity === 'monthly' && !accumulated)
      label = `${CAPITAL(MONTH_NAMES[t.m - 1])} ${t.y}`;
    else if (!accumulated) label = labelOf(periodicity, period.from, period.to);
    else label = labelOf(periodicity, period.fromYearStart, period.to);
    return { ...period, key, label };
  });
}

/**
 * The keys whose values add up in the `Total` column (`get_period_keys_for_total`): the last period when the values are accumulated,
 * every period otherwise.
 */
export function totalKeys(
  periods: readonly { key: string }[],
  accumulated: boolean,
): string[] {
  if (!periods.length) return [];
  return accumulated
    ? [periods[periods.length - 1].key]
    : periods.map((period) => period.key);
}
