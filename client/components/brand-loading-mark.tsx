import type { ComponentPropsWithoutRef, ReactElement } from 'react';
import { cn } from 'cn';

import {
  BRAND_BOLT_COLOR,
  BRAND_BOLT_PATH,
  BRAND_BOLT_SIZE,
  BRAND_TILE_PATH,
} from './brand-bolt-geometry.js';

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
      <g
        transform={`translate(32 32) scale(${42 / BRAND_BOLT_SIZE}) translate(-802.5 -465.5)`}
      >
        <path d={BRAND_TILE_PATH} fill={BRAND_BOLT_COLOR} />
        <path d={BRAND_BOLT_PATH} fill='#fff' />
      </g>
    </svg>
  );
}
