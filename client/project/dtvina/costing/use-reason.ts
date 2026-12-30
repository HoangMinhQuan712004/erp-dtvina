import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

import { refusalData } from '#lib/refusal-metadata';

/** Why the server refused, in words. */
export function useReason(): (error: unknown) => string {
  const { t } = useTranslation();
  return useCallback(
    (error) =>
      t(`docs.errors.${(error as { reason?: string } | null)?.reason}`, {
        ...refusalData(error),
        defaultValue: t('dtvCosting.failed'),
      }),
    [t],
  );
}
