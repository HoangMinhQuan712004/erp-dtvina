import { midSentence } from '#lib/day-text';
import type { PushDevice } from '@nocobase/app-plugin-notification-web-push/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Bell, Laptop, Smartphone, type LucideIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { ConfirmDialog, TileLead } from '#components/overlay';
import { RowActions } from '#components/row-actions';
import { TONE_CLASSES, type Tone } from '#components/tone';
import { Button } from '#components/ui/button';

import { agoText } from '../../settings/technical/format.js';
import type { PushDevices } from '../use-push-devices.js';

const ROW_BUTTON =
  'bg-card h-11 shrink-0 rounded-[8px] px-3 text-[14.5px] font-semibold @[640px]:h-[32px] @[640px]:text-13 pointer-coarse:h-11';

/** The machines that receive push, then the Inbox. */
export function Places({ push }: { readonly push: PushDevices }): ReactElement {
  const { t, i18n } = useTranslation();
  const [removing, setRemoving] = useState<PushDevice>();
  const name = (device: PushDevice) => device.name.replace(/ · /gu, ' ');
  const devices = [...(push.devices ?? [])].sort(
    (a, b) => Number(b.id === push.current) - Number(a.id === push.current),
  );
  return (
    <div className='flex min-w-0 flex-col gap-[18px]'>
      {devices.length ? (
        <Block title={t('personal.me.notify.machines')}>
          {devices.map((device) => (
            <Place
              key={device.id}
              testId='push-device'
              icon={
                /iPhone|iPad|Android/u.test(device.name) ? Smartphone : Laptop
              }
              tone={device.enabled ? 'green' : 'slate'}
              title={name(device)}
              sub={
                device.enabled
                  ? t('personal.me.notify.since', {
                      ago: midSentence(agoText(
                        device.createdAt,
                        i18n.language,
                      )).toLocaleLowerCase(i18n.language),
                    })
                  : t('personal.push.paused')
              }
            >
              {device.enabled ? (
                <Button
                  type='button'
                  variant='outline'
                  disabled={push.busy}
                  className={ROW_BUTTON}
                  onClick={() => void push.test(device)}
                >
                  {t('personal.push.test')}
                </Button>
              ) : null}
              <RowActions
                label={t('personal.me.notify.deviceActions', {
                  name: name(device),
                })}
                actions={[
                  {
                    key: 'toggle',
                    label: t(
                      device.enabled
                        ? 'personal.push.pause'
                        : 'personal.push.resume',
                    ),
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
            </Place>
          ))}
        </Block>
      ) : null}
      <InboxBlock />
      <ConfirmDialog
        open={removing !== undefined}
        onClose={() => setRemoving(undefined)}
        title={t('personal.push.removeTitle', {
          name: removing ? name(removing) : '',
        })}
        lead={<TileLead icon={Bell} tone='rose' />}
        description={t('personal.push.removeText')}
        confirmLabel={t('personal.push.remove')}
        pendingLabel={t('personal.push.removing')}
        busy={push.busy}
        onConfirm={() => {
          if (removing)
            void push.remove(removing).then(() => setRemoving(undefined));
        }}
      />
    </div>
  );
}

export function InboxBlock(): ReactElement {
  const { t } = useTranslation();
  return (
    <Block title={t('personal.me.notify.inApp')}>
      <Place
        icon={Bell}
        tone='blue'
        title={t('personal.notifications.channel.inbox')}
        sub={t('personal.me.notify.inboxKeeps')}
      >
        <Button
          variant='outline'
          className={ROW_BUTTON}
          nativeButton={false}
          render={<Link to='/inbox' />}
        >
          {t('personal.me.notify.open')}
        </Button>
      </Place>
    </Block>
  );
}

function Block({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-label={title}>
      <h2 className='text-16 mb-2 font-semibold tracking-tight @[640px]:text-[14.5px]'>
        {title}
      </h2>
      <ul className='bg-card divide-y overflow-hidden rounded-[14px] border'>
        {children}
      </ul>
    </section>
  );
}

function Place({
  icon: Icon,
  tone,
  title,
  sub,
  testId,
  children,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly title: string;
  readonly sub: string;
  readonly testId?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <li
      data-testid={testId}
      className='flex min-h-16 items-center gap-3 px-3.5 py-2 @[640px]:min-h-[54px]'
    >
      <span
        aria-hidden
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-[10px] @[640px]:size-[34px]',
          TONE_CLASSES[tone].soft,
        )}
      >
        <Icon className='size-[17px]' />
      </span>
      <span className='flex min-w-0 flex-1 flex-col'>
        <b className='text-[15.5px] leading-tight font-semibold break-words @[640px]:text-14'>
          {title}
        </b>
        <small className='text-muted-foreground text-[13.5px] leading-[1.4] @[640px]:text-[12.5px]'>
          {sub}
        </small>
      </span>
      {children}
    </li>
  );
}
