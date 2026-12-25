import { useTranslation } from '@nocobase/i18n/client';
import { Bell } from 'lucide-react';
import { useMemo, type ReactElement, type ReactNode } from 'react';
import { encode } from 'uqr';

import { Button } from '#components/ui/button';
import { PendingButton } from '#components/pending-button';

import type { PushDevices } from '../use-push-devices.js';

const BUTTON =
  'h-[46px] gap-2 rounded-[9px] px-3.5 text-[15px] font-semibold @[640px]:h-[36px] @[640px]:text-14 pointer-coarse:h-11';

/** Push on this machine: turn it on, see that it is on, or what stands in the way. */
export function PushBanner({
  push,
}: {
  readonly push: PushDevices;
}): ReactElement {
  const { t } = useTranslation();
  const mine = push.devices?.find((device) => device.id === push.current);
  let title = t('personal.me.notify.bannerTitle');
  let text = t('personal.me.notify.bannerText');
  let action: ReactNode = null;
  if (mine?.enabled) {
    title = t('personal.me.notify.onTitle');
    action = (
      <Button
        type='button'
        variant='outline'
        disabled={push.busy}
        className={`${BUTTON} bg-card`}
        onClick={() => void push.toggle(mine)}
      >
        {t('personal.push.pause')}
      </Button>
    );
  } else if (push.blocked) {
    // iPhone and a browser that refuses say the two steps or the way back in place of a button.
    text = t(`personal.me.notify.blocked.${push.blocked}`);
  } else {
    action = (
      <PendingButton
        type='button'
        busy={push.busy}
        className={BUTTON}
        onClick={() => void (mine ? push.toggle(mine) : push.subscribe())}
      >
        <Bell aria-hidden />
        {t(mine ? 'personal.push.resume' : 'personal.me.notify.enableHere')}
      </PendingButton>
    );
  }
  return (
    <section className='from-tone-teal-surface to-tone-blue-surface flex flex-col gap-3 overflow-hidden rounded-[14px] border bg-linear-to-r px-4 pt-4 @[640px]:h-[140px] @[640px]:flex-row @[640px]:items-center @[640px]:gap-4 @[640px]:px-6 @[640px]:pt-0'>
      <div className='min-w-0 @[640px]:flex-1'>
        <p className='text-[20px] leading-tight font-bold tracking-tight @[640px]:text-[22px]'>
          {title}
        </p>
        <p className='text-muted-foreground mt-1 text-[15px] @[640px]:text-14'>
          {text}
        </p>
        {action ? (
          <div className='mt-3 flex flex-col @[640px]:flex-row'>{action}</div>
        ) : null}
      </div>
      <PageCode />
      <Phone />
    </section>
  );
}

/** The address of this page as a QR code, drawn here: a phone's camera opens it. Not shown on a phone. */
function PageCode(): ReactElement {
  const { t } = useTranslation();
  const code = useMemo(() => {
    const { data, size } = encode(window.location.href.split(/[?#]/u)[0], {
      border: 1,
    });
    const path = data
      .flatMap((row, y) =>
        row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')),
      )
      .join('');
    return { path, size };
  }, []);
  return (
    <div className='mr-6 hidden shrink-0 items-center gap-3 @[860px]:flex pointer-coarse:hidden'>
      <span className='rounded-[11px] border bg-white p-[5px]'>
        <svg
          role='img'
          aria-label={t('personal.me.notify.scanTitle')}
          viewBox={`0 0 ${code.size} ${code.size}`}
          className='size-[92px]'
          shapeRendering='crispEdges'
        >
          <path d={code.path} fill='#0f172a' />
        </svg>
      </span>
      <span className='flex flex-col gap-0.5'>
        <b className='text-14 font-bold'>{t('personal.me.notify.scanTitle')}</b>
        <small className='text-muted-foreground text-13'>
          {t('personal.me.notify.scanText')}
        </small>
      </span>
    </div>
  );
}

/** A small drawing of what arrives. */
function Phone(): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      aria-hidden
      className='flex h-[110px] w-full shrink-0 flex-col gap-1.5 self-end overflow-hidden rounded-t-[26px] border-[5px] border-b-0 border-[#1e293b] bg-linear-160 from-[#6d8fe8] to-[#8b6fd6] px-2 py-[7px] @[640px]:h-[128px] @[640px]:w-[216px]'
    >
      <span className='pl-2.5 text-[11px] font-semibold text-white'>10:42</span>
      {(['approval', 'work'] as const).map((key) => (
        <span
          key={key}
          className='flex gap-[7px] rounded-[11px] bg-white/95 px-2 py-1.5 text-[#0f172a]'
        >
          <span className='flex size-5 shrink-0 items-center justify-center rounded-[6px] bg-[#1d4ed8] text-white'>
            <Bell className='size-3' />
          </span>
          <span className='flex min-w-0 flex-col text-[11px] leading-tight'>
            <b>{t(`personal.me.notify.sample.${key}.title`)}</b>
            <span className='text-[#475569]'>
              {t(`personal.me.notify.sample.${key}.text`)}
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}
