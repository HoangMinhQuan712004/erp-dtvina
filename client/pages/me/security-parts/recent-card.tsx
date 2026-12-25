import { useTranslation } from '@nocobase/i18n/client';
import { Check, X } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';

import { deviceName } from '../device-text.js';
import { daysAgo, type Attempt } from './model.js';
import { Block, LINK_BUTTON } from './pieces.js';

/** "Các lần vào gần đây": the last five attempts, a wrong password among them. */
export function RecentCard({
  attempts,
  onHistory,
}: {
  readonly attempts: readonly Attempt[];
  readonly onHistory: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(i18n.language, options).format(new Date(iso));
  const when = (iso: string): string => {
    const time = format(iso, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const ago = daysAgo(iso);
    if (ago === 0) return t('personal.me.safety.today', { time });
    if (ago === 1) return t('personal.me.safety.yesterday', { time });
    return `${time} ${format(iso, { day: '2-digit', month: '2-digit' })}`;
  };
  return (
    <Block
      title={t('personal.me.safety.recent')}
      aside={
        <Button
          type='button'
          variant='link'
          className={LINK_BUTTON}
          onClick={onHistory}
        >
          {t('personal.me.safety.days30')}
        </Button>
      }
    >
      <ul className='bg-card divide-y overflow-hidden rounded-[14px] border'>
        {attempts.length === 0 ? (
          <li className='text-muted-foreground text-14 px-4 py-3'>
            {t('personal.me.safety.noRecent')}
          </li>
        ) : null}
        {attempts.map((attempt) => {
          const Icon = attempt.ok ? Check : X;
          const device = deviceName(
            attempt,
            t('personal.me.devices.unknown'),
            t,
          );
          return (
            <li
              key={`${attempt.at}-${String(attempt.ok)}`}
              className='flex min-h-[50px] items-center gap-2.5 px-4 py-1.5 @[640px]:min-h-[38px]'
            >
              <span
                aria-hidden
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full',
                  attempt.ok
                    ? 'bg-tone-green-surface text-tone-green-foreground'
                    : 'bg-tone-rose-surface text-tone-rose-foreground',
                )}
              >
                <Icon className='size-[13px]' strokeWidth={3} />
              </span>
              <b className='text-14 w-[118px] shrink-0 font-semibold'>
                {when(attempt.at)}
              </b>
              <span className='text-muted-foreground text-14 min-w-0'>
                {attempt.ok
                  ? device
                  : t('personal.me.safety.wrong', { device })}
              </span>
            </li>
          );
        })}
      </ul>
    </Block>
  );
}
