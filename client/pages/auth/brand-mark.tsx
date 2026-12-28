import { useId, type ComponentPropsWithoutRef, type ReactElement } from 'react';

import {
  BRAND_BOLT_PATH,
  BRAND_BOLT_VIEW_BOX,
  BRAND_TILE_COLORS,
  BRAND_TILE_PATH,
} from '#components/brand-bolt-geometry';

/**
 * The application's default mark: the DT Vina square, inline and in its own colours. A company's uploaded logo replaces
 * this component's output, nothing else.
 */
export function BrandMark(
  props: ComponentPropsWithoutRef<'svg'>,
): ReactElement {
  // One gradient per drawing: a shared id would be lost when the first mark on the page is hidden.
  const ground = useId();
  return (
    <svg
      aria-hidden='true'
      data-slot='brand-mark'
      focusable='false'
      viewBox={BRAND_BOLT_VIEW_BOX}
      {...props}
    >
      <defs>
        <linearGradient id={ground} x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor={BRAND_TILE_COLORS[0]} />
          <stop offset='1' stopColor={BRAND_TILE_COLORS[1]} />
        </linearGradient>
      </defs>
      <path d={BRAND_TILE_PATH} fill={`url(#${ground})`} />
      <path d={BRAND_BOLT_PATH} fill='#fff' />
    </svg>
  );
}
