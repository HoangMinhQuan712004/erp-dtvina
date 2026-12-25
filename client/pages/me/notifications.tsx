import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';

import {
  isHidden,
  type Change,
  type Kind,
  type Text,
} from './notification-model.js';
import { PushBanner } from './notification-parts/banner.js';
import { KindsCard } from './notification-parts/kinds-card.js';
import { InboxBlock, Places } from './notification-parts/places.js';
import { usePushDevices } from './use-push-devices.js';

/**
 * Personal settings › Thông báo (mock `storage/ui-workflow/qt-bo-o/mau-ca-nhan/cn-2`, approved 25/12/2026): push on
 * this machine, which news is pushed (eight groups, each switch applies at once), the machines that receive it and the
 * Inbox, which keeps every kind. It reads and saves `/api/notificationSettings/mine`. Until the administrator turns
 * push on for the company, only the Inbox block and one sentence are shown.
 */
export default function NotificationPreferencesPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const push = usePushDevices();
  const [kinds, setKinds] = useState<readonly Kind[] | null>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.request<{ data: Kind[] }>({ path: 'notificationSettings/mine' }).then(
      (reply) => {
        if (active) setKinds(reply.data.filter((kind) => !isHidden(kind.id)));
      },
      () => {
        if (active) setKinds(null);
      },
    );
    return () => {
      active = false;
    };
  }, [api]);

  const text = useCallback(
    (value: Text): string =>
      typeof value === 'string'
        ? value
        : t(value.key, {
            ns: value.ns,
            defaultValue: value.defaultValue ?? value.key,
          }),
    [t],
  );

  const apply = async (changes: readonly Change[]): Promise<void> => {
    if (!changes.length) return;
    setSaving(true);
    let ok = true;
    // A few at a time: each is one small write, and one press may change dozens.
    for (let at = 0; at < changes.length; at += 4)
      await Promise.all(
        changes.slice(at, at + 4).map(async (change) => {
          try {
            const reply = await api.request<{ data: Kind }>({
              path: `notificationSettings/mine/${encodeURIComponent(change.kind)}/channels/${change.channel}`,
              method: 'PUT',
              json: { enabled: change.enabled },
            });
            setKinds((now) =>
              now?.map((item) => (item.id === change.kind ? reply.data : item)),
            );
          } catch {
            // The switch stays where it was.
            ok = false;
          }
        }),
      );
    setSaving(false);
    if (!ok)
      toaster.show({
        type: 'error',
        title: t('personal.me.notify.saveFailed'),
      });
  };

  if (kinds === undefined || push.devices === undefined) return <Loading />;
  if (kinds === null)
    return (
      <p className='text-14 text-muted-foreground p-6'>
        {t('personal.me.notify.loadFailed')}
      </p>
    );
  const offered = kinds.some(
    (kind) => kind.channels.push || kind.channels.email,
  );
  const hasPush =
    push.blocked !== 'unavailable' && kinds.some((kind) => kind.channels.push);

  return (
    <div className='@container flex w-full flex-col gap-[18px] p-3.5 @[640px]:px-[29px] @[640px]:py-[22px]'>
      <h1 className='sr-only'>{t('personal.notifications.title')}</h1>
      {hasPush ? <PushBanner push={push} /> : null}
      {offered ? (
        <div className='grid items-start gap-[18px] @[960px]:grid-cols-[minmax(0,1fr)_430px] @[960px]:gap-x-5'>
          <KindsCard
            kinds={kinds}
            text={text}
            busy={saving}
            onChange={(changes) => void apply(changes)}
          />
          {hasPush ? <Places push={push} /> : <InboxBlock />}
        </div>
      ) : (
        <div className='flex max-w-xl flex-col gap-3'>
          <p className='text-muted-foreground text-14'>
            {t('personal.me.notify.noPush')}
          </p>
          <InboxBlock />
        </div>
      )}
    </div>
  );
}
