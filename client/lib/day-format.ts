import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useMemo } from 'react';
import { enUS, vi, zhCN } from 'react-day-picker/locale';

/*
 * Days as the viewer's language writes them (dd/mm/yyyy in Vietnamese), for the advanced filter's pickers and chips
 * (client/components/date-range-panel.tsx). Kept apart from the components so the panel file exports components only.
 */

const LOCALES = { vi, zh: zhCN, en: enUS } as const;

/** A local day as `yyyy-mm-dd`. */
export function dayKey(date: Date): string {
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `yyyy-mm-dd` as local midnight, or `undefined` when it is not a real day. */
export function dayOf(value: unknown): Date | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return undefined;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
  );
  return dayKey(date) === value ? date : undefined;
}

type Part = 'day' | 'month' | 'year';

/** How the viewer's language writes a day: the parts' order and the mark between them, such as d/m/y and "/". */
export function useDayFormat() {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  return useMemo(() => {
    const format = new Intl.DateTimeFormat(language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    const parts = format.formatToParts(new Date(2026, 10, 22));
    const order = parts
      .map((part) => part.type)
      .filter((type): type is Part => ['day', 'month', 'year'].includes(type));
    const separator =
      parts.find((part) => part.type === 'literal')?.value.trim() || '/';
    const letters: Record<Part, string> = {
      day: t('dateRange.dd'),
      month: t('dateRange.mm'),
      year: t('dateRange.yyyy'),
    };
    return {
      format: (date: Date) => format.format(date),
      pattern: order.map((part) => letters[part]).join(separator),
      /**
       * A typed day in that order, with any mark between the parts; `undefined` when it is not a real day. The year may be
       * left out ("28/12", or four digits "2812"): it is this year (chủ dự án 2026-12-22).
       */
      parse: (text: string): Date | undefined => {
        let numbers = text.match(/\d+/gu);
        const short = order.filter((part) => part !== 'year');
        if (numbers?.length === 1 && numbers[0].length === 4)
          numbers = [numbers[0].slice(0, 2), numbers[0].slice(2)];
        if (!numbers || (numbers.length !== 2 && numbers.length !== 3))
          return undefined;
        const parts = numbers.length === 2 ? short : order;
        const value: Record<Part, number> = {
          day: 0,
          month: 0,
          year: new Date().getFullYear(),
        };
        parts.forEach((part, index) => {
          value[part] = Number(numbers[index]);
        });
        if (value.year < 100) value.year += 2000;
        const date = new Date(value.year, value.month - 1, value.day);
        return date.getDate() === value.day &&
          date.getMonth() === value.month - 1
          ? date
          : undefined;
      },
      locale: LOCALES[language.split('-')[0] as keyof typeof LOCALES],
      weekday: new Intl.DateTimeFormat(language, { weekday: 'narrow' }),
    };
  }, [language, t]);
}

/** "01/11/2026 – 22/11/2026", or one day when both ends are the same. */
export function useRangeText(): (from: string, to: string) => string {
  const { format } = useDayFormat();
  return useCallback(
    (from, to) => {
      const start = dayOf(from);
      const end = dayOf(to);
      if (!start || !end) return '';
      return from === to ? format(start) : `${format(start)} – ${format(end)}`;
    },
    [format],
  );
}
