import { useRealtimeTopic, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useNavigate } from 'react-router';

import {
  QUEUE_ENDED_EVENT,
  queueDetailPath,
  SUBMISSION_ENDED_TOPIC,
  type SubmissionEnded,
} from './model.js';

/**
 * `notify` of Frappe's Submission Queue (`submission_queue.py:129-143`): a request that ended within a minute is told at once on
 * the screen of the person who clicked, red or green, with a link to the document (a failure links to the request). One listener for
 * the whole shell; it renders nothing. A request that took longer reaches the Inbox instead.
 */
export function SubmissionQueueNotices(): null {
  const { t } = useTranslation();
  const toaster = useToaster();
  const navigate = useNavigate();
  useRealtimeTopic<SubmissionEnded>(SUBMISSION_ENDED_TOPIC, (event) => {
    const notice = event.payload;
    const failed = notice.status === 'failed';
    const words = {
      action: t(`accounting.submissionQueue.live.actions.${notice.action}`),
      type: t(notice.titleKey, { defaultValue: notice.typeTitle }),
      number: notice.number ?? '',
    };
    // The "queued" toast of this request is done with: the result takes its place.
    toaster.close(`submission-queue-queued:${notice.queueId}`);
    const target = failed ? queueDetailPath(notice.queueId) : notice.path;
    toaster.show({
      id: `submission-queue:${notice.queueId}`,
      type: failed ? 'error' : 'success',
      title: t(`accounting.submissionQueue.live.${notice.status}.title`, words),
      description: t(
        `accounting.submissionQueue.live.${notice.status}.body`,
        words,
      ),
      duration: failed ? 0 : undefined,
      action: {
        label: t('accounting.submissionQueue.live.view'),
        onClick: () => void navigate(target),
      },
    });
    window.dispatchEvent(
      new CustomEvent(QUEUE_ENDED_EVENT, { detail: notice }),
    );
  });
  return null;
}
