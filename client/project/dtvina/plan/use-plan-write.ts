import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { refusalData } from '#lib/refusal-metadata';

import { planOrder } from './model.js';

const WORK = 'documents/workOrder';

/** Every write of the plan: one at a time, the answer told to whoever reads work orders, a refusal said once. */
export function usePlanWrite(): {
  /** What is being written, by the key given; empty when nothing is. */
  readonly busy: string;
  /** Whether it was taken. */
  readonly change: (id: string, body: object) => Promise<boolean>;
  readonly step: (id: string, place: number, body: object) => Promise<boolean>;
  readonly schedule: (id: string) => Promise<boolean>;
  /** The status it came to; undefined when it was refused. */
  readonly release: (id: string) => Promise<string | undefined>;
  /** One request for what these orders miss. */
  readonly request: (orders: readonly string[]) => Promise<
    | {
        readonly id: string | null;
        readonly number: string | null;
        readonly made: boolean;
      }
    | undefined
  >;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [busy, setBusy] = useState('');
  async function send<T>(
    key: string,
    path: string,
    method: 'PATCH' | 'POST',
    json: object,
    scopes: readonly string[] = [WORK],
  ): Promise<T | undefined> {
    if (busy) return undefined;
    setBusy(key);
    try {
      const answer = await submission.run(
        { path, body: json },
        (once, signal) =>
          api
            .request<{ data: T }>({
              path,
              method,
              json,
              headers: { 'Idempotency-Key': once },
              signal,
            })
            .then(({ data }) => data),
      );
      if (answer !== undefined) announceDataChange({ scopes });
      return answer;
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string } | null)?.reason ?? '';
      toaster.show({
        type: 'error',
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t([`docs.errors.${reason}`, `accounting.errors.${reason}`], {
              ...refusalData(error),
              defaultValue: t('dtvPlan.failed'),
            }),
      });
      return undefined;
    } finally {
      setBusy('');
    }
  }
  return {
    busy,
    change: async (id, body) =>
      (await send(id, planOrder(id), 'PATCH', body)) !== undefined,
    step: async (id, place, body) =>
      (await send(
        `${id}:${place}`,
        `${planOrder(id)}/steps/${place}`,
        'PATCH',
        body,
      )) !== undefined,
    schedule: async (id) =>
      (await send(
        `${id}:schedule`,
        `${planOrder(id)}/schedule`,
        'POST',
        {},
      )) !== undefined,
    release: async (id) =>
      (
        await send<{ status: string }>(
          `${id}:release`,
          `${planOrder(id)}/release`,
          'POST',
          {},
          [WORK, 'documents/jobCard', 'documents/salesOrder'],
        )
      )?.status,
    request: (orders) =>
      send('request', 'dtv/plan/request', 'POST', { orders }, [
        WORK,
        'documents/materialRequest',
      ]),
  };
}
