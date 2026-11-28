import type { ReactElement } from 'react';

import { Skeleton } from '#components/ui/skeleton';

/** The loading state in the page's own shape: the group index and `groups` cards of a head and three rows each. */
export function SettingsSkeleton({
  groups = 3,
  rows = 3,
}: {
  readonly groups?: number;
  readonly rows?: number;
}): ReactElement {
  return (
    <div
      data-slot='settings-skeleton'
      aria-busy
      className='grid gap-5 @[960px]/settings:grid-cols-[13rem_minmax(0,1fr)]'
    >
      <div className='hidden flex-col gap-2 @[960px]/settings:flex'>
        {Array.from({ length: groups }, (_, index) => (
          <Skeleton key={index} className='h-8 w-full' />
        ))}
      </div>
      <div className='flex flex-col gap-5'>
        {Array.from({ length: groups }, (_, group) => (
          <div key={group} className='overflow-hidden rounded-xl border'>
            <div className='flex items-center gap-3 p-4'>
              <Skeleton className='size-8 rounded-md' />
              <div className='flex flex-1 flex-col gap-1.5'>
                <Skeleton className='h-4 w-40' />
                <Skeleton className='h-3 w-3/4 max-w-md' />
              </div>
            </div>
            {Array.from({ length: rows }, (_, row) => (
              <div
                key={row}
                className='grid gap-2 border-t px-5 py-4 @[640px]/settings:grid-cols-[minmax(12rem,1fr)_minmax(0,26rem)] @[640px]/settings:gap-7'
              >
                <div className='flex flex-col gap-1.5'>
                  <Skeleton className='h-4 w-44' />
                  <Skeleton className='h-3 w-60 max-w-full' />
                </div>
                <Skeleton className='h-9 w-full' />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
