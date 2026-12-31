import { useTranslation } from '@nocobase/i18n/client';

import { dayText } from '#lib/day-text';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { clockOf, hoursOf, type MaterialState } from './model.js';

/** The words several parts of the plan say alike. */
export function usePlanWords() {
  const { t, i18n } = useTranslation();
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`dtvPlan.${key}`, values);
  return {
    t,
    words,
    figure: (value: number): string =>
      formatAmount(String(Math.round(value * 1e6) / 1e6), i18n.language),
    /** "11 giờ 30 phút". */
    time: (minutes: number): string => {
      const { hours, rest } = hoursOf(minutes);
      return [
        ...(hours ? [words('hours', { count: hours })] : []),
        ...(rest || !hours ? [words('minutes', { count: rest })] : []),
      ].join(' ');
    },
    /** "02/03/2027 08:00", on the clock of the company. */
    moment: (value: string | null): string => {
      const { day, time } = clockOf(value);
      return day ? `${dayText(day)} ${time}` : '';
    },
    /** "Thiếu 2 loại", "Chờ hàng về 05/01/2027", "Đủ". */
    material: (state: MaterialState, released: boolean): string =>
      state.state === 'none'
        ? words(released ? 'material.issued' : 'material.none')
        : state.state === 'waits' && !state.date
          ? words('material.waitsNoDay')
          : words(`material.${state.state}`, {
              count: state.count,
              date: state.date ? dayText(state.date) : '',
            }),
  };
}
