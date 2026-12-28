import type { ComponentPropsWithoutRef, ReactElement } from 'react';
import { cn } from 'cn';

import { BrandMark } from '../pages/auth/brand-mark.js';

/** Keep the brand recognizable; the orbit, rather than the mark, conveys progress. index.html draws the same mark. */
export function BrandLoadingMark({
  className,
  ...props
}: ComponentPropsWithoutRef<'svg'>): ReactElement {
  return (
    <svg
      aria-hidden='true'
      focusable='false'
      viewBox='0 0 64 64'
      className={cn('size-12 shrink-0 text-primary', className)}
      fill='none'
      {...props}
    >
      <circle
        cx='32'
        cy='32'
        r='28'
        stroke='currentColor'
        strokeWidth='2'
        opacity='.12'
      />
      <g className='origin-center motion-safe:animate-spin'>
        <path
          d='M32 4a28 28 0 0 1 28 28'
          stroke='currentColor'
          strokeWidth='3'
          strokeLinecap='round'
        />
      </g>
      <BrandMark x='16' y='16' width='32' height='32' />
    </svg>
  );
}
