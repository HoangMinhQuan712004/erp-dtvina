import type { ReactElement } from 'react';

import {
  BRAND_BOLT_PATH,
  BRAND_BOLT_SIZE,
  BRAND_BOLT_TILE_RX,
} from '#components/brand-bolt-geometry';

/**
 * The default Superb mark: a white bolt on a tile in the application's main colour (`--primary`). Under 400 bytes of
 * markup and no image request. It takes the colour from the theme, so a customer's colour changes the mark with the
 * rest of the page; a customer's own logo replaces this component's output, nothing else (owner round 3, 12-13).
 */
export function BrandMark({
  className,
}: {
  readonly className?: string;
}): ReactElement {
  return (
    <svg
      aria-hidden='true'
      className={className}
      data-slot='brand-mark'
      focusable='false'
      viewBox={`0 0 ${BRAND_BOLT_SIZE} ${BRAND_BOLT_SIZE + 1}`}
    >
      <rect
        fill='var(--primary)'
        height={BRAND_BOLT_SIZE + 1}
        rx={BRAND_BOLT_TILE_RX}
        width={BRAND_BOLT_SIZE}
      />
      <path d={BRAND_BOLT_PATH} fill='#fff' />
    </svg>
  );
}
