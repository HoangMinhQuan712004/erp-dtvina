/** The small pieces of Bảo mật, drawn like Hồ sơ: a titled block, a card row with its icon tile. */
import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { TONE_CLASSES, type Tone } from '#components/tone';

export function Block({
  title,
  aside,
  children,
}: {
  readonly title: string;
  readonly aside?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-label={title}>
      <div className='mb-2 flex flex-wrap items-center justify-between gap-x-3'>
        <h2 className='text-16 font-semibold tracking-tight @[640px]:text-[14.5px]'>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Row({
  icon: Icon,
  tone,
  title,
  sub,
  children,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly title: string;
  readonly sub?: string;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <li className='flex min-h-16 items-center gap-3 px-3.5 py-2 @[640px]:min-h-[54px]'>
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
        <b className='text-[15.5px] leading-tight font-semibold @[640px]:text-14'>
          {title}
        </b>
        {sub ? (
          <small className='text-muted-foreground text-[13.5px] leading-[1.4] [overflow-wrap:anywhere] @[640px]:text-[12.5px]'>
            {sub}
          </small>
        ) : null}
      </span>
      {children}
    </li>
  );
}

/** A framed button at the end of a row: 32px at a desk, 44px under a finger. */
export const ROW_BUTTON =
  'bg-card h-11 shrink-0 rounded-[8px] px-3 text-[14.5px] font-semibold @[640px]:h-[32px] @[640px]:text-13 pointer-coarse:h-11';

export const LINK_BUTTON =
  'h-auto shrink-0 p-0 text-13 font-semibold text-primary pointer-coarse:min-h-11';
