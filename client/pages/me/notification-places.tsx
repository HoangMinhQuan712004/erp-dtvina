import { useTranslation } from '@nocobase/i18n/client';
import type { PushDevice } from '@nocobase/app-plugin-notification-web-push/client';
import { BellRing, Inbox, Laptop, Mail, Send, Smartphone } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { IconTile } from '#components/icon-tile';
import { ConfirmDialog, TileLead } from '#components/overlay';
import { RowActions } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { cn } from 'cn';

import { agoText } from '../settings/technical/format.js';
import { SectionTitle } from './parts.js';
import type { PushDevices } from './use-push-devices.js';

/**
 * "Nơi nhận" of the Thông báo page (ca-nhan-v4/ghi-chu.md): the Inbox, each browser that receives push notices
 * (Gửi thử, Tạm dừng or Bật lại, Gỡ in the menu) and the email address. Replaces the old "Thông báo trình duyệt" page.
 */
export function NotificationPlaces({
  push,
  email,
}: {
  readonly push: PushDevices;
  readonly email: string | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [removing, setRemoving] = useState<PushDevice>();
  const devices = [...(push.devices ?? [])].sort(
    (a, b) => Number(b.id === push.current) - Number(a.id === push.current),
  );
  return (
    <section
      aria-label={t('personal.me.notify.places')}
      className='flex flex-col gap-2'
    >
      <SectionTitle>{t('personal.me.notify.places')}</SectionTitle>
      <ul className='bg-card overflow-hidden rounded-lg border'>
        <Place
          icon={Inbox}
          title={t('personal.notifications.channel.inbox')}
          sub={t('personal.me.notify.inboxAlways')}
          action={
            <Link
              to='/inbox'
              className='text-primary text-13 inline-flex items-center font-medium hover:underline pointer-coarse:min-h-11'
            >
              {t('personal.me.notify.open')}
            </Link>
          }
        />
        {devices.map((device) => (
          <Place
            key={device.id}
            testId='push-device'
            icon={
              /iPhone|iPad|Android|Mobile/u.test(device.name)
                ? Smartphone
                : Laptop
            }
            title={device.name.replace(/ · /gu, ' ')}
            badge={
              device.enabled ? undefined : (
                <StatusBadge tone='danger' size='sm'>
                  {t('personal.push.paused')}
                </StatusBadge>
              )
            }
            sub={
              device.id === push.current
                ? t('personal.me.notify.pushThis')
                : t('personal.me.notify.pushOther', {
                    ago: agoText(device.createdAt, i18n.language),
                  })
            }
            action={
              <span className='flex items-center gap-2'>
                {device.enabled ? (
                  <Button
                    variant='outline'
                    size='sm'
                    disabled={push.busy}
                    className='pointer-coarse:min-h-11'
                    onClick={() => void push.test(device)}
                  >
                    <Send aria-hidden />
                    {t('personal.push.test')}
                  </Button>
                ) : (
                  <Button
                    variant='outline'
                    size='sm'
                    disabled={push.busy}
                    className='pointer-coarse:min-h-11'
                    onClick={() => void push.toggle(device)}
                  >
                    {t('personal.push.resume')}
                  </Button>
                )}
                <RowActions
                  label={t('personal.me.notify.deviceActions', {
                    name: device.name.replace(/ · /gu, ' '),
                  })}
                  actions={[
                    device.enabled && {
                      key: 'pause',
                      label: t('personal.push.pause'),
                      disabled: push.busy,
                      onClick: () => void push.toggle(device),
                    },
                    {
                      key: 'remove',
                      label: t('personal.push.remove'),
                      destructive: true,
                      disabled: push.busy,
                      onClick: () => setRemoving(device),
                    },
                  ]}
                />
              </span>
            }
          />
        ))}
        {push.devices && !push.registered ? (
          <Place
            icon={BellRing}
            title={t('personal.me.notify.pushNone')}
            sub={
              push.blocked
                ? t(`personal.push.blocked.${push.blocked}`)
                : t('personal.me.notify.pushNoneSub')
            }
            warn={push.blocked !== null}
            action={
              push.blocked ? undefined : (
                <Button
                  size='sm'
                  disabled={push.busy}
                  className='pointer-coarse:min-h-11'
                  onClick={() => void push.subscribe()}
                >
                  {t('personal.push.enable')}
                </Button>
              )
            }
          />
        ) : null}
        {email ? (
          <Place
            icon={Mail}
            title={t('personal.notifications.channel.email')}
            sub={t('personal.me.notify.emailTo', { email })}
          />
        ) : null}
      </ul>
      <ConfirmDialog
        open={removing !== undefined}
        onClose={() => setRemoving(undefined)}
        title={t('personal.push.removeTitle', { name: removing?.name ?? '' })}
        lead={<TileLead icon={BellRing} tone='rose' />}
        description={t('personal.push.removeText')}
        confirmLabel={t('personal.push.remove')}
        pendingLabel={t('personal.push.removing')}
        busy={push.busy}
        onConfirm={() => {
          const device = removing;
          if (!device) return;
          void push.remove(device).then(() => setRemoving(undefined));
        }}
      />
    </section>
  );
}

function Place({
  icon,
  title,
  sub,
  badge,
  action,
  warn = false,
  testId,
}: {
  readonly icon: Parameters<typeof IconTile>[0]['icon'];
  readonly title: string;
  readonly sub: string;
  readonly badge?: ReactElement;
  readonly action?: ReactElement;
  readonly warn?: boolean;
  readonly testId?: string;
}): ReactElement {
  return (
    <li
      data-testid={testId}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-3 last:border-b-0',
        warn && 'bg-tone-amber-surface',
      )}
    >
      <IconTile icon={icon} tone={warn ? 'amber' : 'blue'} size={32} />
      <div className='flex min-w-0 flex-1 basis-40 flex-col gap-0.5'>
        <span className='text-14 flex flex-wrap items-center gap-x-2 font-semibold wrap-anywhere'>
          {title}
          {badge}
        </span>
        <span className='text-12 text-muted-foreground wrap-anywhere'>
          {sub}
        </span>
      </div>
      {action}
    </li>
  );
}
