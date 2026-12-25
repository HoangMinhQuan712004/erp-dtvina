import { midSentence } from '#lib/day-text';
import {
  SubmissionController,
  useApiClient,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BellOff, Info, RadioTower, Send } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { StatusBadge } from '#components/status-badge';
import { Switch } from '#components/ui/switch';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { SettingsModulePage } from '../settings-module-page.js';
import { ConfirmAction, SettingsError, SettingsLoading } from '../shared.js';
import { useChannels, useNotificationCan } from './data.js';
import { PushReminderButton } from './push-reminder.js';
import { usePushReminder } from './use-push-reminder.js';
import {
  CHANNEL_LOOK,
  paths,
  statusOf,
  TYPES_PATH,
  type Channel,
  type ChannelKey,
} from './model.js';
import { TOUCH_SWITCH } from './touch.js';
import { testBlock, useTestRun } from './test-run.js';
import { TestResults } from './test-send.js';

const PROVIDER_KEYS: Readonly<Record<string, string>> = {
  'in-app': 'notificationSettings.provider.inApp',
  'web-push': 'notificationSettings.provider.webPush',
  smtp: 'notificationSettings.provider.smtp',
  resend: 'notificationSettings.provider.resend',
  email: 'notificationSettings.provider.email',
};

/**
 * Tab "Kênh gửi" (cai-dat-5-man-v2, "05-thong-bao-kenh-gui"): it answers "do notices reach people?". The suggestion at the
 * top counts the people who receive no push on any device and sends them a reminder in the Inbox; each channel is a row
 * with how many people it reaches of all of them (the whole company, never only the viewer) and how many kinds use it,
 * its switch (asked first when turning it off; the kinds' own switches are kept) and a short fixed test message that
 * goes to the person who clicks. Where the channel is configured (mail server, push keys) is the server's configuration
 * file: the API returns none of it and the page shows none of it.
 */
export default function NotificationChannelsPage(): ReactElement {
  const { t } = useTranslation();
  const channels = useChannels();
  const can = useNotificationCan();
  const { setItems } = channels;
  return (
    <SettingsModulePage>
      {channels.error && !channels.items ? (
        <SettingsError error={channels.error} retry={channels.reload} />
      ) : !channels.items ? (
        <SettingsLoading />
      ) : channels.items.length === 0 ? (
        <EmptyState
          icon={RadioTower}
          tone='green'
          title={t('notificationSettings.channels.emptyTitle')}
          description={t('notificationSettings.channels.emptyDescription')}
        />
      ) : (
        <div className='grid gap-4'>
          {can.update ? <ReminderSuggestion /> : null}
          <ul
            data-slot='notification-channels'
            className='divide-y overflow-hidden rounded-xl border bg-card'
          >
            {channels.items.map((item) => (
              <li key={item.channel} className='min-w-0'>
                <ChannelRow
                  channel={item}
                  canUpdate={can.update}
                  canTest={can.test}
                  canLogs={can.logs}
                  onChanged={(saved) =>
                    setItems((old) =>
                      old?.map((entry) =>
                        entry.channel === saved.channel ? saved : entry,
                      ),
                    )
                  }
                  reload={channels.reload}
                />
              </li>
            ))}
          </ul>
          <p className='flex items-start gap-2 text-sm text-muted-foreground'>
            <Info aria-hidden className='mt-0.5 size-4 shrink-0' />
            {t('notificationSettings.channels.configNote')}
          </p>
        </div>
      )}
    </SettingsModulePage>
  );
}

/**
 * The one suggestion of the tab: people who receive no push on any device, and the button that reminds them in the
 * Inbox. Shown only while push is set up and somebody has no device; "Để sau" hides it until the page is opened again.
 */
