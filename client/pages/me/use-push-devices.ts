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
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useHref } from 'react-router';

/**
 * The browsers that receive this person's push notices and what a person does with them: turn this browser on, send a
 * test, pause or resume, remove. It keeps the plugin's browser steps (`@nocobase/app-plugin-notification-web-push/client`:
 * worker, remembered device, unsubscribe) and its `/api/webPush` routes, which answer only the caller's own devices.
 *
 * Kept from the old Thông báo trình duyệt page (now the "Nơi nhận" block of Thông báo): the 20 s limit on
 * `pushManager.subscribe()` (a push service the browser cannot reach leaves it pending forever, an erp2 patch), the
 * permission asked straight from the click (iOS needs it), and the iOS rule that a push works only from an app added to
 * the home screen.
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

/** "iPhone", "Chrome on Windows": the name the list of receiving machines shows. */
function machineName(agent: string): string {
  const phone = /iPhone|iPad|Android/u.exec(agent)?.[0];
  if (phone) return phone;
  const browser = /Edg\//u.test(agent)
    ? 'Edge'
    : /Firefox\//u.test(agent)
      ? 'Firefox'
      : /Chrome\//u.test(agent)
        ? 'Chrome'
        : 'Safari';
  const system = /Windows/u.test(agent)
    ? 'Windows'
    : /Mac OS/u.test(agent)
      ? 'macOS'
      : 'Linux';
  return `${browser}, ${system}`;
}

export type PushBlock = 'unsupported' | 'unavailable' | 'denied' | 'ios' | null;

export interface PushDevices {
  /** `undefined` while loading. */
  readonly devices: readonly PushDevice[] | undefined;
  readonly current: string | null;
  readonly registered: boolean;
  readonly busy: boolean;
  readonly blocked: PushBlock;
  subscribe(): Promise<void>;
  test(device: PushDevice): Promise<void>;
  toggle(device: PushDevice): Promise<void>;
  remove(device: PushDevice): Promise<void>;
}

export function usePushDevices(): PushDevices {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const { session } = useAuthentication();
  const userId = session?.user.id ?? '';
  const base = pushBase(useHref('/'));
  const [devices, setDevices] = useState<readonly PushDevice[]>();
  const [publicKey, setPublicKey] = useState<string | null>();
  const [busy, setBusy] = useState(false);
  const standalone = useMemo(
    () =>
      window.matchMedia?.('(display-mode: standalone)').matches === true ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    [],
  );
  const [denied, setDenied] = useState(
    () =>
      typeof Notification !== 'undefined' &&
      Notification.permission === 'denied',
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

  const supported =
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
  const ios =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/u.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const current = currentDevice(base, userId);
  const registered = (devices ?? []).some((device) => device.id === current);
  const blocked: PushBlock = !supported
    ? 'unsupported'
    : publicKey !== undefined && !publicKey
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

  return {
    devices,
    current,
    registered,
    busy,
    blocked,
    async subscribe() {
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
            name: machineName(navigator.userAgent),
            locale: i18n.language,
            subscription: subscription.toJSON(),
          },
        });
        rememberDevice(base, userId, result.data.id);
        await reload();
        toaster.show({ type: 'success', title: t('personal.push.enabled') });
      } catch (error) {
        fail(
          error,
          (error as { pushTimeout?: boolean })?.pushTimeout
            ? 'timeout'
            : error instanceof ApiClientError &&
                error.reason === 'INVALID_INPUT'
              ? 'invalid'
              : fallback,
        );
      } finally {
        setBusy(false);
      }
    },
    test: (device) =>
      act(
        async () => {
          await api.request({
            method: 'POST',
            path: `webPush/subscriptions/${device.id}/test`,
          });
        },
        'personal.push.testSent',
        'gateway',
      ),
    toggle: (device) =>
      act(async () => {
        await api.request({
          method: 'PATCH',
          path: `webPush/subscriptions/${device.id}`,
          json: { enabled: !device.enabled },
        });
        window.dispatchEvent(new Event('nocobase:push-device'));
      }, 'personal.push.saved'),
    remove: (device) =>
      act(async () => {
        if (device.id === current) await unsubscribeDevice(api, base, userId);
        else
          await api.request({
            method: 'DELETE',
            path: `webPush/subscriptions/${device.id}`,
          });
      }, 'personal.push.saved'),
  };
}
