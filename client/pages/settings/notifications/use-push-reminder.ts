import { midSentence } from '#lib/day-text';
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';

import {
  paths,
  retryAfterOf,
  statusOf,
  type PushReminderStatus,
} from './model.js';

/**
 * The reminder "turn on push on the device you use" (`server/notification-settings/push-reminder.ts`): one Inbox
 * message to each person with no push device, at most one a day for the whole company. Both places that offer it, the
 * "Kênh gửi" tab and the row of Thông báo on the System settings page, use this one action, so the limit and its words
 * are the same in both.
 */
export function usePushReminder(active = true) {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const status = useListData<{ data: PushReminderStatus }>(paths.pushReminder, {
    active,
  });
  const { reload } = status;

  const send = useCallback(async (): Promise<boolean> => {
    try {
      const done = await submission.run(
        { path: paths.pushReminder },
        (key, signal) =>
          api
            .request<{ data: { count: number; sentAt: string } }>({
              path: paths.pushReminder,
              method: 'POST',
              headers: { 'Idempotency-Key': key },
              json: {},
              signal,
            })
            .then(({ data }) => data),
      );
      if (!done) return false;
      toaster.show({
        type: 'success',
        title: t('notificationSettings.pushReminder.sent', {
          count: done.count,
        }),
      });
      reload();
      return true;
    } catch (error) {
      const wait = retryAfterOf(error);
      const code = statusOf(error);
      toaster.show({
        type: 'error',
        title:
          wait !== undefined
            ? t('notificationSettings.pushReminder.limited', {
                when: midSentence(relativeTime(
                  new Date(Date.now() + wait * 1000).toISOString(),
                  i18n.language,
                )),
              })
            : code === 403
              ? t('notificationSettings.switch.denied')
              : code === 400
                ? t('notificationSettings.pushReminder.nothing')
                : t('notificationSettings.pushReminder.failed'),
      });
      reload();
      return false;
    }
  }, [api, i18n.language, reload, submission, t, toaster]);

  return {
    status: status.data?.data,
    error: status.error,
    reload,
    send,
    busy: submission.submitting,
  };
}
