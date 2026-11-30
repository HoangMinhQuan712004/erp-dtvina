import { companyDate } from '#lib/company-day';
/**
 * The ready-made time ranges of a date filter (docs/design/table.md, "Lọc nâng cao", item 4). A filter stores the
 * range's name, never its days, so a link to "the last 30 days" opened tomorrow is still the last 30 days. The days are
 * worked out in the viewer's own time zone (the browser's), and a week starts on Monday.
 */
export const PERIOD_GROUPS = {
  past: [
    'yesterday',
    'last7days',
    'last30days',
    'last90days',
    'lastWeek',
    'lastMonth',
    'lastQuarter',
  ],
  current: ['today', 'thisWeek', 'thisMonth', 'thisQuarter', 'thisYear'],
  // For due dates and payment dates.
  next: ['tomorrow', 'next7days', 'next30days', 'nextWeek', 'nextMonth'],
} as const;

export type PeriodGroup = keyof typeof PERIOD_GROUPS;
export type PeriodName = (typeof PERIOD_GROUPS)[PeriodGroup][number];

export const PERIODS: readonly PeriodName[] = [
  ...PERIOD_GROUPS.past,
  ...PERIOD_GROUPS.current,
  ...PERIOD_GROUPS.next,
];

export function isPeriod(value: unknown): value is PeriodName {
  return typeof value === 'string' && PERIODS.includes(value as PeriodName);
}

/** A local day as `yyyy-mm-dd`. */
export function formatDay(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `yyyy-mm-dd` as local midnight, or `undefined` when it is not a real day. */
export function parseDay(value: unknown): Date | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return undefined;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return formatDay(date) === value ? date : undefined;
}

const day = (year: number, month: number, date: number) =>
  new Date(year, month, date);

/**
 * The first and last day of a named range on the day `now` falls on, both inclusive. "Last N days" ends today and
 * "next N days" starts today, so each holds N days.
 */
export function periodRange(
  name: PeriodName,
  now: Date = companyDate(),
): { readonly from: string; readonly to: string } {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  // Monday of this week: getDay() is 0 on Sunday.
  const monday = d - ((now.getDay() + 6) % 7);
  const quarter = Math.floor(m / 3) * 3;
  const range = (from: Date, to: Date) => ({
    from: formatDay(from),
    to: formatDay(to),
  });
  switch (name) {
    case 'today':
      return range(day(y, m, d), day(y, m, d));
    case 'yesterday':
      return range(day(y, m, d - 1), day(y, m, d - 1));
    case 'tomorrow':
      return range(day(y, m, d + 1), day(y, m, d + 1));
    case 'last7days':
      return range(day(y, m, d - 6), day(y, m, d));
    case 'last30days':
      return range(day(y, m, d - 29), day(y, m, d));
    case 'last90days':
      return range(day(y, m, d - 89), day(y, m, d));
    case 'next7days':
      return range(day(y, m, d), day(y, m, d + 6));
    case 'next30days':
      return range(day(y, m, d), day(y, m, d + 29));
    case 'thisWeek':
      return range(day(y, m, monday), day(y, m, monday + 6));
    case 'lastWeek':
      return range(day(y, m, monday - 7), day(y, m, monday - 1));
    case 'nextWeek':
      return range(day(y, m, monday + 7), day(y, m, monday + 13));
    case 'thisMonth':
      return range(day(y, m, 1), day(y, m + 1, 0));
    case 'lastMonth':
      return range(day(y, m - 1, 1), day(y, m, 0));
    case 'nextMonth':
      return range(day(y, m + 1, 1), day(y, m + 2, 0));
    case 'thisQuarter':
      return range(day(y, quarter, 1), day(y, quarter + 3, 0));
    case 'lastQuarter':
      return range(day(y, quarter - 3, 1), day(y, quarter, 0));
    case 'thisYear':
      return range(day(y, 0, 1), day(y, 11, 31));
  }
}
