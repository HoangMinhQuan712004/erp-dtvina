import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { useFeatureOff } from '#lib/features';

import { numberText } from '../data.js';
import { useVariantGrid } from './use-variant-grid.js';

const ITEM_PATH = '/stock/items';

/**
 * Under a variant's stock (mock bien-the.html): the other variants of its template as chips with their stock, the open one marked.
 * Nothing for an item that is not a variant.
 */
export function VariantSiblings({
  id,
  parentId,
}: {
  readonly id: string;
  readonly parentId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const off = useFeatureOff('itemVariants');
  const grid = useVariantGrid(parentId, parentId !== '' && !off).data?.data;
  if (!grid || !grid.variants.length) return null;
  return (
    <section className='flex flex-col gap-3' data-slot='variant-siblings'>
      <h2 className='flex items-baseline gap-2 text-sm font-semibold'>
        {t('k57.variants.side.sameTitle')}
        <span className='font-normal text-muted-foreground'>
          {grid.variants.length}
        </span>
      </h2>
      <div className='flex flex-wrap gap-2'>
        {grid.variants.map((variant) => (
          <Link
            key={variant.id}
            to={`${ITEM_PATH}/${variant.id}`}
            aria-current={variant.id === id ? 'true' : undefined}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-13 hover:bg-muted pointer-coarse:min-h-11',
              variant.id === id &&
                'border-primary bg-primary/8 font-medium text-primary',
            )}
          >
            {variant.code ?? variant.name}
            <span className='text-muted-foreground tabular-nums'>
              {numberText(variant.stockQty, i18n.language, 3)}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
