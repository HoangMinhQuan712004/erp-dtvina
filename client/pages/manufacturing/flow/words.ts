/** The words of a time, for `durationText`. */
import { useTranslation } from '@nocobase/i18n/client';

import { formatAmount } from '../../catalogs/form-model.js';
import type { DurationWords } from './model.js';

export function useDurationWords(): Required<DurationWords> {
  const { t, i18n } = useTranslation();
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  return {
    hours: t('manufacturingShort.flow.hourUnit'),
    minutes: t('manufacturingShort.flow.minuteUnit'),
    figure,
    days: (value) =>
      t('manufacturingShort.flow.workDays', { days: figure(value) }),
  };
}