function ReminderSuggestion(): ReactElement | null {
  const { t } = useTranslation();
  const reminder = usePushReminder();
  const [later, setLater] = useState(false);
  const status = reminder.status;
  if (later || !status?.configured || status.withoutDevice === 0) return null;
  return (
    <section
      aria-label={t('settingsAttention.push.label')}
      data-slot='push-reminder-suggestion'
      className='flex gap-3 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) p-4'
    >
      <BellOff
        aria-hidden
        className='mt-0.5 size-5 shrink-0 text-(--status-warning)'
      />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <p className='text-xs font-medium text-(--status-warning)'>
          {t('settingsAttention.push.label')}
        </p>
        <h2 className='text-16 font-semibold'>
          {t('settingsAttention.push.say', { count: status.withoutDevice })}
        </h2>
        <p className='text-sm text-muted-foreground'>
          {t('notificationSettings.pushReminder.effect', {
            count: status.withoutDevice,
          })}
        </p>
        <div className='mt-2 flex flex-wrap items-center gap-2'>
          <PushReminderButton className='pointer-coarse:h-11' />
          <Button
            variant='outline'
            className='pointer-coarse:h-11'
            onClick={() => setLater(true)}
          >
            {t('settingsAttention.later')}
          </Button>
        </div>
      </div>
    </section>
  );
}

/** The figures under a channel's name: how many of everyone it reaches, and how many kinds go through it. */
function ChannelFacts({
  channel,
}: {
  readonly channel: Channel;
}): ReactElement | null {
  const { t } = useTranslation();
  const people = channel.recipients;
  if (!channel.configured) return null;
  const missing = people ? people.total - people.reached : 0;
  return (
    <span className='text-sm text-muted-foreground' data-slot='channel-facts'>
      {people ? (
        <>
          <strong className='font-semibold text-foreground'>
            {people.reached}
          </strong>{' '}
          {t(`notificationSettings.channels.reach.${channel.channel}`, {
            total: people.total,
          })}
          {channel.channel === 'email' && missing > 0 ? (
            <>
              {', '}
              <Link
                to='/settings/users'
                className='text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
              >
                {t('notificationSettings.channels.noEmail', { count: missing })}
              </Link>
            </>
          ) : null}
          {', '}
        </>
      ) : null}
      <Link
        to={TYPES_PATH}
        className='underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
      >
        <strong className='font-semibold text-foreground'>
          {channel.scenarios.effective}
        </strong>{' '}
        {t('notificationSettings.channels.kinds', {
          supported: channel.scenarios.supported,
        })}
      </Link>
    </span>
  );
}

