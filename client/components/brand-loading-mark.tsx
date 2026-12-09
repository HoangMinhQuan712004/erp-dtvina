import { useId } from 'react';
import type { ComponentPropsWithoutRef, ReactElement } from 'react';
import { cn } from 'cn';

import {
  BRAND_BOLT_FROM,
  BRAND_BOLT_PATH,
  BRAND_BOLT_SIZE,
  BRAND_BOLT_TILE_RX,
  BRAND_BOLT_TO,
} from './brand-bolt-geometry.js';

/** Keep the brand recognizable; the orbit, rather than the Superb tile, conveys progress. index.html draws the same mark. */
export function BrandLoadingMark({
  className,
  ...props
}: ComponentPropsWithoutRef<'svg'>): ReactElement {
  const gradientId = useId();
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
      <defs>
        <linearGradient id={gradientId} x1='0' y1='0' x2='1' y2='1'>
          <stop offset='0' stopColor={BRAND_BOLT_FROM} />
          <stop offset='1' stopColor={BRAND_BOLT_TO} />
        </linearGradient>
      </defs>
      <g transform={`translate(14 14) scale(${36 / BRAND_BOLT_SIZE})`}>
        <rect
          width={BRAND_BOLT_SIZE}
          height={BRAND_BOLT_SIZE}
          rx={BRAND_BOLT_TILE_RX}
          fill={`url(#${gradientId})`}
        />
        <path d={BRAND_BOLT_PATH} fill='#fcfcfc' />
      </g>
    </svg>
  );
}
