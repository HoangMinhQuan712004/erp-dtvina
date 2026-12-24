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

export function activityTag(activity: RecordActivity): {
  readonly key: ActivityTagKey;
  readonly tone: Tone;
} {
  const { action, work, object } = activity;
  const key: ActivityTagKey =
    action === 'record.cancel'
      ? 'cancel'
      : action === 'record.transition'
        ? object && work
          ? work.tag
          : statusOf(activity) === 'approved'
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
