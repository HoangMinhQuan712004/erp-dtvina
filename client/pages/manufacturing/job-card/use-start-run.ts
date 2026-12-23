/** "Bắt đầu" in one tap: the card is read and a run of it begins, without opening it. */
import {
  useApiClient,
  useSubmission,
  useToaster,
} from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { textOf } from '../../catalogs/form-model.js';
import { JOB_CARD_KEY, logsBody, openLog } from './model.js';

/** The signed-in person's name, written on the runs they start; a page drawn without authentication has none. */
export function useMyName(): string {
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks -- called on every draw; the catch covers a page without authentication
    return useAuthentication().session?.user.name ?? '';
  } catch {
    return '';
  }
}

/** The run as `PATCH` takes it. */
export const newRun = (name: string): Record<string, unknown> => ({
  employeeName: name || null,
  fromTime: new Date().toISOString(),
  toTime: null,
  completedQty: 0,
});

export function useStartRun(): {
  readonly start: (cardId: string) => Promise<boolean>;
  readonly busy: string;
} {
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const { t } = useTranslation();
  const name = useMyName();
  const [busy, setBusy] = useState('');
  const start = async (cardId: string): Promise<boolean> => {
    setBusy(cardId);
    const path = `documents/${JOB_CARD_KEY}/records/${encodeURIComponent(cardId)}`;
    try {
      const { data } = await api.request<{ data: Record<string, unknown> }>({
        path,
      });
      if (openLog(data)) return true;
      const json = {
        values: { isPaused: false },
        lines: { timeLogs: logsBody(data, undefined, [newRun(name)]) },
      };
      await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({ scopes: [`documents/${JOB_CARD_KEY}`] });
      return true;
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as {
        reason?: string;
        payload?: { error?: { metadata?: Record<string, unknown> } };
      } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${textOf(found?.reason)}`, {
          ...found?.payload?.error?.metadata,
          defaultValue: t('manufacturingScreens.jobCard.run.failed'),
        }),
      });
      return false;
    } finally {
      setBusy('');
    }
  };
  return { start, busy };
}
