import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import {
  currentDevice,
  pushBase,
  registerWorker,
  rememberDevice,
  unsubscribeDevice,
  type PushDevice,
} from '@nocobase/app-plugin-notification-web-push/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Bell, Laptop, Smartphone } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useHref } from 'react-router';

import { ConfirmDialog, TileLead } from '#components/overlay';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { cn } from 'cn';

import { agoText } from '../settings/technical/format.js';

/**
 * Personal settings → Thông báo trình duyệt (docs/design/vong-2-ca-nhan.md). The page draws its own list of the
 * browsers that receive this person's Web Push notifications, because the plugin's `PushPreferences` block brings its
 * own pill buttons, a "·" in the default device name and several explanatory sentences. It keeps the plugin's
 * browser steps (`@nocobase/app-plugin-notification-web-push/client`: worker, remembered device, unsubscribe) and its
 * `/api/webPush` routes, which answer only the caller's own devices, so the page needs no authorization. What a person
 * does here: turn this browser on, send a test, pause or remove a browser.
 *
 * Kept from the plugin's block: the 20 s limit on `pushManager.subscribe()` (a push service the browser cannot reach
 * leaves it pending forever, an erp2 patch), the permission asked straight from the click (iOS needs it), and
 * the iOS rule that a push works only from an app added to the home screen.
 */

const SUBSCRIBE_TIMEOUT_MS = 20_000;

/** Failure reasons the server gives, grouped into the few messages a person can act on. */
const FAILURE: Readonly<Record<string, string>> = {
  PUSH_ENDPOINT: 'invalid',
  PUSH_OWNED: 'invalid',
  PUSH_UNAVAILABLE: 'unavailable',
  PUSH_MISSING: 'expired',
  PUSH_EXPIRED: 'expired',
  PUSH_PAUSED: 'paused',
  PUSH_LIMITED: 'limited',
  PUSH_GATEWAY_LIMITED: 'limited',
  PUSH_NETWORK: 'gateway',
  PUSH_GATEWAY_AUTH: 'gateway',
  PUSH_GATEWAY: 'gateway',
};

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            Object.assign(new Error('Push subscription timed out'), {
              pushTimeout: true,
            }),
          ),
        SUBSCRIBE_TIMEOUT_MS,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

