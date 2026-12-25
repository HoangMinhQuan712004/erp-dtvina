/** The runs begun on the operations of an order of several items: read once, started and paused with one touch. */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';

import { JOB_CARD_KEY } from '../job-card/model.js';
import { useMyName } from '../job-card/use-start-run.js';
import { WORK_ORDER_KEY } from './model.js';

interface Run {
  readonly sequence: number;
  readonly state: 'running' | 'paused';
}

export function useSharedRun(
  orderId: string,
  active: boolean,
): {
  readonly stateOf: (sequence: number) => Run['state'] | undefined;
  readonly press: (
    sequence: number,
    action: 'start' | 'pause',
  ) => Promise<void>;
  readonly busy: boolean;
} {
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const { t } = useTranslation();
  const name = useMyName();
  const [busy, setBusy] = useState(false);
  const base = `manufacturing/workOrders/${encodeURIComponent(orderId)}`;
  const read = useListData<{ data: readonly Run[] }>(`${base}/runs`, {
    active,
    scopes: [`documents/${JOB_CARD_KEY}`],
  });
  const press = async (
    sequence: number,
    action: 'start' | 'pause',
  ): Promise<void> => {
    setBusy(true);
    const path = `${base}/run`;
    const body = { sequence, action, employeeName: name || null };
    try {
      await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({
        scopes: [`documents/${JOB_CARD_KEY}`, `documents/${WORK_ORDER_KEY}`],
      });
    } catch (error) {
      settleSubmission(submission, error);
      toaster.show({
        type: 'error',
        title: t('manufacturingScreens.multi.failed'),
      });
    } finally {
      setBusy(false);
    }
  };
  return {
    stateOf: (sequence) =>
      read.data?.data.find((run) => run.sequence === sequence)?.state,
    press,
    busy,
  };
}
