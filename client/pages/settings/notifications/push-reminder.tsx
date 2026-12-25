import { midSentence } from '#lib/day-text';
import { useTranslation } from '@nocobase/i18n/client';
import { BellRing } from 'lucide-react';
import { type ComponentProps, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { usePushReminder } from './use-push-reminder.js';

/**
 * "Gửi lời nhắc", off for the rest of the day once sent. The caller shows it only to people who may change the
 * notification settings (`useNotificationCan().update`): the server refuses anyone else.
 */
export function PushReminderButton({
  size,
  variant,
  className,
}: {
  readonly size?: ComponentProps<typeof PendingButton>['size'];
  readonly variant?: ComponentProps<typeof PendingButton>['variant'];
  readonly className?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const reminder = usePushReminder();
  const waiting = reminder.status?.nextAt ?? null;
  return (
    <PendingButton
      size={size}
      variant={variant}
      className={className}
      busy={reminder.busy}
      disabled={waiting !== null}
      title={
        waiting
          ? t('notificationSettings.pushReminder.next', {
              when: midSentence(relativeTime(waiting, i18n.language)),
            })
          : undefined
      }
      onClick={() => void reminder.send()}
    >
      <BellRing aria-hidden />
      {t(
        waiting
          ? 'notificationSettings.pushReminder.done'
          : 'notificationSettings.pushReminder.send',
      )}
    </PendingButton>
  );
}
