import { useApiClient } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import {
  currentDevice,
  pushBase,
  PushPreferences,
  type PushDevice,
} from '@nocobase/app-plugin-notification-web-push/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import {
  BellRingIcon,
  GlobeIcon,
  MonitorSmartphoneIcon,
  RadioIcon,
} from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { useHref } from 'react-router';

import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { StatTile } from '#components/stat-tile';
import { SHELL_PAGE_TONES } from '#lib/module-tone';

/**
 * Route `/account/push-devices`: each signed-in person subscribes, pauses, tests or removes the browsers that receive
 * their Web Push notifications. The plugin's `/api/webPush` endpoints answer only the caller's own devices, so the page
 * needs no page authorization of its own. It is reached from the account menu.
 *
 * Application change (docs/design/visual-language.md, bước 3): the header carries the page's identity (rose, the
 * personal notifications' tone) and three figures: devices registered, devices receiving, and what this browser does.
 * They read the plugin's own query (`['push-devices', userId]`, `GET /api/webPush/subscriptions`), so they change the
 * moment the plugin's controls below change a device. The plugin's block stays as it is, in a readable column.
 */
export default function PushDevicesPage(): ReactElement {
  const { t } = useTranslation();
  return (
    <PageContainer>
      <PageHeader
        icon={BellRingIcon}
        tone={SHELL_PAGE_TONES.pushDevices}
        title={t('pushDevices.title')}
        description={t('pushDevices.description')}
        stats={<PushFigures />}
      />
      <div className='max-w-2xl'>
        <PushPreferences />
      </div>
    </PageContainer>
  );
}

type BrowserState =
  'receiving' | 'paused' | 'notRegistered' | 'blocked' | 'unsupported';

function PushFigures(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const { session } = useAuthentication();
  // The page sits behind the signed-in shell; the plugin's own block reads the same id.
  const userId = session?.user.id ?? '';
  const base = pushBase(useHref('/'));
  // The same query as the plugin's device list, so both read one cached answer.
  const devices = useQuery({
    queryKey: ['push-devices', userId],
    queryFn: async () =>
      (
        await api.request<{ data: PushDevice[] }>({
          path: 'webPush/subscriptions',
        })
      ).data,
  });
  const number = useMemo(
    () => new Intl.NumberFormat(i18n.language),
    [i18n.language],
  );
  const list = devices.data;
  const total = list?.length;
  const enabled = list?.filter((device) => device.enabled).length;
  const current = currentDevice(base, userId);
  const mine = list?.find((device) => device.id === current);
  const supported =
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
  const browser: BrowserState | undefined = !supported
    ? 'unsupported'
    : Notification.permission === 'denied'
      ? 'blocked'
      : list === undefined
        ? undefined
        : mine
          ? mine.enabled
            ? 'receiving'
            : 'paused'
          : 'notRegistered';
  const figure = (value: number | undefined) =>
    value === undefined ? '–' : number.format(value);

  return (
    <>
      <StatTile
        icon={MonitorSmartphoneIcon}
        tone={SHELL_PAGE_TONES.pushDevices}
        label={t('pushDevices.stats.devices')}
        value={figure(total)}
        hint={t('pushDevices.stats.devicesHint')}
      />
      <StatTile
        icon={RadioIcon}
        tone='green'
        label={t('pushDevices.stats.enabled')}
        value={figure(enabled)}
        hint={
          total !== undefined && enabled !== undefined && total > enabled
            ? t('pushDevices.stats.enabledPaused', {
                count: total - enabled,
                total: number.format(total - enabled),
              })
            : total === 0
              ? t('pushDevices.stats.enabledNone')
              : t('pushDevices.stats.enabledHint')
        }
      />
      <StatTile
        icon={GlobeIcon}
        tone='blue'
        label={t('pushDevices.stats.browser')}
        value={browser ? t(`pushDevices.stats.browserState.${browser}`) : '–'}
        hint={
          browser ? t(`pushDevices.stats.browserHint.${browser}`) : undefined
        }
      />
    </>
  );
}
