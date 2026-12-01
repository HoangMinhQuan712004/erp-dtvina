import type { Toaster } from '@nocobase/app-client';

import { QUEUE_QUEUED_EVENT, queueDetailPath, type QueueAction } from './model.js';

export interface QueuedAnswer {
  readonly id: string;
  readonly action?: QueueAction;
  readonly alreadyQueued?: boolean;
}

/**
 * `queue_submission` (`submission_queue.py:168-195`): "Queued for {action}. You can track the progress over here" in green when
 * the request was made now, and, in orange, "This document has already been queued for {action}" when one was waiting. Both link
 * to the request.
 */
export function showQueuedToast(
  toaster: Pick<Toaster, 'show'>,
  t: (key: string, options?: Record<string, unknown>) => string,
  navigate: (to: string) => void,
  queued: QueuedAnswer,
): void {
  const already = Boolean(queued.alreadyQueued);
  const action = t(
    `accounting.submissionQueue.live.actions.${queued.action ?? 'submit'}`,
  ).toLowerCase();
  toaster.show({
    id: `submission-queue-queued:${queued.id}`,
    type: already ? 'warning' : 'success',
    title: already
      ? t('approval.submit.queuedAlready', { action })
      : t('approval.submit.queued'),
    ...(already ? {} : { description: t('approval.submit.queuedHint') }),
    action: {
      label: t('approval.submit.track'),
      onClick: () => navigate(queueDetailPath(queued.id)),
    },
  });  // The banner on the document shows the waiting request now.
  if (typeof window !== 'undefined')
    window.dispatchEvent(new CustomEvent(QUEUE_QUEUED_EVENT, { detail: queued }));
}
