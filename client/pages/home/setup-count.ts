import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useMemo } from 'react';

import type { SetupStep } from './use-setup.js';

/** "12 khách hàng"; past the cap of the lists, "1.000+ khách hàng". */
export function useCountText(): (step: SetupStep) => string {
  const { t, i18n } = useTranslation();
  const format = useMemo(
    () => new Intl.NumberFormat(i18n.language),
    [i18n.language],
  );
  return useCallback(
    (step) =>
      t(`homeSetup.count.${step.key}`, {
        count: step.count,
        total: `${format.format(step.count)}${step.capped ? '+' : ''}`,
      }),
    [t, format],
  );
}