export default function PushDevicesPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const userId = session?.user.id ?? '';
  const base = pushBase(useHref('/'));
  const [devices, setDevices] = useState<readonly PushDevice[]>();
  const [publicKey, setPublicKey] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(
    () =>
      typeof Notification !== 'undefined' &&
      Notification.permission === 'denied',
  );
  const [removing, setRemoving] = useState<PushDevice>();
  const [standalone] = useState(
    () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  );

  const reload = useCallback(async (): Promise<void> => {
    const [list, key] = await Promise.all([
      api.request<{ data: PushDevice[] }>({ path: 'webPush/subscriptions' }),
      api.request<{ data: { publicKey: string | null } }>({
        path: 'webPush/key',
      }),
    ]);
    setDevices(list.data);
    setPublicKey(key.data.publicKey);
  }, [api]);
  useEffect(() => {
    let active = true;
    Promise.all([
      api.request<{ data: PushDevice[] }>({ path: 'webPush/subscriptions' }),
      api.request<{ data: { publicKey: string | null } }>({
        path: 'webPush/key',
      }),
    ]).then(
      ([list, key]) => {
        if (!active) return;
        setDevices(list.data);
        setPublicKey(key.data.publicKey);
      },
      () => {
        if (!active) return;
        setDevices([]);
        setPublicKey(null);
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  if (!devices || publicKey === undefined) return <Loading />;

  const supported =
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
  const ios =
    /iPad|iPhone|iPod/u.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const current = currentDevice(base, userId);
  const registered = devices.some((device) => device.id === current);
  const blocked = !supported
    ? 'unsupported'
    : !publicKey
      ? 'unavailable'
      : denied
        ? 'denied'
        : ios && !standalone
          ? 'ios'
          : null;

  const fail = (error: unknown, fallback: string): void => {
    const reason =
      error instanceof ApiClientError && error.reason
        ? FAILURE[error.reason]
        : undefined;
    toaster.show({
      type: 'error',
      title: t(`personal.push.error.${reason ?? fallback}`),
    });
  };
  const act = async (
    work: () => Promise<void>,
    done: string,
    fallback = 'failed',
  ): Promise<void> => {
    setBusy(true);
    try {
      await work();
      await reload();
      toaster.show({ type: 'success', title: t(done) });
    } catch (error) {
      fail(error, fallback);
      if (
        error instanceof ApiClientError &&
        (error.reason === 'PUSH_EXPIRED' || error.reason === 'PUSH_MISSING')
      )
        await reload().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const subscribe = async (): Promise<void> => {
    // The permission is asked straight from the click, before any network work (iOS requires it).
    setBusy(true);
    let fallback = 'browserFailed';
    try {
      const permission = await Notification.requestPermission();
      setDenied(permission === 'denied');
      if (permission !== 'granted') return;
      const registration = await withTimeout(registerWorker(base));
      await withTimeout(navigator.serviceWorker.ready);
      const key = Uint8Array.from(
        atob((publicKey ?? '').replace(/-/gu, '+').replace(/_/gu, '/')),
        (char) => char.charCodeAt(0),
      );
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await withTimeout(
          registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: key,
          }),
        ));
      fallback = 'failed';
      const result = await api.request<{ data: { id: string } }>({
        method: 'POST',
        path: 'webPush/subscriptions',
        json: {
          name: `${navigator.platform || 'Browser'} ${new Date().toLocaleDateString(i18n.language)}`,
          locale: i18n.language,
          subscription: subscription.toJSON(),
        },
      });
      rememberDevice(base, userId, result.data.id);
      await reload();
      toaster.show({
        type: 'success',
        title: t('personal.push.enabled'),
      });
    } catch (error) {
      fail(
        error,
        (error as { pushTimeout?: boolean })?.pushTimeout
          ? 'timeout'
          : error instanceof ApiClientError && error.reason === 'INVALID_INPUT'
            ? 'invalid'
            : fallback,
      );
    } finally {
      setBusy(false);
    }
  };

  const ordered = [...devices].sort(
    (a, b) => Number(b.id === current) - Number(a.id === current),
  );

  return (
    <PageContainer className='max-w-4xl'>
      <PageHeader title={t('personal.push.title')} />
      <section className='overflow-hidden rounded-lg border bg-card'>
        <header className='flex flex-wrap items-center gap-3 border-b p-4'>
          <IconTile icon={Bell} tone='blue' size={40} />
          <div className='flex min-w-40 flex-1 flex-col'>
            <h2 className='text-sm font-semibold'>
              {t('personal.push.devices')}
            </h2>
            <span className='text-sm text-muted-foreground'>
              {devices.length === 0
                ? t('personal.push.none')
                : t('personal.push.count', {
                    total: devices.length,
                    active: devices.filter((device) => device.enabled).length,
                  })}
            </span>
          </div>
          {!registered ? (
            <Button
              disabled={busy || blocked !== null}
              className='pointer-coarse:min-h-11 max-sm:w-full'
              onClick={() => void subscribe()}
            >
              {t('personal.push.enable')}
            </Button>
          ) : null}
        </header>
        {blocked ? (
          <p
            role='status'
            className='border-b bg-tone-amber-surface px-4 py-2.5 text-sm text-tone-amber-foreground'
          >
            {t(`personal.push.blocked.${blocked}`)}
          </p>
        ) : null}
        <ul>
          {ordered.map((device) => (
            <li
              key={device.id}
              data-testid='push-device'
              className='flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3 last:border-b-0'
            >
              <IconTile
                icon={
                  /iPhone|iPad|Android|Mobile/u.test(device.name)
                    ? Smartphone
                    : Laptop
                }
                tone={device.id === current ? 'green' : 'slate'}
                size={32}
              />
              <div className='flex min-w-40 flex-1 flex-col'>
                <span className='flex flex-wrap items-center gap-x-2 text-sm font-medium'>
                  <span className='break-words'>
                    {device.name.replace(/ · /gu, ' ')}
                  </span>
                  {device.id === current ? (
                    <span className='text-xs font-semibold text-tone-green-foreground'>
                      {t('personal.push.thisBrowser')}
                    </span>
                  ) : null}
                </span>
                <span className='flex flex-wrap gap-x-4 text-xs text-muted-foreground'>
                  <span
                    className={cn(
                      'font-semibold',
                      device.enabled
                        ? 'text-tone-green-foreground'
                        : 'text-muted-foreground',
                    )}
                  >
                    {device.enabled
                      ? t('personal.push.active')
                      : t('personal.push.paused')}
                  </span>
                  <span>{agoText(device.createdAt, i18n.language)}</span>
                </span>
              </div>
              <div className='flex flex-wrap gap-2 max-sm:w-full'>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={busy || !device.enabled}
                  className='pointer-coarse:min-h-11 max-sm:flex-1'
                  onClick={() =>
                    void act(
                      async () => {
                        await api.request({
                          method: 'POST',
                          path: `webPush/subscriptions/${device.id}/test`,
                        });
                      },
                      'personal.push.testSent',
                      'gateway',
                    )
                  }
                >
                  {t('personal.push.test')}
                </Button>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={busy}
                  className='pointer-coarse:min-h-11 max-sm:flex-1'
                  onClick={() =>
                    void act(async () => {
                      await api.request({
                        method: 'PATCH',
                        path: `webPush/subscriptions/${device.id}`,
                        json: { enabled: !device.enabled },
                      });
                      window.dispatchEvent(new Event('nocobase:push-device'));
                    }, 'personal.push.saved')
                  }
                >
                  {device.enabled
                    ? t('personal.push.pause')
                    : t('personal.push.resume')}
                </Button>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={busy}
                  className='text-destructive pointer-coarse:min-h-11 max-sm:flex-1'
                  onClick={() => setRemoving(device)}
                >
                  {t('personal.push.remove')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <ConfirmDialog
        open={removing !== undefined}
        onClose={() => setRemoving(undefined)}
        title={t('personal.push.removeTitle', { name: removing?.name ?? '' })}
        lead={<TileLead icon={Bell} tone='rose' />}
        description={t('personal.push.removeText')}
        confirmLabel={t('personal.push.remove')}
        pendingLabel={t('personal.push.removing')}
        busy={busy}
        onConfirm={() => {
          const device = removing;
          if (!device) return;
          void act(async () => {
            if (device.id === current)
              await unsubscribeDevice(api, base, userId);
            else
              await api.request({
                method: 'DELETE',
                path: `webPush/subscriptions/${device.id}`,
              });
            setRemoving(undefined);
          }, 'personal.push.saved');
        }}
      />
    </PageContainer>
  );
}
