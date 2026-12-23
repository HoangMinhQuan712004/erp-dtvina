import type { ReactElement } from 'react';

import { Skeleton } from '#components/ui/skeleton';

import { PANEL } from './front/jobs.js';

/** The parts of the System settings page that stand in while its numbers are read. */

const ROWS = [
  [128, 146],
  [188, 170],
  [132, 154],
  [96, 178],
] as const;

/** The jobs panel while the numbers are read: grey bars where the rows will stand, so nothing jumps. */
export function JobsSkeleton(): ReactElement {
  return (
    <div aria-hidden data-slot='settings-skeleton' className={PANEL}>
      <div className='flex h-[52px] items-center gap-[11px] pl-[12px]'>
        <Skeleton className='size-[36px]' />
        <Skeleton className='h-[15px] w-[104px]' />
      </div>
      {ROWS.map(([name, note]) => (
        <div
          key={name}
          className='flex h-[64px] items-center gap-[12px] border-t border-border pr-[40px] pl-[14px]'
        >
          <Skeleton className='size-[44px] shrink-0' />
          <span className='min-w-0 space-y-[8px]'>
            <Skeleton className='h-[14px] max-w-full' style={{ width: name }} />
            <Skeleton className='h-[11px] max-w-full' style={{ width: note }} />
          </span>
          <Skeleton className='ml-auto h-[36px] w-[124px] shrink-0 max-sm:hidden' />
        </div>
      ))}
    </div>
  );
}
