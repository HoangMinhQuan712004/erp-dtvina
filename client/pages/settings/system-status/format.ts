import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

import type { PointReading, Reading } from './rows.js';

export interface Formatters {
  /** "21,5%", "412 MB", "3 lỗi". */
  readonly reading: (reading: Reading) => string;
  /** What one point of a row says. */
  readonly point: (point: PointReading) => string;
  /** "01:42 12/12": the hour first, then the day, whatever the language's own pattern would put first. */
  readonly dateTime: (at: number | string | Date) => string;
  /** The label of an axis tick: the day "12/12" or the hour "04:00". */
  readonly tick: (at: number, kind: 'hour' | 'day') => string;
}

/** Numbers and times of the page, in the viewer's language. */
export function useFormatters(): Formatters {
  const { t, i18n } = useTranslation();
  return useMemo(() => {
    const language = i18n.language;
    const one = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
    const two = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
    const whole = new Intl.NumberFormat(language, { maximumFractionDigits: 0 });
    const parts = new Intl.DateTimeFormat(language, {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
      hourCycle: 'h23',
    });
    const split = (at: number | string | Date) =>
      Object.fromEntries(
        parts.formatToParts(new Date(at)).map((p) => [p.type, p.value]),
      );
    const size = (megabytes: number): string =>
      megabytes >= 1024
        ? t('systemStatus.values.gigabytes', {
            value: one.format(megabytes / 1024),
          })
        : t('systemStatus.values.megabytes', {
            value:
              megabytes < 10 ? one.format(megabytes) : whole.format(megabytes),
          });
    const reading = ({ unit, value }: Reading): string => {
      switch (unit) {
        case 'percent':
          return t('systemStatus.values.percent', { value: two.format(value) });
        case 'size':
          return size(value);
        case 'milliseconds':
          return t('systemStatus.values.milliseconds', {
            value: whole.format(value),
          });
        case 'errors':
          return t('systemStatus.values.errors', {
            count: Math.round(value),
          });
        case 'jobs':
          return t('systemStatus.values.jobs', { count: Math.round(value) });
        case 'mails':
          return t('systemStatus.values.mails', { count: Math.round(value) });
      }
    };
    return {
      reading,
      point: (point) =>
        point.kind === 'number'
          ? reading(point.reading)
          : point.kind === 'state'
            ? t(`systemStatus.values.${point.state}`)
            : t('systemStatus.values.failedNight'),
      dateTime: (at) => {
        const p = split(at);
        return `${p.hour}:${p.minute} ${p.day}/${p.month}`;
      },
      tick: (at, kind) => {
        const p = split(at);
        return kind === 'hour'
          ? `${p.hour}:${p.minute}`
          : `${p.day}/${p.month}`;
      },
    };
  }, [i18n.language, t]);
}
