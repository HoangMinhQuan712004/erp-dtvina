import type { ReactElement } from 'react';
import { cn } from 'cn';

import { BrandMark } from '../pages/auth/brand-mark.js';
import { brandLogoUrl, reportLogoShape, useBrand } from '../lib/brand-theme.js';
import { isWideLogo } from '../lib/brand-color.js';

/**
 * A customer's logo, placed the one way that suits every logo (owner, 2026-12-13; .agents/rules/shell.md, "Customer logo"):
 * always on a neutral tile (`--logo-surface`, white in both schemes, a thin border, some padding), kept in proportion
 * (`object-contain`), never taller than the slot. A wide wordmark replaces the company name beside it; a squarer logo
 * keeps the name. With no logo it is the application's own mark,
 * drawn in a box cut to the diamond's edges (1525x905), not in a square.
 */
export interface BrandLogoProps {
  /** `rail`: the 32px cell, mark only. `tile`: 48px, mark only (the task pages). `login`: 48px tall with the name. `bar`: 32px tall with the name. */
  readonly size: 'rail' | 'tile' | 'login' | 'bar';
  /** What stands in for the name when the company has set none (the application's own name). */
  readonly fallbackName?: string;
  readonly className?: string;
}

const HEIGHT = {
  rail: 'h-8',
  tile: 'h-12',
  login: 'h-12',
  bar: 'h-8',
} as const;
const WIDE_MAX = {
  rail: 'max-w-8',
  tile: 'max-w-40',
  login: 'max-w-56',
  bar: 'max-w-40',
} as const;

export function BrandLogo({
  size,
  fallbackName = '',
  className,
}: BrandLogoProps): ReactElement {
  const brand = useBrand();
  const name = brand.companyName || fallbackName;
  const showName = size === 'login' || size === 'bar';
  if (!brand.hasLogo) {
    return (
      <span className={cn('flex min-w-0 items-center gap-3', className)}>
        <BrandMark
          className={cn(
            size === 'login' || size === 'tile'
              ? 'h-[46px] w-[78px]'
              : size === 'bar'
                ? 'h-8 w-[54px]'
                : 'h-[27px] w-[46px]',
            'shrink-0',
          )}
        />
        {showName && name ? (
          <Name name={name} product={size === 'login' ? fallbackName : ''} />
        ) : null}
      </span>
    );
  }
  const wide = brand.wide && size !== 'rail';
  return (
    <span className={cn('flex min-w-0 items-center gap-3', className)}>
      <span
        data-slot='brand-logo'
        className={cn(
          'inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-logo-surface p-1',
          HEIGHT[size],
          wide ? WIDE_MAX[size] : 'aspect-square',
        )}
      >
        <img
          src={brandLogoUrl(brand.version)}
          alt={wide ? name : ''}
          className={cn(
            'max-h-full max-w-full object-contain',
            wide && 'h-full w-auto',
          )}
          onLoad={(event) =>
            reportLogoShape(
              isWideLogo(
                event.currentTarget.naturalWidth,
                event.currentTarget.naturalHeight,
              ),
            )
          }
        />
      </span>
      {showName && !wide && name ? (
        <Name name={name} product={size === 'login' ? fallbackName : ''} />
      ) : null}
    </span>
  );
}

/**
 * The company's name; on the sign-in page the product's name stands under it in small type (the approved sketch). Left
 * out when the company has set no name, because then the product's name is the name already.
 */
function Name({
  name,
  product,
}: {
  readonly name: string;
  readonly product: string;
}): ReactElement {
  if (!product) return <b className='truncate'>{name}</b>;
  // Sign-in page: a long company name takes a second line instead of being cut off.
  const company = <b className='line-clamp-2 min-w-0 text-balance'>{name}</b>;
  if (product === name) return company;
  return (
    <span className='grid min-w-0 leading-tight'>
      {company}
      <small className='truncate text-xs font-normal text-muted-foreground'>
        {product}
      </small>
    </span>
  );
}
