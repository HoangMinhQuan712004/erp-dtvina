import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useNavigate } from 'react-router';
import { useState } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { refusalData } from '#lib/refusal-metadata';

import { REQUEST_PATH } from './model.js';

type Asked =
  | { readonly kind: 'goods' }
  | { readonly kind: 'materials'; readonly lines: readonly string[] }
  // Of a work order there is one thing to ask for.
  | Record<string, never>;
interface Answer {
  readonly id: string | null;
  readonly number: string | null;
  readonly made: boolean;
}

/**
 * Makes the request to buy what a paper misses and opens it; pressed again, it opens the one already made. `of`: the address of
 * the sales order (`dtv/orders/<id>`) or the work order (`dtv/workOrders/<id>`).
 */
export function useRequest(of: string): {
  readonly busy: boolean;
  /** Whether it ended in a request, or in there being nothing to buy. */
  readonly ask: (asked: Asked) => Promise<boolean>;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const submission = useSubmission();
  const [busy, setBusy] = useState(false);
  return {
    busy,
    ask: async (asked) => {
      if (busy) return false;
      setBusy(true);
      const path = `${of}/request`;
      try {
        const answer = await submission.run(
          { path, body: asked },
          (key, signal) =>
            api
              .request<{ data: Answer }>({
                path,
                method: 'POST',
                json: asked,
                headers: { 'Idempotency-Key': key },
                signal,
              })
              .then(({ data }) => data),
        );
        if (!answer) return false;
        if (answer.made)
          announceDataChange({
            scopes: [
              'documents/materialRequest',
              'documents/salesOrder',
              'documents/workOrder',
            ],
          });
        toaster.show({
          type: answer.made ? 'success' : 'info',
          title: t(
            `dtvOrder.request.${answer.made ? 'made' : answer.id ? 'had' : 'enough'}`,
            { number: answer.number ?? '' },
          ),
        });
        if (answer.id)
          await navigate(`${REQUEST_PATH}/${encodeURIComponent(answer.id)}`);
        return true;
      } catch (error) {
        settleSubmission(submission, error);
        const reason = (error as { reason?: string } | null)?.reason ?? '';
        toaster.show({
          type: 'error',
          title: isPendingSubmission(error)
            ? t(PENDING_SUBMISSION_MESSAGE)
            : t([`docs.errors.${reason}`, `accounting.errors.${reason}`], {
                ...refusalData(error),
                defaultValue: t('dtvOrder.request.failed'),
              }),
        });
        return false;
      } finally {
        setBusy(false);
      }
    },
  };
}
