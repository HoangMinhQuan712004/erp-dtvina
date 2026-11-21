import {
  SubmissionController,
  useApiClient,
  useToaster,
} from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileCog, RadioTower, Send } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { Switch } from '#components/ui/switch';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { SettingsModulePage } from '../settings-module-page.js';
import { ConfirmAction, SettingsError, SettingsLoading } from '../shared.js';
import { useChannels, useNotificationCan } from './data.js';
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
 * Tab "Kênh gửi" (docs/design/notification-settings.md): one card per channel with its state, how many scenarios use
 * it, the viewer's own devices or address, the switch that stops it for every scenario (asked first; the scenarios'
 * own switches are kept) and a short fixed test message to oneself. Where the channel is configured (mail server, push
 * keys) is the server's configuration file: the API returns none of it and the page shows none of it.
 */
export default function NotificationChannelsPage(): ReactElement {
  const { t } = useTranslation();
  const channels = useChannels();
  const can = useNotificationCan();
  const { setItems } = channels;
  return (
    <SettingsModulePage
      description={t('notificationSettings.channels.description')}
    >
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
          <ul className='grid gap-3 md:grid-cols-2 xl:grid-cols-3'>
            {channels.items.map((item) => (
              <li key={item.channel} className='min-w-0'>
                <ChannelCard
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
            <FileCog aria-hidden className='mt-0.5 size-4 shrink-0' />
            {t('notificationSettings.channels.configNote')}
          </p>
        </div>
      )}
    </SettingsModulePage>
  );
}

function ChannelCard({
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

  return (
    <article
      aria-labelledby={titleId}
      className='flex h-full flex-col gap-4 rounded-xl border bg-card p-4'
    >
      <header className='flex items-start gap-3'>
        <IconTile icon={look.icon} tone={look.tone} size={40} />
        <div className='grid min-w-0 flex-1 gap-1'>
          <h2 id={titleId} className='text-base font-semibold break-words'>
            {name}
          </h2>
          <span className='flex flex-wrap items-center gap-2'>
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
            {channel.provider ? (
              <span className='text-xs text-muted-foreground'>
                {t(PROVIDER_KEYS[channel.provider] ?? channel.provider, {
                  defaultValue: channel.provider,
                })}
              </span>
            ) : null}
          </span>
        </div>
      </header>

      <dl className='grid gap-2 text-sm'>
        <div className='flex flex-wrap justify-between gap-x-3'>
          <dt className='text-muted-foreground'>
            {t('notificationSettings.channels.scenarios')}
          </dt>
          <dd className='tabular-nums'>
            <Link
              to={TYPES_PATH}
              className='font-medium text-foreground underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
            >
              {t('notificationSettings.channels.scenariosValue', {
                effective: channel.scenarios.effective,
                supported: channel.scenarios.supported,
              })}
            </Link>
          </dd>
        </div>
        {channel.devices ? (
          <div className='flex flex-wrap justify-between gap-x-3'>
            <dt className='text-muted-foreground'>
              {t('notificationSettings.channels.devices')}
            </dt>
            <dd className='tabular-nums'>
              {t('notificationSettings.channels.devicesValue', {
                mine: channel.devices.mine,
                total: channel.devices.total,
              })}
            </dd>
          </div>
        ) : null}
        {channel.myAddress !== undefined ? (
          <div className='flex flex-wrap justify-between gap-x-3'>
            <dt className='text-muted-foreground'>
              {t('notificationSettings.channels.myAddress')}
            </dt>
            <dd>
              {t(
                channel.myAddress
                  ? 'notificationSettings.channels.hasAddress'
                  : 'notificationSettings.channels.noAddress',
              )}
            </dd>
          </div>
        ) : null}
      </dl>

      {!channel.configured ? (
        <p className='text-sm text-muted-foreground'>
          {t(
            `notificationSettings.channels.notConfiguredHint.${channel.channel}`,
          )}
        </p>
      ) : null}

      {channel.updatedAt ? (
        <p className='text-xs text-muted-foreground'>
          {t('notificationSettings.content.lastEdit', {
            name:
              channel.updatedBy?.name ??
              t('notificationSettings.content.someone'),
            when: relativeTime(channel.updatedAt, i18n.language),
          })}
        </p>
      ) : null}

      <div className='mt-auto grid gap-3 border-t pt-3'>
        {canUpdate ? (
          <label className='flex min-h-11 items-center justify-between gap-3 text-sm md:min-h-9 pointer-coarse:min-h-11'>
            <span>
              {t('notificationSettings.channels.switch', { channel: name })}
            </span>
            <Switch
              className={TOUCH_SWITCH}
              checked={channel.enabled}
              disabled={busy}
              aria-busy={busy || undefined}
              onCheckedChange={(checked) => {
                if (checked) void save(true);
                else setAsking(true);
              }}
            />
          </label>
        ) : null}
        {canTest ? (
          <div className='grid gap-2'>
            <PendingButton
              variant='outline'
              className='justify-self-start'
              busy={test.submitting}
              disabled={
                block !== null || Boolean(test.state.waitSeconds) || !running
              }
              onClick={() => void test.send(paths.channelTest(channel.channel))}
            >
              <Send aria-hidden />
              {t('notificationSettings.channels.test')}
            </PendingButton>
            {block ? (
              <p className='text-xs text-muted-foreground'>
                {t(`notificationSettings.test.reason.${block}`)}
                {block === 'NO_DEVICE' ? (
                  <>
                    {' '}
                    <Link
                      to='/account/push-devices'
                      className='font-medium text-primary underline-offset-4 hover:underline'
                    >
                      {t('notificationSettings.test.myDevices')}
                    </Link>
                  </>
                ) : null}
              </p>
            ) : !running ? (
              <p className='text-xs text-muted-foreground'>
                {t('notificationSettings.channels.testOff')}
              </p>
            ) : null}
            <TestResults state={test.state} canLogs={canLogs} />
          </div>
        ) : null}
      </div>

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
