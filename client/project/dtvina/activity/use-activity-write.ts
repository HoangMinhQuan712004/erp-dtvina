import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { ACTIVITIES } from './model.js';

/** One write of the calendar at a time: what the server refused, in words, or the work as it stands now. */
export function useActivityWrite(): {
  readonly busy: boolean;
  readonly error: string | undefined;
  readonly write: (
    path: string,
    method: 'POST' | 'PATCH',
    json: unknown,
    said: string,
  ) => Promise<Activity | undefined>;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return {
    busy,
    error,
    write: async (path, method, json, said) => {
      if (busy) return undefined;
      setBusy(true);
      setError(undefined);
      try {
        const { data } = await api.request<{ data: Activity }>({
          path: `${ACTIVITIES}${path}`,
          method,
          json,
        });
        announceDataChange({ scopes: [ACTIVITIES] });
        toaster.show({ type: 'success', title: t(said) });
        return data;
      } catch (caught) {
        const reason = (caught as { reason?: string } | null)?.reason ?? '';
        setError(
          reason === 'NOT_EDITABLE'
            ? t('dtvActivity.closedAlready')
            : t(`docs.errors.${reason}`, {
                defaultValue: t('dtvActivity.saveFailed'),
              }),
        );
        return undefined;
      } finally {
        setBusy(false);
      }
    },
  };
}
