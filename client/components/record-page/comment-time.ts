import { slashed } from '#lib/day-text';

type Translate = (key: string, options?: Record<string, unknown>) => string;

const day = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** "hôm nay, 15:20", "hôm qua, 14:10", else "18/12, 08:40" (with the year when it is another one). */
export function stamp(
  value: string,
  t: Translate,
  language: string,
  now: Date = new Date(),
): string {
  const date = new Date(value);
  const time = new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  const back = Math.round((day(now) - day(date)) / 86_400_000);
  if (back === 0) return t('recordPage.when.today', { time });
  if (back === 1) return t('recordPage.when.yesterday', { time });
  const short = new Intl.DateTimeFormat(language, {
    day: '2-digit',
    month: '2-digit',
    ...(date.getFullYear() === now.getFullYear()
      ? {}
      : { year: 'numeric' as const }),
  }).format(date);
  return t('recordPage.when.date', { date: slashed(short), time });
}

/** 92 seconds read "1:32". */
export function clock(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function fileSize(size: number, language: string): string {
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: unit ? 1 : 0 }).format(value)} ${units[unit]}`;
}
