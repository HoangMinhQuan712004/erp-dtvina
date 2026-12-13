import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

import { slug } from '../technical/schedules-model.js';

/** A queue in a person's words (`technical.jobs.queueNames.<slug of its scope>`); the raw id when nothing is written for it. */
export function useQueueTitle(): (scope: string) => string {
  const { t } = useTranslation();
  return useCallback(
    (scope) =>
      t(`technical.jobs.queueNames.${slug(scope)}`, { defaultValue: scope }),
    [t],
  );
}
