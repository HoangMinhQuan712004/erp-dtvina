import type { ReactElement } from 'react';

import {
  BRAND_BOLT_COLOR,
  BRAND_BOLT_PATH,
  BRAND_BOLT_VIEW_BOX,
  BRAND_TILE_PATH,
} from '#components/brand-bolt-geometry';

/**
 * The application's default mark: the QT Mold diamond, inline and in its own blue. A company's uploaded logo replaces
 * this component's output, nothing else.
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
      viewBox={BRAND_BOLT_VIEW_BOX}
    >
      <path d={BRAND_TILE_PATH} fill={BRAND_BOLT_COLOR} />
      <path d={BRAND_BOLT_PATH} fill='#fff' />
    </svg>
  );
}
