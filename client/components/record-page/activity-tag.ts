import type { Tone } from '#components/tone';

import type { RecordActivity } from './model.js';

/** What the "Việc" column says, and its colour (mock xem-nhat-ky). */
const TAG_TONES = {
  invoice: 'violet',
  delivery: 'blue',
  receipt: 'cyan',
  payment: 'lime',
  production: 'orange',
  stock: 'teal',
  job: 'orange',
  order: 'blue',
  document: 'slate',
  create: 'slate',
  confirm: 'green',
  cancel: 'rose',
  status: 'cyan',
  edit: 'amber',
  print: 'slate',
  email: 'slate',
  emailIn: 'blue',
  owner: 'magenta',
  assign: 'magenta',
  approval: 'green',
  returned: 'rose',
  rejected: 'rose',
  work: 'teal',
  other: 'slate',
} as const satisfies Record<string, Tone>;

export type ActivityTagKey = keyof typeof TAG_TONES;

export const statusOf = (activity: RecordActivity): unknown => {
  const status = activity.changes?.fields?.status;
  return status && status !== 'hidden' ? status.to : undefined;
};

/**
 * A pause, resume, close or reopen, read from the status the step left and reached, so rows written before read the same.
 * "Tiếp tục" writes the status the document goes back to, which is often Đã duyệt: it is not a second confirmation.
 */
export function holdStep(
  activity: RecordActivity,
): 'pause' | 'resume' | 'close' | 'reopen' | undefined {
  const status = activity.changes?.fields?.status;
  if (!status || status === 'hidden') return undefined;
  if (status.to === 'paused') return 'pause';
  if (status.to === 'closed') return 'close';
  if (status.from === 'paused') return 'resume';
  if (status.from === 'closed') return 'reopen';
  return undefined;
}

/** Đã duyệt reached from the work itself (nothing below any more) is a move back, not a confirmation. */
export function isConfirmation(activity: RecordActivity): boolean {
  const status = activity.changes?.fields?.status;
  if (!status || status === 'hidden' || status.to !== 'approved') return false;
  return status.from !== 'active' && status.from !== 'completed';
}

export function activityTag(activity: RecordActivity): {
  readonly key: ActivityTagKey;
  readonly tone: Tone;
} {
  const { action, work, object } = activity;
  const key: ActivityTagKey =
    action === 'record.cancel'
      ? 'cancel'
      : action === 'record.transition'
        ? holdStep(activity)
          ? 'status'
          : object && work
          ? work.tag
          : isConfirmation(activity)
            ? 'confirm'
            : 'status'
        : action === 'record.update'
          ? 'edit'
          : action === 'record.create'
            ? 'create'
            : action === 'print.render'
              ? 'print'
              : action === 'record.emailSent'
                ? 'email'
                : action === 'record.emailReceived'
                  ? 'emailIn'
                : action === 'record.changeOwner'
                  ? 'owner'
                  : action.startsWith('record.assign')
                    ? 'assign'
                    : action === 'approval.reject'
                      ? activity.changes?.details?.ends
                        ? 'rejected'
                        : 'returned'
                      : action.startsWith('approval.')
                        ? 'approval'
                      : action.startsWith('work.')
                        ? 'work'
                        : 'other';
  return { key, tone: TAG_TONES[key] };
}

export const upper = (text: string): string =>
  text.charAt(0).toLocaleUpperCase() + text.slice(1);
