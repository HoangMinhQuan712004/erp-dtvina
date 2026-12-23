import { dayText } from '#lib/day-text';

/** "18 và 21/12/2026": days of one month share it; else each day in full. */
export function daysText(
  dates: readonly string[],
  join: (first: string, last: string) => string,
): string {
  const days = [...new Set(dates.filter(Boolean))].sort();
  if (!days.length) return '';
  const month = days[0].slice(0, 7);
  const texts = days.map((day, index) =>
    index < days.length - 1 && days.every((one) => one.startsWith(month))
      ? day.slice(8, 10)
      : dayText(day),
  );
  if (texts.length === 1) return texts[0];
  return join(texts.slice(0, -1).join(', '), texts[texts.length - 1]);
}
