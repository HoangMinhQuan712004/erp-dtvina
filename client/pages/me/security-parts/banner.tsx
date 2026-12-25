import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

import { deviceName } from '../device-text.js';
import { networkOf, type Task } from './model.js';
import { ShieldDrawing } from './shield.js';

const BUTTON =
  'h-[46px] rounded-[9px] px-3.5 text-[15px] font-semibold @[640px]:h-[36px] @[640px]:text-14 pointer-coarse:h-11';

/** The banner asks for the most pressing thing and does it in place; with nothing to do it says the account is safe. */
export function Banner({
  tasks,
  busy,
  onAnswer,
  onChangePassword,
}: {
  readonly tasks: readonly Task[];
  readonly busy: boolean;
  readonly onAnswer: (
    task: Extract<Task, { kind: 'device' }>,
    answer: 'mine' | 'notMine',
  ) => void;
  readonly onChangePassword?: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const task = tasks[0];
  const date = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(iso));
  const time = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));
  const change = onChangePassword ? (
    <Button type='button' className={BUTTON} onClick={onChangePassword}>
      {t('personal.security.change')}
    </Button>
  ) : null;

  let title = t('personal.me.safety.safe');
  let text: ReactNode = t('personal.me.safety.safeText');
  let actions: ReactNode = null;
  if (task?.kind === 'device') {
    const { device } = task;
    title = t('personal.me.safety.askTitle');
    text = (
      <>
        <b className='text-foreground font-semibold'>
          {deviceName(device, t('personal.me.devices.unknown'), t)}
        </b>
        {', '}
        {t(
          device.place
            ? 'personal.me.safety.askText'
            : 'personal.me.safety.askTextNoPlace',
          {
            network: device.place ? networkOf(device.place) : '',
            time: time(device.firstSeenAt),
            date: date(device.firstSeenAt),
          },
        )}
      </>
    );
    actions = (
      <>
        <PendingButton
          type='button'
          busy={busy}
          className={BUTTON}
          onClick={() => onAnswer(task, 'mine')}
        >
          {t('personal.me.safety.itsMe')}
        </PendingButton>
        <Button
          type='button'
          variant='outline'
          disabled={busy}
          className={cn(BUTTON, 'bg-card text-destructive')}
          onClick={() => onAnswer(task, 'notMine')}
        >
          {t('personal.me.safety.notMe')}
        </Button>
      </>
    );
  } else if (task?.kind === 'password') {
    title = t('personal.me.safety.ownTitle');
    text = t(
      task.setByName
        ? 'personal.me.safety.ownTextBy'
        : 'personal.me.safety.ownText',
      { name: task.setByName, date: date(task.setAt) },
    );
    actions = change;
  } else if (task?.kind === 'failed') {
    title = t('personal.me.safety.failedTitle', { count: task.count });
    text = t('personal.me.safety.failedText');
    actions = change;
  } else if (task?.kind === 'key') {
    title = t(`personal.me.safety.key.${task.state}`, {
      name: task.key.name ?? '',
    });
    text = task.key.expiresAt
      ? t(`personal.me.safety.keyText.${task.state}`, {
          date: date(task.key.expiresAt),
        })
      : '';
    actions = (
      <Button
        className={BUTTON}
        nativeButton={false}
        render={<Link to='/me/api-keys' />}
      >
        {t('personal.me.safety.seeKeys')}
      </Button>
    );
  }

  return (
    <section
      data-testid='safety-banner'
      className={cn(
        'flex items-center rounded-[14px] border px-4 py-4 @[640px]:min-h-[140px] @[640px]:px-6',
        task
          ? 'from-tone-amber-surface/60 bg-linear-to-r to-[color-mix(in_srgb,var(--tone-amber-foreground)_18%,var(--tone-amber-surface))]'
          : 'from-card to-tone-green-surface bg-linear-to-r',
      )}
    >
      <div className='min-w-0 flex-1'>
        <p className='text-[20px] leading-tight font-bold tracking-tight @[640px]:text-[22px]'>
          {title}
        </p>
        <p className='text-muted-foreground mt-1 text-[15px] @[640px]:text-14'>
          {text}
        </p>
        {actions ? (
          <div className='mt-3 flex flex-wrap items-center gap-[9px] [&>*]:flex-1 @[640px]:[&>*]:flex-none'>
            {actions}
          </div>
        ) : null}
        {tasks.length > 1 ? (
          <p className='text-muted-foreground mt-2 text-13'>
            {t('personal.me.safety.more', { count: tasks.length - 1 })}
          </p>
        ) : null}
      </div>
      <ShieldDrawing
        className={cn(
          'mr-2 hidden h-[112px] w-[300px] shrink-0 @[800px]:block',
          task
            ? 'text-[color-mix(in_srgb,var(--tone-amber-foreground)_70%,var(--card))]'
            : 'text-[color-mix(in_srgb,var(--tone-green-foreground)_70%,var(--card))]',
        )}
      />
    </section>
  );
}
