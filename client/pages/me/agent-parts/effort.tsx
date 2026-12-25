import { useTranslation } from '@nocobase/i18n/client';
import { PREFERRED_EFFORTS } from '@nocobase/app-plugin-agents/shared/agents';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { Switch } from '#components/ui/switch';

import { EFFORTS } from './model.js';

/** "Nghĩ kỹ đến đâu": let each agent decide, or one stop of the scale. */
export function EffortCard({
  value,
  busy,
  onChange,
}: {
  readonly value: string | null;
  readonly busy: boolean;
  readonly onChange: (effort: string | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const own = value === null;
  const stops = PREFERRED_EFFORTS.filter(
    (effort) =>
      (EFFORTS as readonly string[]).includes(effort) || effort === value,
  );
  const auto = t('personal.me.agent.auto');
  return (
    <div className='bg-card overflow-hidden rounded-[14px] border'>
      <div className='flex items-center gap-3 px-4 py-3'>
        <span className='flex min-w-0 flex-1 flex-col'>
          <b className='text-[15.5px] leading-tight font-semibold @[640px]:text-14'>
            {auto}
          </b>
          <small className='text-muted-foreground text-[13.5px] leading-[1.4] @[640px]:text-[12.5px]'>
            {t(own ? 'personal.me.agent.autoOn' : 'personal.me.agent.autoOff')}
          </small>
        </span>
        <span className='flex h-11 items-center'>
          <Switch
            aria-label={auto}
            checked={own}
            disabled={busy}
            onCheckedChange={(on) => onChange(on ? null : 'medium')}
          />
        </span>
      </div>
      <div className='border-t px-3 pt-3 pb-3'>
        <div
          role='radiogroup'
          aria-label={t('personal.agent.effortLabel')}
          className={cn('relative flex', own && 'opacity-60')}
        >
          <span
            aria-hidden
            className='bg-input absolute top-[21px] right-[12%] left-[12%] h-[3px]'
          />
          {stops.map((effort) => {
            const active = effort === value;
            return (
              <button
                key={effort}
                type='button'
                role='radio'
                aria-checked={active}
                disabled={busy}
                onClick={() => {
                  if (!active) onChange(effort);
                }}
                className='relative flex min-h-[60px] min-w-0 flex-1 flex-col items-center gap-2 pt-3'
              >
                <span
                  aria-hidden
                  className={cn(
                    'bg-card size-[20px] rounded-full border-2',
                    active ? 'border-primary border-[6px]' : 'border-input',
                  )}
                />
                <span
                  className={cn(
                    'text-14',
                    active && 'text-primary font-semibold',
                  )}
                >
                  {t(`personal.agent.effort.${effort}`, {
                    defaultValue: effort,
                  })}
                </span>
              </button>
            );
          })}
        </div>
        <div className='text-muted-foreground text-13 flex justify-between gap-3 px-1 pt-1'>
          <span>{t('personal.me.agent.quick')}</span>
          <span className='text-right'>{t('personal.me.agent.careful')}</span>
        </div>
      </div>
    </div>
  );
}