function ChannelRow({
  channel,
  canUpdate,
  canTest,
  canLogs,
  onChanged,
  reload,
}: {
  readonly channel: Channel;
  readonly canUpdate: boolean;
  readonly canTest: boolean;
  readonly canLogs: boolean;
  readonly onChanged: (channel: Channel) => void;
  readonly reload: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const look = CHANNEL_LOOK[channel.channel];
  const name = t(`notificationSettings.channel.${channel.channel}`);
  const controllerRef = useRef(new SubmissionController());
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const test = useTestRun({ canLogs });
  const running = channel.configured && channel.enabled;
  const block = testBlock(undefined, channel.channel, channel);
  const titleId = `notification-channel-${channel.channel}`;

  const save = async (enabled: boolean) => {
    setBusy(true);
    try {
      const saved = await controllerRef.current.run(
        { channel: channel.channel, enabled },
        (key, signal) =>
          api
            .request<{ data: Channel }>({
              path: paths.channel(channel.channel),
              method: 'PUT',
              headers: { 'Idempotency-Key': key },
              json: { enabled },
              signal,
            })
            .then(({ data }) => data),
      );
      if (!saved) return;
      onChanged(saved);
      toaster.show({
        type: 'success',
        title: t(
          enabled
            ? 'notificationSettings.channels.turnedOn'
            : 'notificationSettings.channels.turnedOff',
          { channel: name },
        ),
      });
    } catch (error) {
      toaster.show({
        type: 'error',
        title:
          statusOf(error) === 403
            ? t('notificationSettings.switch.denied')
            : t('notificationSettings.channels.failed', { channel: name }),
      });
      const status = statusOf(error);
      if (status === undefined || status >= 500) {
        controllerRef.current = new SubmissionController();
        reload();
      }
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  const status = (
    <StatusBadge
      tone={
        !channel.configured
          ? 'warning'
          : channel.enabled
            ? 'success'
            : 'neutral'
      }
      size='sm'
    >
      {t(
        !channel.configured
          ? 'notificationSettings.channelState.notConfigured'
          : channel.enabled
            ? 'notificationSettings.channelState.running'
            : 'notificationSettings.channelState.off',
      )}
    </StatusBadge>
  );

  return (
    <article
      aria-labelledby={titleId}
      className='flex flex-col gap-3 p-3.5 sm:px-4'
    >
      <div className='flex flex-wrap items-center gap-x-4 gap-y-3'>
        <div className='flex min-w-0 flex-1 basis-72 items-start gap-3'>
          <IconTile icon={look.icon} tone={look.tone} size={40} />
          <div className='grid min-w-0 gap-0.5'>
            <h2
              id={titleId}
              className='flex flex-wrap items-center gap-2 text-sm font-semibold break-words'
            >
              {name}
              {/* The switch beside says "Đang gửi"; the badge speaks only when the channel is off or not set up. */}
              {channel.configured && channel.enabled ? null : status}
            </h2>
            {channel.provider ? (
              <span className='text-sm text-muted-foreground'>
                {t(PROVIDER_KEYS[channel.provider] ?? channel.provider, {
                  defaultValue: channel.provider,
                })}
              </span>
            ) : null}
            <ChannelFacts channel={channel} />
          </div>
        </div>
        <div className='flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:w-full max-sm:justify-between max-sm:pl-12'>
          {canUpdate ? (
            <label className='flex min-h-11 items-center gap-2 text-sm text-muted-foreground md:min-h-9 pointer-coarse:min-h-11'>
              <Switch
                aria-label={t('notificationSettings.channels.switch', {
                  channel: name,
                })}
                className={TOUCH_SWITCH}
                checked={channel.enabled}
                disabled={busy}
                aria-busy={busy || undefined}
                onCheckedChange={(checked) => {
                  if (checked) void save(true);
                  else setAsking(true);
                }}
              />
              {t(
                channel.enabled
                  ? 'notificationSettings.channels.sending'
                  : 'notificationSettings.channels.stopped',
              )}
            </label>
          ) : null}
          {canTest ? (
            <PendingButton
              variant='outline'
              size='sm'
              className='pointer-coarse:h-11 max-sm:flex-1'
              busy={test.submitting}
              disabled={
                block !== null || Boolean(test.state.waitSeconds) || !running
              }
              onClick={() => void test.send(paths.channelTest(channel.channel))}
            >
              <Send aria-hidden />
              {t('notificationSettings.channels.testToMe')}
            </PendingButton>
          ) : null}
        </div>
      </div>

      {!channel.configured ? (
        <p className='pl-12 text-sm text-muted-foreground'>
          {t(
            `notificationSettings.channels.notConfiguredHint.${channel.channel}`,
          )}
        </p>
      ) : null}

      {canTest && block ? (
        <p className='pl-12 text-xs text-muted-foreground'>
          {t(`notificationSettings.test.reason.${block}`)}
          {block === 'NO_DEVICE' ? (
            <>
              {' '}
              <Link
                to='/me/push-devices'
                className='font-medium text-primary underline-offset-4 hover:underline'
              >
                {t('notificationSettings.test.myDevices')}
              </Link>
            </>
          ) : null}
        </p>
      ) : canTest && !running && channel.configured ? (
        <p className='pl-12 text-xs text-muted-foreground'>
          {t('notificationSettings.channels.testOff')}
        </p>
      ) : null}
      {canTest ? (
        <div className='pl-12 empty:hidden'>
          <TestResults state={test.state} canLogs={canLogs} />
        </div>
      ) : null}

      {channel.updatedAt ? (
        <p className='pl-12 text-xs text-muted-foreground'>
          {t('notificationSettings.content.lastEdit', {
            name:
              channel.updatedBy?.name ??
              t('notificationSettings.content.someone'),
            when: midSentence(relativeTime(channel.updatedAt, i18n.language)),
          })}
        </p>
      ) : null}

      <ConfirmAction
        open={asking}
        busy={busy}
        title={t('notificationSettings.channels.offTitle', { channel: name })}
        description={t('notificationSettings.channels.offDescription', {
          channel: name,
        })}
        confirmLabel={t('notificationSettings.channels.offConfirm')}
        onCancel={() => setAsking(false)}
        onConfirm={() => void save(false)}
      />
    </article>
  );
}

export type { ChannelKey };
